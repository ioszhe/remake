import type {
  GenerationRequestPayload,
  ParsedUpstreamResponse,
  TaskStatus,
} from '../types/video';
import { sanitizeHttpUrl } from './urlUtils';

const IGNORED_KEYS_FOR_OUTPUT = new Set([
  'reference_images',
  'reference_videos',
  'input',
  'inputs',
  'request',
  'params',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getNestedString(obj: unknown, paths: string[][]): string | null {
  for (const path of paths) {
    let cursor: unknown = obj;
    for (const key of path) {
      if (isRecord(cursor) && key in cursor) {
        cursor = cursor[key];
      } else {
        cursor = undefined;
        break;
      }
    }
    if (typeof cursor === 'string' && cursor.trim()) {
      return cursor.trim();
    }
  }
  return null;
}

function getNestedNumber(obj: unknown, paths: string[][]): number | null {
  for (const path of paths) {
    let cursor: unknown = obj;
    for (const key of path) {
      if (isRecord(cursor) && key in cursor) {
        cursor = cursor[key];
      } else {
        cursor = undefined;
        break;
      }
    }
    if (typeof cursor === 'number' && Number.isFinite(cursor)) {
      return cursor;
    }
  }
  return null;
}

function collectUrlsFromValue(value: unknown, out: Set<string>, depth = 0): void {
  if (depth > 6 || value === null || value === undefined) return;

  if (typeof value === 'string') {
    const safe = sanitizeHttpUrl(value);
    if (safe) {
      out.add(safe);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectUrlsFromValue(item, out, depth + 1);
    }
    return;
  }

  if (isRecord(value)) {
    // Prefer direct url/video_url fields on object items
    const directKeys = ['url', 'video_url', 'videoUrl', 'mp4_url', 'download_url', 'src'];
    for (const key of directKeys) {
      if (typeof value[key] === 'string') {
        const safe = sanitizeHttpUrl(value[key] as string);
        if (safe) out.add(safe);
      }
    }
    for (const [k, v] of Object.entries(value)) {
      if (IGNORED_KEYS_FOR_OUTPUT.has(k)) continue;
      if (
        k.includes('video') ||
        k === 'output' ||
        k === 'outputs' ||
        k === 'result' ||
        k === 'results' ||
        k === 'data' ||
        k === 'task_info'
      ) {
        collectUrlsFromValue(v, out, depth + 1);
      }
    }
  }
}

export function parseUpstreamResponse(raw: unknown): ParsedUpstreamResponse {
  const taskId = getNestedString(raw, [
    ['task_info', 'id'],
    ['id'],
    ['task_id'],
    ['data', 'task_info', 'id'],
    ['data', 'id'],
    ['data', 'task_id'],
    ['result', 'id'],
  ]);

  const rawStatus =
    getNestedString(raw, [
      ['task_info', 'status'],
      ['status'],
      ['state'],
      ['data', 'task_info', 'status'],
      ['data', 'status'],
      ['data', 'state'],
      ['result', 'status'],
    ]) || 'pending';

  const errorMessage = getNestedString(raw, [
    ['task_info', 'error', 'message'],
    ['task_info', 'error'],
    ['error', 'message'],
    ['error'],
    ['fail_reason'],
    ['failure_reason'],
    ['data', 'error', 'message'],
    ['data', 'error'],
    ['detail'],
    ['message'],
  ]);

  const rawProgress = getNestedNumber(raw, [
    ['progress'],
    ['task_info', 'progress'],
    ['data', 'progress'],
    ['data', 'task_info', 'progress'],
  ]);

  let progress: number | null = null;
  if (rawProgress !== null) {
    progress = rawProgress <= 1 && rawProgress > 0
      ? Math.round(rawProgress * 100)
      : Math.min(100, Math.max(0, Math.round(rawProgress)));
  }

  const foundUrls = new Set<string>();
  if (isRecord(raw)) {
    const priorityCandidates = [
      raw.videos,
      raw.video_url,
      raw.video,
      raw.output,
      raw.outputs,
      raw.results,
      raw.result,
      isRecord(raw.task_info) ? raw.task_info.videos : undefined,
      isRecord(raw.task_info) ? raw.task_info.video_url : undefined,
      isRecord(raw.task_info) ? raw.task_info.output : undefined,
      isRecord(raw.data) ? raw.data.videos : undefined,
      isRecord(raw.data) ? raw.data.video_url : undefined,
      isRecord(raw.data) ? raw.data.output : undefined,
      isRecord(raw.data) ? raw.data.results : undefined,
    ];
    for (const candidate of priorityCandidates) {
      if (candidate !== undefined) {
        collectUrlsFromValue(candidate, foundUrls);
      }
    }
  }

  const videoUrls = Array.from(foundUrls);
  const lowerStatus = rawStatus.toLowerCase();

  let status: TaskStatus = 'queued';
  if (
    ['completed', 'succeeded', 'success', 'done', 'finished'].some((s) =>
      lowerStatus.includes(s),
    )
  ) {
    status = 'completed';
  } else if (
    ['failed', 'error', 'cancel', 'timeout', 'expired', 'rejected'].some((s) =>
      lowerStatus.includes(s),
    )
  ) {
    status = 'failed';
  } else if (
    ['processing', 'running', 'progress', 'generating', 'working', 'active'].some((s) =>
      lowerStatus.includes(s),
    )
  ) {
    status = 'processing';
  } else if (videoUrls.length > 0) {
    status = 'completed';
  } else {
    status = 'queued';
  }

  // Only treat message as error when task actually failed
  const normalizedError = status === 'failed' ? errorMessage || '视频生成任务执行失败' : null;

  return {
    taskId,
    status,
    rawStatus,
    videoUrls,
    errorMessage: normalizedError,
    progress,
  };
}

export const DEFAULT_API_URL =
  'https://api.mulerouter.ai/vendors/carrothub/v1/w3.0-video-prime/generation';

export interface UpstreamConfig {
  apiUrl?: string;
  apiKey?: string;
}

export interface ApiConfigStatus {
  configured: boolean;
  model: string;
  defaultApiUrl: string;
}

export async function fetchApiConfigStatus(): Promise<ApiConfigStatus> {
  const res = await fetch('/api/config/status');
  if (!res.ok) {
    return {
      configured: false,
      model: 'w3.0-video-prime',
      defaultApiUrl: DEFAULT_API_URL,
    };
  }
  return (await res.json()) as ApiConfigStatus;
}

function buildUpstreamHeaders(config?: UpstreamConfig): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config?.apiUrl?.trim()) {
    headers['X-Upstream-Url'] = config.apiUrl.trim();
  }
  if (config?.apiKey?.trim()) {
    headers['X-Upstream-Key'] = config.apiKey.trim();
  }
  return headers;
}

export async function submitGenerationTask(
  payload: GenerationRequestPayload,
  config?: UpstreamConfig,
): Promise<{
  parsed: ParsedUpstreamResponse;
  raw: unknown;
}> {
  const res = await fetch('/api/generations', {
    method: 'POST',
    headers: buildUpstreamHeaders(config),
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const errMsg =
      getNestedString(data, [['error', 'message'], ['error'], ['detail'], ['message']]) ||
      `提交失败（HTTP ${res.status}）`;
    throw new Error(errMsg);
  }

  const parsed = parseUpstreamResponse(data);
  if (!parsed.taskId) {
    throw new Error('接口已响应但未返回有效的任务 ID，请检查接口返回格式。');
  }

  return { parsed, raw: data };
}

export async function queryGenerationTask(
  taskId: string,
  config?: UpstreamConfig,
): Promise<{
  parsed: ParsedUpstreamResponse;
  raw: unknown;
}> {
  const res = await fetch(`/api/generations/${encodeURIComponent(taskId)}`, {
    method: 'GET',
    headers: buildUpstreamHeaders(config),
  });

  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const errMsg =
      getNestedString(data, [['error', 'message'], ['error'], ['detail'], ['message']]) ||
      `查询失败（HTTP ${res.status}）`;
    throw new Error(errMsg);
  }

  const parsed = parseUpstreamResponse(data);
  return { parsed, raw: data };
}
