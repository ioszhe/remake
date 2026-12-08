export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getUrlFilename(raw: string): string {
  try {
    const parsed = new URL(raw);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    return last ? decodeURIComponent(last) : parsed.hostname;
  } catch {
    return raw.slice(0, 48);
  }
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const EXAMPLE_PRESET = {
  prompt:
    '参考原视频的运镜节奏、光影氛围和人物动作，将视频中的两位人物自然替换为参考图中的两位主角，保持面部特征清晰一致、服装细节真实、动作流畅自然。',
  reference_images: [
    'https://mmm-temp.oss-ap-southeast-1.aliyuncs.com/xp/afrika-man-4.jpg',
    'https://mmm-temp.oss-ap-southeast-1.aliyuncs.com/xp/europe-woman-1.jpg',
  ],
  reference_videos: [
    'https://mmm-temp.oss-ap-southeast-1.aliyuncs.com/xp/01_15s.mp4',
  ],
  resolution: '720p' as const,
  ratio: 'adaptive' as const,
  duration: 15,
  audio: true,
  seed: null as number | null,
  prompt_extend: false,
};
