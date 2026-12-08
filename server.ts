import 'dotenv/config';
import dns from 'dns/promises';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPSTREAM_BASE =
  'https://api.mulerouter.ai/vendors/carrothub/v1/w3.0-video-prime/generation';
const PORT = Number(process.env.PORT) || 3000;
const REQUEST_TIMEOUT_MS = 30_000;
const TASK_ID_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;

const ALLOWED_RESOLUTIONS = new Set(['480p', '720p', '1080p']);
const ALLOWED_RATIOS = new Set(['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9']);

function isPrivateIpAddress(ip: string): boolean {
  const cleaned = ip.toLowerCase().replace(/^\[|\]$/g, '');

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateIpAddress(cleaned.slice(7));
  }

  const version = net.isIP(cleaned);
  if (version === 4) {
    const octets = cleaned.split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (version === 6) {
    if (
      cleaned === '::' ||
      cleaned === '::1' ||
      cleaned.startsWith('fe80:') ||
      cleaned.startsWith('fc') ||
      cleaned.startsWith('fd') ||
      cleaned.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }
  if (net.isIP(lower) !== 0) {
    return isPrivateIpAddress(lower);
  }
  return false;
}

function validateExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname || isBlockedHostname(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function validateUpstreamApiUrl(raw: unknown): Promise<{ url?: string; error?: string }> {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { url: UPSTREAM_BASE };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 1024) {
    return { error: 'API 地址长度超出限制。' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: 'API 地址格式无效，请输入完整的 https:// 接口地址。' };
  }

  if (parsed.protocol !== 'https:') {
    return { error: '为保障传输安全，自定义 API 地址必须使用 https:// 协议。' };
  }
  if (parsed.username || parsed.password) {
    return { error: 'API 地址中不允许包含用户名或密码。' };
  }
  if (!parsed.hostname || isBlockedHostname(parsed.hostname)) {
    return { error: '不支持指向本地或内网保留地址的 API。' };
  }

  // DNS check to prevent SSRF via private-IP domain resolution
  if (net.isIP(parsed.hostname) === 0) {
    try {
      const records = await dns.lookup(parsed.hostname, { all: true });
      if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
        return { error: 'API 域名解析结果指向受限网络地址，已拒绝请求。' };
      }
    } catch {
      return { error: `无法解析 API 域名：${parsed.hostname}` };
    }
  }

  // Normalize without trailing slash
  const normalized = parsed.toString().replace(/\/+$/, '');
  return { url: normalized };
}

function getEnvApiKey(): string | null {
  const key = process.env.MULEROUTER_API_KEY?.trim();
  if (!key || key === 'YOUR_MULEROUTER_API_KEY' || key === 'sk-xxx') {
    return null;
  }
  return key;
}

function resolveApiKey(req: Request): string | null {
  const headerKey = req.header('x-upstream-key')?.trim();
  if (headerKey && headerKey !== 'sk-xxx') {
    return headerKey;
  }
  return getEnvApiKey();
}

async function fetchUpstream(
  url: string,
  options: RequestInit,
): Promise<{ status: number; data: unknown; rawText: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const upstreamRes = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const rawText = await upstreamRes.text();
    let data: unknown = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { message: rawText || `Upstream returned HTTP ${upstreamRes.status}` };
    }
    return { status: upstreamRes.status, data, rawText };
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Check whether server-side MULEROUTER_API_KEY is configured and return default endpoint
  app.get('/api/config/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getEnvApiKey()),
      model: 'w3.0-video-prime',
      defaultApiUrl: UPSTREAM_BASE,
    });
  });

  // Submit a new W3.0 Video Prime generation task
  app.post('/api/generations', async (req: Request, res: Response) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(401).json({
        error: '未提供有效的 API Key，请在左侧「接口配置」中输入 Key 或在服务端配置 MULEROUTER_API_KEY。',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const upstreamCheck = await validateUpstreamApiUrl(req.header('x-upstream-url'));
    if (upstreamCheck.error || !upstreamCheck.url) {
      res.status(400).json({ error: upstreamCheck.error || 'API 地址无效。' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: '请求体格式无效。' });
      return;
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: '请输入有效的提示词（1 - 4000 字符）。' });
      return;
    }

    const rawImages = Array.isArray(body.reference_images) ? body.reference_images : [];
    const rawVideos = Array.isArray(body.reference_videos) ? body.reference_videos : [];

    if (rawImages.length > 16) {
      res.status(400).json({ error: '参考图片最多支持 16 张。' });
      return;
    }
    if (rawVideos.length > 4) {
      res.status(400).json({ error: '参考视频最多支持 4 个。' });
      return;
    }

    const referenceImages: string[] = [];
    for (const item of rawImages) {
      if (typeof item === 'string' && !item.trim()) continue;
      const valid = validateExternalUrl(item);
      if (!valid) {
        res.status(400).json({ error: `参考图片地址无效或不受支持：${String(item).slice(0, 120)}` });
        return;
      }
      referenceImages.push(valid);
    }

    const referenceVideos: string[] = [];
    for (const item of rawVideos) {
      if (typeof item === 'string' && !item.trim()) continue;
      const valid = validateExternalUrl(item);
      if (!valid) {
        res.status(400).json({ error: `参考视频地址无效或不受支持：${String(item).slice(0, 120)}` });
        return;
      }
      referenceVideos.push(valid);
    }

    const resolution =
      typeof body.resolution === 'string' && ALLOWED_RESOLUTIONS.has(body.resolution)
        ? body.resolution
        : '720p';

    const ratio =
      typeof body.ratio === 'string' && ALLOWED_RATIOS.has(body.ratio)
        ? body.ratio
        : 'adaptive';

    const rawDuration = Number(body.duration);
    const duration =
      Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 60
        ? Math.round(rawDuration)
        : 15;

    const audio = typeof body.audio === 'boolean' ? body.audio : true;
    const promptExtend = typeof body.prompt_extend === 'boolean' ? body.prompt_extend : false;

    let seed: number | null = null;
    if (body.seed !== null && body.seed !== undefined && body.seed !== '') {
      const parsedSeed = Number(body.seed);
      if (!Number.isInteger(parsedSeed) || parsedSeed < 0 || parsedSeed > 2_147_483_647) {
        res.status(400).json({ error: 'Seed 必须为空或 0 到 2147483647 之间的整数。' });
        return;
      }
      seed = parsedSeed;
    }

    const payload = {
      prompt,
      reference_images: referenceImages,
      reference_videos: referenceVideos,
      resolution,
      ratio,
      duration,
      audio,
      seed,
      prompt_extend: promptExtend,
    };

    try {
      const { status, data } = await fetchUpstream(upstreamCheck.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      res.status(status).json(data);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort
          ? '上游视频生成接口请求超时，请稍后重试。'
          : '无法连接到上游视频生成接口，请检查 API 地址或网络状态。',
      });
    }
  });

  // Query status/result of an existing generation task
  app.get('/api/generations/:taskId', async (req: Request, res: Response) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(401).json({
        error: '未提供有效的 API Key，请在左侧「接口配置」中输入 Key 或在服务端配置 MULEROUTER_API_KEY。',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const upstreamCheck = await validateUpstreamApiUrl(req.header('x-upstream-url'));
    if (upstreamCheck.error || !upstreamCheck.url) {
      res.status(400).json({ error: upstreamCheck.error || 'API 地址无效。' });
      return;
    }

    const taskId = String(req.params.taskId || '').trim();
    if (!TASK_ID_PATTERN.test(taskId)) {
      res.status(400).json({ error: '任务 ID 格式无效。' });
      return;
    }

    const targetUrl = `${upstreamCheck.url}/${encodeURIComponent(taskId)}`;
    try {
      const { status, data } = await fetchUpstream(targetUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
      });
      res.status(status).json(data);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort
          ? '查询任务状态超时，系统将自动继续轮询。'
          : '查询上游接口失败，请稍后重试。',
      });
    }
  });

  // Serve Vite in dev or built dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
