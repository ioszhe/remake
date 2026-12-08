import { Loader2, Search, X } from 'lucide-react';
import { useState } from 'react';
import { isSafeHttpUrl } from '../lib/urlUtils';

interface ImportTaskModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (taskId: string, referenceVideoUrl?: string) => Promise<void>;
}

const TASK_ID_REGEX = /^[a-zA-Z0-9_-]{4,128}$/;

export function ImportTaskModal({ open, onClose, onImport }: ImportTaskModalProps) {
  const [taskId, setTaskId] = useState('');
  const [refVideoUrl, setRefVideoUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedId = taskId.trim();
    if (!TASK_ID_REGEX.test(trimmedId)) {
      setError('请输入有效的任务 ID（例如 364dcbb2-c4f6-45f2-9110-8e2a3f1a51c0）。');
      return;
    }

    const trimmedRefVideo = refVideoUrl.trim();
    if (trimmedRefVideo && !isSafeHttpUrl(trimmedRefVideo)) {
      setError('参考视频地址需为有效的 http/https URL。');
      return;
    }

    setLoading(true);
    try {
      await onImport(trimmedId, trimmedRefVideo || undefined);
      setTaskId('');
      setRefVideoUrl('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '查询任务失败，请检查任务 ID 是否正确。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#131720] border border-white/[0.1] rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 id="import-modal-title" className="text-sm font-semibold text-[#F8FAFC]">
            按任务 ID 导入查询
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8A94A6] hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="import-task-id" className="block text-xs font-semibold text-[#CBD5E1]">
              任务 ID
            </label>
            <input
              id="import-task-id"
              type="text"
              autoFocus
              value={taskId}
              onChange={(e) => {
                setError(null);
                setTaskId(e.target.value);
              }}
              placeholder="364dcbb2-c4f6-45f2-9110-8e2a3f1a51c0"
              className="w-full h-10 px-3 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="import-ref-video" className="block text-xs font-semibold text-[#CBD5E1]">
              关联参考视频地址（可选，用于成片左右对比）
            </label>
            <input
              id="import-ref-video"
              type="url"
              value={refVideoUrl}
              onChange={(e) => {
                setError(null);
                setRefVideoUrl(e.target.value);
              }}
              placeholder="https://example.com/original.mp4"
              className="w-full h-10 px-3 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  查询中...
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  查询并加入轮询
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
