import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImportTaskModal } from './components/ImportTaskModal';
import {
  INITIAL_COMPOSER_DRAFT,
  TaskComposer,
  type ComposerDraft,
  type MediaUrlEntry,
} from './components/TaskComposer';
import { TaskQueuePanel } from './components/TaskQueuePanel';
import { VideoPreviewStage } from './components/VideoPreviewStage';
import {
  DEFAULT_API_URL,
  fetchApiConfigStatus,
  queryGenerationTask,
  submitGenerationTask,
} from './lib/api';
import { EXAMPLE_PRESET } from './lib/urlUtils';
import type {
  GenerationRequestPayload,
  VideoRatio,
  VideoResolution,
  VideoTask,
} from './types/video';

const STORAGE_KEY = 'w30_video_prime_tasks_v1';
const API_URL_STORAGE_KEY = 'w30_video_prime_api_url_v1';
const DRAFT_STORAGE_KEY = 'w30_video_prime_draft_v1';
type WorkspaceTab = 'studio' | 'queue' | 'preview';

const VALID_RESOLUTIONS = new Set<VideoResolution>(['480p', '720p', '1080p']);
const VALID_RATIOS = new Set<VideoRatio>([
  'adaptive',
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9',
]);

function normalizeMediaEntries(raw: unknown): MediaUrlEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [{ url: '', hidden: false }];
  }
  const normalized: MediaUrlEntry[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      normalized.push({ url: item, hidden: false });
    } else if (typeof item === 'object' && item !== null) {
      const obj = item as Record<string, unknown>;
      normalized.push({
        url: typeof obj.url === 'string' ? obj.url : '',
        hidden: Boolean(obj.hidden),
      });
    }
  }
  return normalized.length > 0 ? normalized : [{ url: '', hidden: false }];
}

function loadStoredDraft(fallbackTasks: VideoTask[]): ComposerDraft {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === 'object' && parsed !== null) {
        const obj = parsed as Record<string, unknown>;
        const resolution =
          typeof obj.resolution === 'string' && VALID_RESOLUTIONS.has(obj.resolution as VideoResolution)
            ? (obj.resolution as VideoResolution)
            : INITIAL_COMPOSER_DRAFT.resolution;
        const ratio =
          typeof obj.ratio === 'string' && VALID_RATIOS.has(obj.ratio as VideoRatio)
            ? (obj.ratio as VideoRatio)
            : INITIAL_COMPOSER_DRAFT.ratio;
        const rawDuration = Number(obj.duration);
        const duration =
          Number.isFinite(rawDuration) && rawDuration >= 3 && rawDuration <= 15
            ? Math.round(rawDuration)
            : INITIAL_COMPOSER_DRAFT.duration;

        return {
          prompt: typeof obj.prompt === 'string' ? obj.prompt : '',
          referenceImages: normalizeMediaEntries(obj.referenceImages),
          referenceVideos: normalizeMediaEntries(obj.referenceVideos),
          ignoreImagesSection: Boolean(obj.ignoreImagesSection),
          ignoreVideosSection: Boolean(obj.ignoreVideosSection),
          resolution,
          ratio,
          duration,
          audio: typeof obj.audio === 'boolean' ? obj.audio : INITIAL_COMPOSER_DRAFT.audio,
          seedInput: typeof obj.seedInput === 'string' ? obj.seedInput : '',
          promptExtend:
            typeof obj.promptExtend === 'boolean'
              ? obj.promptExtend
              : INITIAL_COMPOSER_DRAFT.promptExtend,
        };
      }
    }
  } catch {
    // Ignore parse/storage errors
  }

  const lastCreated = fallbackTasks.find((t) => t.source === 'created');
  if (lastCreated) {
    return {
      prompt: lastCreated.params.prompt,
      referenceImages:
        lastCreated.params.reference_images.length > 0
          ? lastCreated.params.reference_images.map((url) => ({ url, hidden: false }))
          : [{ url: '', hidden: false }],
      referenceVideos:
        lastCreated.params.reference_videos.length > 0
          ? lastCreated.params.reference_videos.map((url) => ({ url, hidden: false }))
          : [{ url: '', hidden: false }],
      ignoreImagesSection: lastCreated.params.reference_images.length === 0,
      ignoreVideosSection: lastCreated.params.reference_videos.length === 0,
      resolution: lastCreated.params.resolution,
      ratio: lastCreated.params.ratio,
      duration: lastCreated.params.duration,
      audio: lastCreated.params.audio,
      seedInput: lastCreated.params.seed !== null ? String(lastCreated.params.seed) : '',
      promptExtend: lastCreated.params.prompt_extend,
    };
  }

  return INITIAL_COMPOSER_DRAFT;
}

function loadStoredApiUrl(): string {
  try {
    const saved = localStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && saved.startsWith('https://')) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_API_URL;
}

function loadStoredTasks(): VideoTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is VideoTask =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as VideoTask).id === 'string' &&
        typeof (item as VideoTask).remoteTaskId === 'string',
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [tasks, setTasks] = useState<VideoTask[]>(() => loadStoredTasks());
  const [draft, setDraft] = useState<ComposerDraft>(() => loadStoredDraft(tasks));
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() => tasks[0]?.id ?? null);

  const [submitting, setSubmitting] = useState(false);
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [apiUrl, setApiUrl] = useState<string>(() => loadStoredApiUrl());
  const [apiKey, setApiKey] = useState<string>('');
  const [autoPollEnabled, setAutoPollEnabled] = useState(true);
  const [pollIntervalSec, setPollIntervalSec] = useState(5);
  const [pollingTaskIds, setPollingTaskIds] = useState<Set<string>>(() => new Set());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);

  const inFlightRef = useRef<Set<string>>(new Set());
  const tasksRef = useRef<VideoTask[]>(tasks);
  tasksRef.current = tasks;
  const apiUrlRef = useRef<string>(apiUrl);
  apiUrlRef.current = apiUrl;
  const apiKeyRef = useRef<string>(apiKey);
  apiKeyRef.current = apiKey;

  const showNotice = useCallback((message: string) => {
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  // Persist tasks and API URL (never persist API key)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks.slice(0, 100)));
    } catch {
      // Ignore storage quota errors
    }
  }, [tasks]);

  useEffect(() => {
    try {
      if (apiUrl.trim()) {
        localStorage.setItem(API_URL_STORAGE_KEY, apiUrl.trim());
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [apiUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [draft]);

  // Check server-side API key configuration status
  useEffect(() => {
    let cancelled = false;
    fetchApiConfigStatus()
      .then((status) => {
        if (!cancelled) setApiConfigured(status.configured);
      })
      .catch(() => {
        if (!cancelled) setApiConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasActiveTasks = useMemo(
    () => tasks.some((t) => t.status === 'queued' || t.status === 'processing'),
    [tasks],
  );

  // Live 1s elapsed timer while tasks are running
  useEffect(() => {
    if (!hasActiveTasks) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [hasActiveTasks]);

  // Poll a single task by local id
  const pollSingleTask = useCallback(async (localTaskId: string) => {
    const target = tasksRef.current.find((t) => t.id === localTaskId);
    if (!target) return;
    if (inFlightRef.current.has(localTaskId)) return;

    inFlightRef.current.add(localTaskId);
    setPollingTaskIds(new Set(inFlightRef.current));

    try {
      const { parsed, raw } = await queryGenerationTask(target.remoteTaskId, {
        apiUrl: target.apiUrl || apiUrlRef.current,
        apiKey: apiKeyRef.current,
      });
      const updatedAt = Date.now();
      const isFinished = parsed.status === 'completed' || parsed.status === 'failed';

      setTasks((prev) =>
        prev.map((item) => {
          if (item.id !== localTaskId) return item;
          return {
            ...item,
            status: parsed.status,
            rawStatus: parsed.rawStatus,
            updatedAt,
            completedAt: isFinished ? item.completedAt ?? updatedAt : undefined,
            pollCount: item.pollCount + 1,
            progress: parsed.progress ?? item.progress,
            outputVideos:
              parsed.videoUrls.length > 0 ? parsed.videoUrls : item.outputVideos,
            errorMessage: parsed.errorMessage,
            rawResponse: raw,
          };
        }),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '轮询请求失败';
      setTasks((prev) =>
        prev.map((item) => {
          if (item.id !== localTaskId) return item;
          return {
            ...item,
            updatedAt: Date.now(),
            pollCount: item.pollCount + 1,
            errorMessage: item.status === 'failed' ? msg : item.errorMessage,
          };
        }),
      );
    } finally {
      inFlightRef.current.delete(localTaskId);
      setPollingTaskIds(new Set(inFlightRef.current));
    }
  }, []);

  // Automatic concurrent polling loop for all active tasks
  useEffect(() => {
    if (!autoPollEnabled || !hasActiveTasks) return;

    const runBatchPoll = () => {
      const activeIds = tasksRef.current
        .filter((t) => t.status === 'queued' || t.status === 'processing')
        .map((t) => t.id);

      if (activeIds.length === 0) return;
      void Promise.allSettled(activeIds.map((id) => pollSingleTask(id)));
    };

    const timer = setInterval(runBatchPoll, pollIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [autoPollEnabled, hasActiveTasks, pollIntervalSec, pollSingleTask]);

  const handleCreateTask = useCallback(
    async (payload: GenerationRequestPayload) => {
      setSubmitting(true);
      const currentEndpoint = apiUrlRef.current.trim() || DEFAULT_API_URL;
      try {
        const { parsed, raw } = await submitGenerationTask(payload, {
          apiUrl: currentEndpoint,
          apiKey: apiKeyRef.current,
        });
        const now = Date.now();
        const localId = `${parsed.taskId}-${now}`;
        const newTask: VideoTask = {
          id: localId,
          remoteTaskId: parsed.taskId!,
          status: parsed.status,
          rawStatus: parsed.rawStatus,
          createdAt: now,
          updatedAt: now,
          completedAt:
            parsed.status === 'completed' || parsed.status === 'failed' ? now : undefined,
          pollCount: 0,
          progress: parsed.progress,
          params: payload,
          outputVideos: parsed.videoUrls,
          errorMessage: parsed.errorMessage,
          rawResponse: raw,
          source: 'created',
          apiUrl: currentEndpoint,
        };

        setTasks((prev) => [newTask, ...prev]);
        setSelectedTaskId(localId);
        showNotice(`任务已提交（ID: ${parsed.taskId!.slice(0, 12)}...），已开始自动轮询`);
      } finally {
        setSubmitting(false);
      }
    },
    [showNotice],
  );

  const handleImportTask = useCallback(
    async (remoteTaskId: string, referenceVideoUrl?: string) => {
      const existing = tasksRef.current.find((t) => t.remoteTaskId === remoteTaskId);
      if (existing) {
        setSelectedTaskId(existing.id);
        void pollSingleTask(existing.id);
        showNotice('该任务已在队列中，已为你立即刷新状态');
        return;
      }

      const currentEndpoint = apiUrlRef.current.trim() || DEFAULT_API_URL;
      const { parsed, raw } = await queryGenerationTask(remoteTaskId, {
        apiUrl: currentEndpoint,
        apiKey: apiKeyRef.current,
      });
      const now = Date.now();
      const localId = `${remoteTaskId}-${now}`;
      const importedTask: VideoTask = {
        id: localId,
        remoteTaskId,
        status: parsed.status,
        rawStatus: parsed.rawStatus,
        createdAt: now,
        updatedAt: now,
        completedAt:
          parsed.status === 'completed' || parsed.status === 'failed' ? now : undefined,
        pollCount: 1,
        progress: parsed.progress,
        params: {
          prompt: '',
          reference_images: [],
          reference_videos: referenceVideoUrl ? [referenceVideoUrl] : [],
          resolution: '720p',
          ratio: 'adaptive',
          duration: 15,
          audio: true,
          seed: null,
          prompt_extend: false,
        },
        outputVideos: parsed.videoUrls,
        errorMessage: parsed.errorMessage,
        rawResponse: raw,
        source: 'imported',
        apiUrl: currentEndpoint,
      };

      setTasks((prev) => [importedTask, ...prev]);
      setSelectedTaskId(localId);
      setActiveTab('studio');
      showNotice(`已导入任务 ${remoteTaskId.slice(0, 12)}...`);
    },
    [pollSingleTask, showNotice],
  );

  const handleReuseParams = useCallback(
    (task: VideoTask) => {
      setDraft({
        prompt: task.params.prompt,
        referenceImages:
          task.params.reference_images.length > 0
            ? task.params.reference_images.map((url) => ({ url, hidden: false }))
            : [{ url: '', hidden: false }],
        referenceVideos:
          task.params.reference_videos.length > 0
            ? task.params.reference_videos.map((url) => ({ url, hidden: false }))
            : [{ url: '', hidden: false }],
        ignoreImagesSection: task.params.reference_images.length === 0,
        ignoreVideosSection: task.params.reference_videos.length === 0,
        resolution: task.params.resolution,
        ratio: task.params.ratio,
        duration: task.params.duration,
        audio: task.params.audio,
        seedInput: task.params.seed !== null ? String(task.params.seed) : '',
        promptExtend: task.params.prompt_extend,
      });
      setActiveTab('studio');
      showNotice('已将任务参数回填至左侧表单');
    },
    [showNotice],
  );

  const handleLoadExample = useCallback(() => {
    setDraft({
      prompt: EXAMPLE_PRESET.prompt,
      referenceImages: EXAMPLE_PRESET.reference_images.map((url) => ({ url, hidden: false })),
      referenceVideos: EXAMPLE_PRESET.reference_videos.map((url) => ({ url, hidden: false })),
      ignoreImagesSection: false,
      ignoreVideosSection: false,
      resolution: EXAMPLE_PRESET.resolution,
      ratio: EXAMPLE_PRESET.ratio,
      duration: EXAMPLE_PRESET.duration,
      audio: EXAMPLE_PRESET.audio,
      seedInput: '',
      promptExtend: EXAMPLE_PRESET.prompt_extend,
    });
    setActiveTab('studio');
    showNotice('已填入参考视频与双人参考图示例地址');
  }, [showNotice]);

  const handleDeleteTask = useCallback((taskId: string) => {
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      setSelectedTaskId((cur) => (cur === taskId ? next[0]?.id ?? null : cur));
      return next;
    });
  }, []);

  const handleClearAll = useCallback(() => {
    setTasks([]);
    setSelectedTaskId(null);
    showNotice('已清空本地任务队列记录');
  }, [showNotice]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? tasks[0] ?? null,
    [tasks, selectedTaskId],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D11] text-[#EDF0F5]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B0D11]/95 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="font-display text-base font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            影刻工坊
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            aria-label="主导航"
            className="flex items-center gap-6 text-sm font-medium text-[#94A3B8] overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                activeTab === 'studio'
                  ? 'text-[#F8FAFC] border-[#3B82F6]'
                  : 'border-transparent hover:text-[#EDF0F5]'
              }`}
            >
              工作台
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                activeTab === 'queue'
                  ? 'text-[#F8FAFC] border-[#3B82F6]'
                  : 'border-transparent hover:text-[#EDF0F5]'
              }`}
            >
              任务队列
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                activeTab === 'preview'
                  ? 'text-[#F8FAFC] border-[#3B82F6]'
                  : 'border-transparent hover:text-[#EDF0F5]'
              }`}
            >
              对比预览
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="py-1 border-b-2 border-transparent hover:text-[#EDF0F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              按ID查询
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleLoadExample}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              载入示例
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-6 py-6">
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] xl:grid-cols-[450px_minmax(0,1fr)] gap-6 items-start">
            <div className="lg:sticky lg:top-20">
              <TaskComposer
                draft={draft}
                onChangeDraft={setDraft}
                apiUrl={apiUrl}
                onChangeApiUrl={setApiUrl}
                apiKey={apiKey}
                onChangeApiKey={setApiKey}
                onSubmit={handleCreateTask}
                submitting={submitting}
                apiConfigured={apiConfigured}
              />
            </div>

            <div className="min-w-0 space-y-6">
              <VideoPreviewStage
                task={selectedTask}
                nowMs={nowMs}
                pollingTaskIds={pollingTaskIds}
                onManualPoll={(id) => void pollSingleTask(id)}
                onReuseParams={handleReuseParams}
                onLoadExample={handleLoadExample}
                onOpenImportModal={() => setImportModalOpen(true)}
              />

              <TaskQueuePanel
                tasks={tasks}
                selectedTaskId={selectedTask?.id ?? null}
                nowMs={nowMs}
                autoPollEnabled={autoPollEnabled}
                pollIntervalSec={pollIntervalSec}
                pollingTaskIds={pollingTaskIds}
                onSelectTask={setSelectedTaskId}
                onManualPoll={(id) => void pollSingleTask(id)}
                onReuseParams={handleReuseParams}
                onDeleteTask={handleDeleteTask}
                onClearAll={handleClearAll}
                onToggleAutoPoll={() => setAutoPollEnabled((v) => !v)}
                onChangePollInterval={setPollIntervalSec}
                onOpenImportModal={() => setImportModalOpen(true)}
              />
            </div>
          </div>
        )}

        {activeTab === 'queue' && (
          <div className="space-y-6">
            <TaskQueuePanel
              tasks={tasks}
              selectedTaskId={selectedTask?.id ?? null}
              nowMs={nowMs}
              autoPollEnabled={autoPollEnabled}
              pollIntervalSec={pollIntervalSec}
              pollingTaskIds={pollingTaskIds}
              onSelectTask={(id) => {
                setSelectedTaskId(id);
                setActiveTab('preview');
              }}
              onManualPoll={(id) => void pollSingleTask(id)}
              onReuseParams={handleReuseParams}
              onDeleteTask={handleDeleteTask}
              onClearAll={handleClearAll}
              onToggleAutoPoll={() => setAutoPollEnabled((v) => !v)}
              onChangePollInterval={setPollIntervalSec}
              onOpenImportModal={() => setImportModalOpen(true)}
            />
          </div>
        )}

        {activeTab === 'preview' && (
          <div className="space-y-6">
            <VideoPreviewStage
              task={selectedTask}
              nowMs={nowMs}
              pollingTaskIds={pollingTaskIds}
              onManualPoll={(id) => void pollSingleTask(id)}
              onReuseParams={handleReuseParams}
              onLoadExample={handleLoadExample}
              onOpenImportModal={() => setImportModalOpen(true)}
            />

            {tasks.length > 1 && (
              <TaskQueuePanel
                tasks={tasks}
                selectedTaskId={selectedTask?.id ?? null}
                nowMs={nowMs}
                autoPollEnabled={autoPollEnabled}
                pollIntervalSec={pollIntervalSec}
                pollingTaskIds={pollingTaskIds}
                onSelectTask={setSelectedTaskId}
                onManualPoll={(id) => void pollSingleTask(id)}
                onReuseParams={handleReuseParams}
                onDeleteTask={handleDeleteTask}
                onClearAll={handleClearAll}
                onToggleAutoPoll={() => setAutoPollEnabled((v) => !v)}
                onChangePollInterval={setPollIntervalSec}
                onOpenImportModal={() => setImportModalOpen(true)}
              />
            )}
          </div>
        )}
      </main>

      {/* Import by Task ID Modal */}
      <ImportTaskModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportTask}
      />

      {/* Subtle transient feedback toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-lg bg-[#1A1F2B] border border-white/[0.12] text-xs font-medium text-[#F1F5F9] shadow-xl"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
