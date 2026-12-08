export type TaskStatus = 'queued' | 'processing' | 'completed' | 'failed';

export type VideoResolution = '480p' | '720p' | '1080p';
export type VideoRatio = 'adaptive' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4' | '21:9';

export interface GenerationRequestPayload {
  prompt: string;
  reference_images: string[];
  reference_videos: string[];
  resolution: VideoResolution;
  ratio: VideoRatio;
  duration: number;
  audio: boolean;
  seed: number | null;
  prompt_extend: boolean;
}

export interface VideoTask {
  id: string;
  remoteTaskId: string;
  status: TaskStatus;
  rawStatus: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  pollCount: number;
  progress: number | null;
  params: GenerationRequestPayload;
  outputVideos: string[];
  errorMessage: string | null;
  rawResponse: unknown;
  source: 'created' | 'imported';
  apiUrl?: string;
}

export interface ParsedUpstreamResponse {
  taskId: string | null;
  status: TaskStatus;
  rawStatus: string;
  videoUrls: string[];
  errorMessage: string | null;
  progress: number | null;
}
