import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatElapsed, formatTimestamp, getUrlFilename, sanitizeHttpUrl } from '../lib/urlUtils';
import type { VideoTask } from '../types/video';
import { SafeImageThumb } from './MediaThumbnail';

interface VideoPreviewStageProps {
  task: VideoTask | null;
  nowMs: number;
  pollingTaskIds: Set<string>;
  onManualPoll: (taskId: string) => void;
  onReuseParams: (task: VideoTask) => void;
  onLoadExample: () => void;
  onOpenImportModal: () => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.5] as const;

export function VideoPreviewStage({
  task,
  nowMs,
  pollingTaskIds,
  onManualPoll,
  onReuseParams,
  onLoadExample,
  onOpenImportModal,
}: VideoPreviewStageProps) {
  const [viewMode, setViewMode] = useState<'output' | 'compare'>('output');
  const [selectedVideoIdx, setSelectedVideoIdx] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [syncPlaying, setSyncPlaying] = useState(false);

  const outputVideoRef = useRef<HTMLVideoElement | null>(null);
  const refVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setSelectedVideoIdx(0);
    setSyncPlaying(false);
  }, [task?.id]);

  useEffect(() => {
    if (outputVideoRef.current) {
      outputVideoRef.current.playbackRate = playbackRate;
    }
    if (refVideoRef.current) {
      refVideoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, viewMode, selectedVideoIdx]);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField((cur) => (cur === label ? null : cur)), 1800);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  const handleSyncToggle = () => {
    const outEl = outputVideoRef.current;
    const refEl = refVideoRef.current;
    if (!outEl || !refEl) return;

    if (syncPlaying) {
      outEl.pause();
      refEl.pause();
      setSyncPlaying(false);
    } else {
      refEl.currentTime = outEl.currentTime;
      void outEl.play().catch(() => {});
      void refEl.play().catch(() => {});
      setSyncPlaying(true);
    }
  };

  const handleSyncRestart = () => {
    const outEl = outputVideoRef.current;
    const refEl = refVideoRef.current;
    if (outEl) outEl.currentTime = 0;
    if (refEl) refEl.currentTime = 0;
    if (outEl && refEl) {
      void outEl.play().catch(() => {});
      void refEl.play().catch(() => {});
      setSyncPlaying(true);
    }
  };

  // Empty State
  if (!task) {
    return (
      <section className="flex flex-col justify-between bg-[#11141B] border border-white/[0.08] rounded-xl p-8 min-h-[420px]">
        <div className="max-w-xl space-y-4">
          <p className="text-xs font-medium text-[#60A5FA]">W3.0 Video Prime 复刻预览台</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            输入参考视频与多张人物图地址，并发复刻并实时对比成片
          </h1>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            在左侧粘贴参考视频 URL 和多张参考图片 URL，提交后系统将自动按任务 ID 并发轮询结果。生成完成后可直接在此播放成片，或切换左右分屏与原视频同步对比。
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 py-6 my-6 border-y border-white/[0.07]">
          <div className="space-y-1.5">
            <span className="text-xs font-mono tabular-nums text-[#64748B]">01</span>
            <h3 className="text-sm font-semibold text-[#EDF0F5]">多图与视频地址输入</h3>
            <p className="text-xs text-[#8A94A6] leading-relaxed">
              无需上传文件，支持逐条添加或批量粘贴多张参考图片 URL，实时预览素材。
            </p>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-mono tabular-nums text-[#64748B]">02</span>
            <h3 className="text-sm font-semibold text-[#EDF0F5]">多任务独立轮询</h3>
            <p className="text-xs text-[#8A94A6] leading-relaxed">
              同时提交多组参数对比实验，队列自动后台轮询状态，也可导入已有任务 ID。
            </p>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-mono tabular-nums text-[#64748B]">03</span>
            <h3 className="text-sm font-semibold text-[#EDF0F5]">原片与成片同步对比</h3>
            <p className="text-xs text-[#8A94A6] leading-relaxed">
              支持倍速回放、循环播放、左右分屏同步对比及成片地址一键复制下载。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onLoadExample}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            一键填入示例地址
          </button>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            按已有任务 ID 导入查询
          </button>
        </div>
      </section>
    );
  }

  const isPollingNow = pollingTaskIds.has(task.id);
  const elapsedMs = (task.completedAt ?? nowMs) - task.createdAt;
  const activeOutputUrl = sanitizeHttpUrl(task.outputVideos[selectedVideoIdx] || '');
  const primaryRefVideoUrl = sanitizeHttpUrl(task.params.reference_videos[0] || '');
  const canCompare = Boolean(activeOutputUrl && primaryRefVideoUrl);

  return (
    <section className="flex flex-col bg-[#11141B] border border-white/[0.08] rounded-xl overflow-hidden">
      {/* Stage Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 border-b border-white/[0.07]">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2.5">
            {task.status === 'completed' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C55E] shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                已完成
              </span>
            )}
            {(task.status === 'queued' || task.status === 'processing') && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#60A5FA] shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {task.status === 'queued' ? '排队中' : '生成中'}
              </span>
            )}
            {task.status === 'failed' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF4444] shrink-0">
                <AlertCircle className="w-3.5 h-3.5" />
                生成失败
              </span>
            )}
            <span className="text-[#475569]" aria-hidden="true">
              /
            </span>
            <h2 className="text-sm font-semibold text-[#F1F5F9] truncate">
              {task.params.prompt || `导入任务 ${task.remoteTaskId}`}
            </h2>
          </div>

          {/* Unboxed metadata row with typographic separators */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8A94A6] font-mono tabular-nums">
            <button
              type="button"
              onClick={() => handleCopy(task.remoteTaskId, 'taskId')}
              title="点击复制完整任务 ID"
              className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
            >
              <span>ID {task.remoteTaskId.slice(0, 14)}...</span>
              {copiedField === 'taskId' ? (
                <Check className="w-3 h-3 text-[#22C55E]" />
              ) : (
                <Copy className="w-3 h-3 text-[#64748B]" />
              )}
            </button>
            <span aria-hidden="true">·</span>
            <span>{task.params.resolution}</span>
            <span aria-hidden="true">·</span>
            <span>{task.params.ratio}</span>
            <span aria-hidden="true">·</span>
            <span>{task.params.duration}s</span>
            <span aria-hidden="true">·</span>
            <span>{task.params.audio ? '含音频' : '静音'}</span>
            <span aria-hidden="true">·</span>
            <span>耗时 {formatElapsed(elapsedMs)}</span>
            <span aria-hidden="true">·</span>
            <span>轮询 {task.pollCount} 次</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {task.source === 'created' && (
            <button
              type="button"
              onClick={() => onReuseParams(task)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              复用参数
            </button>
          )}
          <button
            type="button"
            disabled={isPollingNow}
            onClick={() => onManualPoll(task.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPollingNow ? 'animate-spin' : ''}`} />
            查询状态
          </button>
        </div>
      </div>

      {/* Video Cinema Stage */}
      <div className="p-5 space-y-4 bg-[#0B0D11]/60">
        {task.status === 'completed' && activeOutputUrl ? (
          <>
            {/* Player controls bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.08] rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('output')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'output'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-[#EDF0F5]'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  成片预览
                </button>
                <button
                  type="button"
                  disabled={!canCompare}
                  onClick={() => setViewMode('compare')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed ${
                    viewMode === 'compare'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-[#EDF0F5]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  原片对比
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {viewMode === 'compare' && canCompare && (
                  <>
                    <button
                      type="button"
                      onClick={handleSyncToggle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {syncPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          同步暂停
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          同步播放
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncRestart}
                      className="px-2.5 py-1.5 text-xs text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      从头同步
                    </button>
                  </>
                )}

                <div className="flex items-center gap-1 p-0.5 bg-[#0B0D11] border border-white/[0.08] rounded-lg">
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                        playbackRate === rate
                          ? 'bg-white/[0.12] text-white'
                          : 'text-[#8A94A6] hover:text-[#EDF0F5]'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setLoopEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    loopEnabled
                      ? 'border-[#3B82F6]/60 text-[#93C5FD] bg-[#2563EB]/10'
                      : 'border-white/[0.08] text-[#8A94A6] hover:text-[#EDF0F5]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  循环
                </button>
              </div>
            </div>

            {/* Video viewport */}
            {viewMode === 'compare' && canCompare ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#8A94A6]">
                    <span className="font-medium text-[#CBD5E1]">原始参考视频</span>
                    <span className="font-mono truncate max-w-[200px]">
                      {getUrlFilename(primaryRefVideoUrl!)}
                    </span>
                  </div>
                  <video
                    ref={refVideoRef}
                    src={primaryRefVideoUrl!}
                    controls
                    loop={loopEnabled}
                    playsInline
                    className="w-full aspect-video max-h-[380px] rounded-lg bg-black border border-white/[0.08] object-contain"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#8A94A6]">
                    <span className="font-medium text-[#93C5FD]">复刻成片</span>
                    <span className="font-mono truncate max-w-[200px]">
                      {getUrlFilename(activeOutputUrl)}
                    </span>
                  </div>
                  <video
                    ref={outputVideoRef}
                    src={activeOutputUrl}
                    controls
                    loop={loopEnabled}
                    playsInline
                    className="w-full aspect-video max-h-[380px] rounded-lg bg-black border border-[#3B82F6]/40 object-contain"
                  />
                </div>
              </div>
            ) : (
              <div className="relative">
                <video
                  ref={outputVideoRef}
                  key={activeOutputUrl}
                  src={activeOutputUrl}
                  controls
                  loop={loopEnabled}
                  playsInline
                  className="w-full aspect-video max-h-[440px] rounded-lg bg-black border border-white/[0.08] object-contain"
                />
              </div>
            )}

            {/* Multiple outputs switcher if API returns more than 1 video */}
            {task.outputVideos.length > 1 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#8A94A6]">成片列表：</span>
                {task.outputVideos.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setSelectedVideoIdx(idx)}
                    className={`px-2.5 py-1 rounded-md font-mono tabular-nums transition-colors cursor-pointer ${
                      idx === selectedVideoIdx
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white/[0.04] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    视频 #{idx + 1}
                  </button>
                ))}
              </div>
            )}

            {/* Output link actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="min-w-0 flex-1 text-xs font-mono text-[#8A94A6] truncate">
                {activeOutputUrl}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(activeOutputUrl, 'videoUrl')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {copiedField === 'videoUrl' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                      已复制链接
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      复制成片地址
                    </>
                  )}
                </button>
                <a
                  href={activeOutputUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  打开 / 下载成片
                </a>
              </div>
            </div>
          </>
        ) : task.status === 'failed' ? (
          <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-lg bg-[#141720] border border-[#EF4444]/25 space-y-3">
            <AlertCircle className="w-8 h-8 text-[#EF4444]" />
            <div className="space-y-1 max-w-md">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">视频复刻任务未成功完成</h3>
              <p className="text-xs text-[#FCA5A5] leading-relaxed break-words">
                {task.errorMessage || '上游接口返回失败状态，请展开下方原始响应查看详情。'}
              </p>
            </div>
            {task.source === 'created' && (
              <button
                type="button"
                onClick={() => onReuseParams(task)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                复用参数重新提交
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-lg bg-[#141720] border border-white/[0.07] space-y-5">
            <Loader2 className="w-8 h-8 text-[#3B82F6] animate-spin" />
            <div className="space-y-1.5 max-w-md">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                {task.status === 'queued'
                  ? '任务已进入生成队列，等待算力调度'
                  : '正在进行视频动作与主体复刻渲染'}
              </h3>
              <p className="text-xs text-[#8A94A6] font-mono tabular-nums">
                上游状态 {task.rawStatus} · 已耗时 {formatElapsed(elapsedMs)} · 已自动轮询{' '}
                {task.pollCount} 次 · 更新于 {formatTimestamp(task.updatedAt)}
              </p>
            </div>

            <div className="w-full max-w-sm space-y-1.5">
              {task.progress !== null ? (
                <progress
                  value={Math.max(4, task.progress)}
                  max={100}
                  className="block h-1.5 w-full overflow-hidden rounded-full appearance-none [&::-webkit-progress-bar]:bg-white/[0.06] [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:bg-[#3B82F6] [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-[#3B82F6]"
                />
              ) : (
                <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                  <div className="h-full w-1/3 bg-[#3B82F6] rounded-full animate-pulse" />
                </div>
              )}
              {task.progress !== null && (
                <p className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                  渲染进度 {task.progress}%
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reference inputs & Raw JSON inspector */}
      <div className="px-5 py-4 border-t border-white/[0.07] space-y-4">
        {(task.params.reference_images.length > 0 || task.params.reference_videos.length > 0) && (
          <div className="flex flex-wrap items-start gap-6">
            {task.params.reference_images.length > 0 && (
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#8A94A6]">
                  参考图片 ({task.params.reference_images.length})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {task.params.reference_images.map((url, idx) => {
                    const safe = sanitizeHttpUrl(url);
                    if (!safe) {
                      return (
                        <div key={`${url}-${idx}`} title={url}>
                          <SafeImageThumb url={url} alt={`参考图 ${idx + 1}`} className="w-12 h-12" />
                        </div>
                      );
                    }
                    return (
                      <a
                        key={`${url}-${idx}`}
                        href={safe}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={url}
                        className="group relative block"
                      >
                        <SafeImageThumb
                          url={url}
                          alt={`参考图 ${idx + 1}`}
                          className="w-12 h-12 group-hover:border-[#3B82F6] transition-colors"
                        />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {task.params.reference_videos.length > 0 && (
              <div className="space-y-2 min-w-0 flex-1">
                <span className="block text-xs font-medium text-[#8A94A6]">
                  参考视频 ({task.params.reference_videos.length})
                </span>
                <div className="space-y-1">
                  {task.params.reference_videos.map((url, idx) => {
                    const safe = sanitizeHttpUrl(url);
                    return (
                      <div key={`${url}-${idx}`} className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-[#64748B] shrink-0">#{idx + 1}</span>
                        {safe ? (
                          <a
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[#93C5FD] hover:underline truncate max-w-md"
                          >
                            <span className="truncate">{url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="font-mono text-[#94A3B8] truncate">{url}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => setShowRawJson((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8A94A6] hover:text-[#EDF0F5] transition-colors cursor-pointer"
          >
            {showRawJson ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            原始接口响应 (JSON)
          </button>

          {showRawJson && (
            <pre className="mt-2.5 p-3.5 rounded-lg bg-[#0B0D11] border border-white/[0.07] text-[11px] font-mono text-[#94A3B8] overflow-x-auto max-h-60 leading-relaxed">
              {JSON.stringify(task.rawResponse, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </section>
  );
}
