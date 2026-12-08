import {
  AlertCircle,
  CheckCircle2,
  Film,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { formatElapsed, formatTimestamp } from '../lib/urlUtils';
import type { TaskStatus, VideoTask } from '../types/video';
import { SafeImageThumb } from './MediaThumbnail';

export type TaskFilter = 'all' | 'active' | 'completed' | 'failed';

interface TaskQueuePanelProps {
  tasks: VideoTask[];
  selectedTaskId: string | null;
  nowMs: number;
  autoPollEnabled: boolean;
  pollIntervalSec: number;
  pollingTaskIds: Set<string>;
  onSelectTask: (taskId: string) => void;
  onManualPoll: (taskId: string) => void;
  onReuseParams: (task: VideoTask) => void;
  onDeleteTask: (taskId: string) => void;
  onClearAll: () => void;
  onToggleAutoPoll: () => void;
  onChangePollInterval: (sec: number) => void;
  onOpenImportModal: () => void;
}

const POLL_INTERVAL_OPTIONS = [3, 5, 10] as const;

export function TaskQueuePanel({
  tasks,
  selectedTaskId,
  nowMs,
  autoPollEnabled,
  pollIntervalSec,
  pollingTaskIds,
  onSelectTask,
  onManualPoll,
  onReuseParams,
  onDeleteTask,
  onClearAll,
  onToggleAutoPoll,
  onChangePollInterval,
  onOpenImportModal,
}: TaskQueuePanelProps) {
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const counts = {
    all: tasks.length,
    active: tasks.filter((t) => t.status === 'queued' || t.status === 'processing').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    failed: tasks.filter((t) => t.status === 'failed').length,
  };

  const filteredTasks = tasks.filter((task) => {
    if (filter === 'active' && task.status !== 'queued' && task.status !== 'processing') {
      return false;
    }
    if (filter === 'completed' && task.status !== 'completed') return false;
    if (filter === 'failed' && task.status !== 'failed') return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      task.remoteTaskId.toLowerCase().includes(q) ||
      task.params.prompt.toLowerCase().includes(q) ||
      task.params.resolution.toLowerCase().includes(q)
    );
  });

  const renderStatus = (status: TaskStatus) => {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5" />
          已完成
        </span>
      );
    }
    if (status === 'failed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5" />
          失败
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] whitespace-nowrap">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        {status === 'queued' ? '排队中' : '生成中'}
      </span>
    );
  };

  return (
    <section className="flex flex-col bg-[#11141B] border border-white/[0.08] rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-[#F1F5F9] whitespace-nowrap">多任务队列</h2>

          {/* Interactive segmented filter tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.08] rounded-lg">
            {(
              [
                { id: 'all', label: '全部', count: counts.all },
                { id: 'active', label: '进行中', count: counts.active },
                { id: 'completed', label: '已完成', count: counts.completed },
                { id: 'failed', label: '失败', count: counts.failed },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white/[0.11] text-white'
                    : 'text-[#8A94A6] hover:text-[#EDF0F5]'
                }`}
              >
                {tab.label}
                <span className="ml-1 font-mono tabular-nums text-[11px] opacity-75">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索任务 ID / 提示词"
              className="h-8 w-44 sm:w-52 pl-8 pr-2.5 text-xs bg-[#0B0D11] border border-white/[0.08] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          {/* Polling controls */}
          <button
            type="button"
            onClick={onToggleAutoPoll}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              autoPollEnabled
                ? 'border-[#3B82F6]/40 bg-[#2563EB]/10 text-[#93C5FD]'
                : 'border-white/[0.08] bg-[#0B0D11] text-[#8A94A6]'
            }`}
          >
            {autoPollEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {autoPollEnabled ? '自动轮询' : '已暂停'}
          </button>

          <select
            aria-label="轮询间隔"
            value={pollIntervalSec}
            onChange={(e) => onChangePollInterval(Number(e.target.value))}
            className="h-8 px-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/[0.08] rounded-lg text-[#CBD5E1] focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            {POLL_INTERVAL_OPTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}s
              </option>
            ))}
          </select>

          {tasks.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="h-8 px-2.5 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#EF4444] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 px-2 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-8 px-2.5 text-xs text-[#8A94A6] hover:text-[#F87171] transition-colors whitespace-nowrap cursor-pointer"
              >
                清空
              </button>
            )
          )}
        </div>
      </div>

      {/* Task Rows */}
      {filteredTasks.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-2">
          <p className="text-sm text-[#94A3B8]">
            {tasks.length === 0 ? '暂无复刻任务' : '当前筛选条件下没有匹配的任务'}
          </p>
          <p className="text-xs text-[#64748B]">
            {tasks.length === 0 ? (
              <>
                在左侧提交新任务，或{' '}
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="text-[#60A5FA] hover:underline cursor-pointer"
                >
                  按已有任务 ID 导入轮询
                </button>
              </>
            ) : (
              '尝试切换状态筛选或清空搜索关键词。'
            )}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
          {filteredTasks.map((task) => {
            const isSelected = task.id === selectedTaskId;
            const isPolling = pollingTaskIds.has(task.id);
            const elapsedMs = (task.completedAt ?? nowMs) - task.createdAt;
            const firstImg = task.params.reference_images[0];

            return (
              <div
                key={task.id}
                onClick={() => onSelectTask(task.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTask(task.id);
                  }
                }}
                className={`flex items-center gap-3.5 px-5 py-3.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#2563EB]/10' : 'hover:bg-white/[0.025]'
                }`}
              >
                {/* Compact preview thumb */}
                {firstImg ? (
                  <SafeImageThumb url={firstImg} alt="参考图缩略图" className="w-11 h-11" />
                ) : (
                  <div className="w-11 h-11 rounded-md bg-[#181C25] border border-white/[0.08] flex items-center justify-center text-[#64748B] shrink-0">
                    <Film className="w-4 h-4" />
                  </div>
                )}

                {/* Task info */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-[#EDF0F5] truncate">
                      {task.params.prompt || `导入任务 ${task.remoteTaskId}`}
                    </p>
                    {renderStatus(task.status)}
                  </div>

                  {/* Clean unboxed metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#7B8598]">
                    <span className="truncate max-w-[130px]">{task.remoteTaskId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{task.params.resolution}</span>
                    <span aria-hidden="true">·</span>
                    <span>{task.params.duration}s</span>
                    {task.params.reference_images.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{task.params.reference_images.length}图</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(task.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>耗时 {formatElapsed(elapsedMs)}</span>
                    {task.outputVideos.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#93C5FD]">可预览</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Row Actions */}
                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={isPolling}
                    onClick={() => onManualPoll(task.id)}
                    title="立即查询状态"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8A94A6] hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isPolling ? 'animate-spin' : ''}`} />
                  </button>
                  {task.source === 'created' && (
                    <button
                      type="button"
                      onClick={() => onReuseParams(task)}
                      title="复用此任务参数"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8A94A6] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    title="从列表移除"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8A94A6] hover:text-[#F87171] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
