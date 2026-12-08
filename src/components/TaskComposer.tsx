import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_API_URL } from '../lib/api';
import { EXAMPLE_PRESET, getUrlFilename, isSafeHttpUrl, sanitizeHttpUrl } from '../lib/urlUtils';
import type { GenerationRequestPayload, VideoRatio, VideoResolution } from '../types/video';
import { SafeImageThumb, SafeVideoThumb } from './MediaThumbnail';

export interface MediaUrlEntry {
  url: string;
  hidden: boolean;
}

export interface ComposerDraft {
  prompt: string;
  referenceImages: MediaUrlEntry[];
  referenceVideos: MediaUrlEntry[];
  ignoreImagesSection: boolean;
  ignoreVideosSection: boolean;
  resolution: VideoResolution;
  ratio: VideoRatio;
  duration: number;
  audio: boolean;
  seedInput: string;
  promptExtend: boolean;
}

export const INITIAL_COMPOSER_DRAFT: ComposerDraft = {
  prompt: '',
  referenceImages: [{ url: '', hidden: false }],
  referenceVideos: [{ url: '', hidden: false }],
  ignoreImagesSection: false,
  ignoreVideosSection: false,
  resolution: '720p',
  ratio: 'adaptive',
  duration: 15,
  audio: true,
  seedInput: '',
  promptExtend: false,
};

const RESOLUTIONS: VideoResolution[] = ['480p', '720p', '1080p'];
const RATIOS: { value: VideoRatio; label: string }[] = [
  { value: 'adaptive', label: '自适应' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
];
const DURATION_PRESETS = [5, 10, 15];

interface TaskComposerProps {
  draft: ComposerDraft;
  onChangeDraft: (next: ComposerDraft) => void;
  apiUrl: string;
  onChangeApiUrl: (url: string) => void;
  apiKey: string;
  onChangeApiKey: (key: string) => void;
  onSubmit: (payload: GenerationRequestPayload) => Promise<void>;
  submitting: boolean;
  apiConfigured: boolean | null;
}

export function TaskComposer({
  draft,
  onChangeDraft,
  apiUrl,
  onChangeApiUrl,
  apiKey,
  onChangeApiKey,
  onSubmit,
  submitting,
  apiConfigured,
}: TaskComposerProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [showApiConfig, setShowApiConfig] = useState(true);
  const [showApiKey, setShowApiKey] = useState(false);

  const activeImages = draft.ignoreImagesSection
    ? []
    : draft.referenceImages
        .filter((item) => !item.hidden)
        .map((item) => item.url.trim())
        .filter(Boolean);
  const activeVideos = draft.ignoreVideosSection
    ? []
    : draft.referenceVideos
        .filter((item) => !item.hidden)
        .map((item) => item.url.trim())
        .filter(Boolean);

  const updateField = <K extends keyof ComposerDraft>(key: K, value: ComposerDraft[K]) => {
    setFormError(null);
    onChangeDraft({ ...draft, [key]: value });
  };

  const handleVideoChange = (index: number, value: string) => {
    const next = draft.referenceVideos.map((item, i) =>
      i === index ? { ...item, url: value } : item,
    );
    updateField('referenceVideos', next);
  };

  const handleToggleVideoHidden = (index: number) => {
    const next = draft.referenceVideos.map((item, i) =>
      i === index ? { ...item, hidden: !item.hidden } : item,
    );
    updateField('referenceVideos', next);
  };

  const handleAddVideo = () => {
    if (draft.referenceVideos.length >= 4) return;
    updateField('referenceVideos', [...draft.referenceVideos, { url: '', hidden: false }]);
  };

  const handleRemoveVideo = (index: number) => {
    if (draft.referenceVideos.length <= 1) {
      updateField('referenceVideos', [{ url: '', hidden: false }]);
      return;
    }
    updateField(
      'referenceVideos',
      draft.referenceVideos.filter((_, i) => i !== index),
    );
  };

  const handleImageChange = (index: number, value: string) => {
    const next = draft.referenceImages.map((item, i) =>
      i === index ? { ...item, url: value } : item,
    );
    updateField('referenceImages', next);
  };

  const handleToggleImageHidden = (index: number) => {
    const next = draft.referenceImages.map((item, i) =>
      i === index ? { ...item, hidden: !item.hidden } : item,
    );
    updateField('referenceImages', next);
  };

  const handleAddImage = () => {
    if (draft.referenceImages.length >= 16) return;
    updateField('referenceImages', [...draft.referenceImages, { url: '', hidden: false }]);
  };

  const handleRemoveImage = (index: number) => {
    if (draft.referenceImages.length <= 1) {
      updateField('referenceImages', [{ url: '', hidden: false }]);
      return;
    }
    updateField(
      'referenceImages',
      draft.referenceImages.filter((_, i) => i !== index),
    );
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.referenceImages.length) return;
    const next = [...draft.referenceImages];
    [next[index], next[target]] = [next[target], next[index]];
    updateField('referenceImages', next);
  };

  const handleApplyBatchImages = () => {
    const lines = batchText
      .split(/[\n,]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setBatchMode(false);
      return;
    }
    const existing = draft.referenceImages.filter((item) => item.url.trim().length > 0);
    const existingSet = new Set(existing.map((item) => item.url.trim()));
    const additions: MediaUrlEntry[] = lines
      .filter((url) => !existingSet.has(url))
      .map((url) => ({ url, hidden: false }));
    const merged = [...existing, ...additions].slice(0, 16);
    updateField(
      'referenceImages',
      merged.length > 0 ? merged : [{ url: '', hidden: false }],
    );
    setBatchText('');
    setBatchMode(false);
  };

  const handleLoadExample = () => {
    setFormError(null);
    onChangeDraft({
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
  };

  const handleReset = () => {
    setFormError(null);
    onChangeDraft(INITIAL_COMPOSER_DRAFT);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedApiUrl = apiUrl.trim();
    if (!trimmedApiUrl || !trimmedApiUrl.startsWith('https://')) {
      setFormError('请输入有效的 https:// API 接口地址。');
      return;
    }

    if (!apiKey.trim() && apiConfigured === false) {
      setFormError('请输入 API Key（Bearer 密钥），或在服务端环境变量中配置 MULEROUTER_API_KEY。');
      return;
    }

    const prompt = draft.prompt.trim();
    if (!prompt) {
      setFormError('请输入视频复刻提示词。');
      return;
    }

    for (const url of activeVideos) {
      if (!isSafeHttpUrl(url)) {
        setFormError(`参考视频地址格式无效：${url.slice(0, 60)}`);
        return;
      }
    }

    for (const url of activeImages) {
      if (!isSafeHttpUrl(url)) {
        setFormError(`参考图片地址格式无效：${url.slice(0, 60)}`);
        return;
      }
    }

    let seed: number | null = null;
    if (draft.seedInput.trim() !== '') {
      const parsed = Number(draft.seedInput.trim());
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 2_147_483_647) {
        setFormError('随机种子须为 0 至 2147483647 之间的整数，或留空自动随机。');
        return;
      }
      seed = parsed;
    }

    const payload: GenerationRequestPayload = {
      prompt,
      reference_images: activeImages,
      reference_videos: activeVideos,
      resolution: draft.resolution,
      ratio: draft.ratio,
      duration: draft.duration,
      audio: draft.audio,
      seed,
      prompt_extend: draft.promptExtend,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '提交任务失败，请稍后重试。');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col bg-[#11141B] border border-white/[0.08] rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-[#F1F5F9]">创建复刻任务</h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            纯地址输入模式 · 支持并发提交多组任务
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleLoadExample}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
            填入示例
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="清空表单"
            className="inline-flex items-center justify-center w-8 h-8 text-[#8A94A6] hover:text-[#EDF0F5] hover:bg-white/[0.05] rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable form body */}
      <div className="divide-y divide-white/[0.07]">
        {/* Section 0: API Endpoint & Key */}
        <section className="p-5 space-y-3 bg-[#0E1117]/60">
          <button
            type="button"
            onClick={() => setShowApiConfig((prev) => !prev)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <span className="text-xs font-semibold text-[#CBD5E1]">
              接口配置 (API 地址与 Key)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8A94A6]">
              <span>
                {apiKey.trim()
                  ? '已填写页面 Key'
                  : apiConfigured
                    ? '使用服务端默认 Key'
                    : '未填写 Key'}
              </span>
              {showApiConfig ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {showApiConfig && (
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="api-url-input" className="text-[11px] font-medium text-[#94A3B8]">
                    生成接口地址 (POST / 查询自动拼接 /:taskId)
                  </label>
                  {apiUrl.trim() !== DEFAULT_API_URL && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        onChangeApiUrl(DEFAULT_API_URL);
                      }}
                      className="text-[11px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                    >
                      恢复默认
                    </button>
                  )}
                </div>
                <input
                  id="api-url-input"
                  type="url"
                  value={apiUrl}
                  onChange={(e) => {
                    setFormError(null);
                    onChangeApiUrl(e.target.value);
                  }}
                  placeholder={DEFAULT_API_URL}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="api-key-input" className="text-[11px] font-medium text-[#94A3B8]">
                  Bearer API Key
                </label>
                <div className="relative">
                  <input
                    id="api-key-input"
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={apiKey}
                    onChange={(e) => {
                      setFormError(null);
                      onChangeApiKey(e.target.value);
                    }}
                    placeholder={
                      apiConfigured
                        ? '服务端已配置环境变量，留空则使用默认 Key'
                        : '请输入 sk-xxx 密钥（仅保留在当前页面内存）'
                    }
                    className="w-full h-9 pl-3 pr-9 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 text-[#64748B] hover:text-[#EDF0F5] cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  密钥仅暂存于当前浏览器内存中，不会写入本地缓存，刷新后需重新输入。
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Section 1: Reference Videos */}
        <section className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#CBD5E1]">
              参考视频地址
              <span className="ml-2 font-normal font-mono tabular-nums text-[#64748B]">
                {draft.ignoreVideosSection ? '已忽略' : `${activeVideos.length}/4`}
              </span>
            </label>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => updateField('ignoreVideosSection', !draft.ignoreVideosSection)}
                className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  draft.ignoreVideosSection
                    ? 'text-[#FCD34D] hover:text-[#FDE68A]'
                    : 'text-[#94A3B8] hover:text-[#EDF0F5]'
                }`}
              >
                {draft.ignoreVideosSection ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    已隐藏（恢复）
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    隐藏不提交
                  </>
                )}
              </button>
              {!draft.ignoreVideosSection && draft.referenceVideos.length < 4 && (
                <button
                  type="button"
                  onClick={handleAddVideo}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加视频
                </button>
              )}
            </div>
          </div>

          {draft.ignoreVideosSection ? (
            <p className="text-xs text-[#64748B]">
              已隐藏参考视频地址，提交任务时将忽略该字段（传空列表）。
            </p>
          ) : (
            <div className="space-y-2.5">
              {draft.referenceVideos.map((entry, idx) => {
                const safeUrl = sanitizeHttpUrl(entry.url);
                return (
                  <div key={idx} className={`space-y-2 ${entry.hidden ? 'opacity-50' : ''}`}>
                    <div className="flex items-center gap-2">
                      <span className="w-9 text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                        视频 {idx + 1}
                      </span>
                      <input
                        type="url"
                        value={entry.url}
                        onChange={(e) => handleVideoChange(idx, e.target.value)}
                        placeholder="https://example.com/reference.mp4"
                        className={`flex-1 min-w-0 h-9 px-3 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors ${
                          entry.hidden ? 'line-through text-[#64748B]' : ''
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleToggleVideoHidden(idx)}
                        title={entry.hidden ? '恢复提交该视频' : '隐藏该视频（提交时忽略）'}
                        className={`inline-flex items-center justify-center w-8 h-9 transition-colors shrink-0 cursor-pointer ${
                          entry.hidden
                            ? 'text-[#FCD34D] hover:text-[#FDE68A]'
                            : 'text-[#8A94A6] hover:text-[#EDF0F5]'
                        }`}
                      >
                        {entry.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      {safeUrl && !entry.hidden && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="新标签页打开视频地址"
                          className="inline-flex items-center justify-center w-8 h-9 text-[#8A94A6] hover:text-[#EDF0F5] transition-colors shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveVideo(idx)}
                        title="清除该视频地址"
                        className="inline-flex items-center justify-center w-8 h-9 text-[#64748B] hover:text-[#F87171] transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {safeUrl && !entry.hidden && (
                      <div className="pl-11">
                        <SafeVideoThumb
                          url={safeUrl}
                          interactive
                          className="w-full max-h-40 aspect-video"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#64748B]">
                          <span className="truncate max-w-[260px] font-mono">
                            {getUrlFilename(safeUrl)}
                          </span>
                          <span>原片预览</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Reference Images (Multi-image URL list) */}
        <section className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#CBD5E1]">
              参考图片地址
              <span className="ml-2 font-normal font-mono tabular-nums text-[#64748B]">
                {draft.ignoreImagesSection ? '已忽略' : `${activeImages.length}/16`}
              </span>
            </label>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => updateField('ignoreImagesSection', !draft.ignoreImagesSection)}
                className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  draft.ignoreImagesSection
                    ? 'text-[#FCD34D] hover:text-[#FDE68A]'
                    : 'text-[#94A3B8] hover:text-[#EDF0F5]'
                }`}
              >
                {draft.ignoreImagesSection ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    已隐藏（恢复）
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    隐藏不提交
                  </>
                )}
              </button>
              {!draft.ignoreImagesSection && (
                <>
                  <button
                    type="button"
                    onClick={() => setBatchMode((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-[#EDF0F5] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    {batchMode ? '收起批量' : '批量粘贴'}
                  </button>
                  {draft.referenceImages.length < 16 && (
                    <button
                      type="button"
                      onClick={handleAddImage}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      添加图片
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {draft.ignoreImagesSection ? (
            <p className="text-xs text-[#64748B]">
              已隐藏参考图片地址，提交任务时将忽略该字段（传空列表）。
            </p>
          ) : (
            <>
              {batchMode && (
                <div className="space-y-2 p-3 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
                  <textarea
                    rows={3}
                    value={batchText}
                    onChange={(e) => setBatchText(e.target.value)}
                    placeholder={'每行粘贴一个图片 URL（支持逗号或换行分隔）\nhttps://.../img1.jpg\nhttps://.../img2.jpg'}
                    className="w-full text-xs font-mono bg-transparent text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none resize-y"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBatchMode(false);
                        setBatchText('');
                      }}
                      className="px-2.5 py-1 text-xs text-[#94A3B8] hover:text-[#EDF0F5] cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyBatchImages}
                      className="px-3 py-1 text-xs font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-md transition-colors cursor-pointer"
                    >
                      追加到列表
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {draft.referenceImages.map((entry, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-2 ${entry.hidden ? 'opacity-50' : ''}`}
                  >
                    <SafeImageThumb url={entry.url} alt={`参考图 ${idx + 1}`} className="w-9 h-9" />
                    <div className="flex-1 min-w-0 relative">
                      <input
                        type="url"
                        value={entry.url}
                        onChange={(e) => handleImageChange(idx, e.target.value)}
                        placeholder={`参考图 ${idx + 1} 地址 (https://...)`}
                        className={`w-full h-9 pl-3 pr-14 text-xs font-mono bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors ${
                          entry.hidden ? 'line-through text-[#64748B]' : ''
                        }`}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono tabular-nums text-[#64748B]">
                        {entry.hidden ? '忽略' : `图${idx + 1}`}
                      </span>
                    </div>
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleImageHidden(idx)}
                        title={entry.hidden ? '恢复提交该图片' : '隐藏该图片（提交时忽略）'}
                        className={`inline-flex items-center justify-center w-7 h-8 transition-colors cursor-pointer ${
                          entry.hidden
                            ? 'text-[#FCD34D] hover:text-[#FDE68A]'
                            : 'text-[#8A94A6] hover:text-[#EDF0F5]'
                        }`}
                      >
                        {entry.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveImage(idx, -1)}
                        title="上移"
                        className="inline-flex items-center justify-center w-6 h-8 text-[#64748B] hover:text-[#EDF0F5] disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.referenceImages.length - 1}
                        onClick={() => handleMoveImage(idx, 1)}
                        title="下移"
                        className="inline-flex items-center justify-center w-6 h-8 text-[#64748B] hover:text-[#EDF0F5] disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        title="删除该图片"
                        className="inline-flex items-center justify-center w-7 h-8 text-[#64748B] hover:text-[#F87171] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {activeImages.length > 1 && (
                <div className="pt-1 flex items-center gap-2 overflow-x-auto pb-1">
                  {activeImages.map((url, idx) => (
                    <div key={`${url}-${idx}`} className="flex flex-col items-center gap-1 shrink-0">
                      <SafeImageThumb url={url} alt={`参考图 ${idx + 1}`} className="w-14 h-14" />
                      <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                        图 {idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* Section 3: Prompt */}
        <section className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="prompt-input" className="text-xs font-semibold text-[#CBD5E1]">
              复刻提示词 (Prompt)
            </label>
            <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
              {draft.prompt.length} / 4000
            </span>
          </div>
          <textarea
            id="prompt-input"
            rows={4}
            maxLength={4000}
            value={draft.prompt}
            onChange={(e) => updateField('prompt', e.target.value)}
            placeholder="描述主体替换要求、运镜延续方式、光影细节与画面风格..."
            className="w-full p-3 text-sm leading-relaxed bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors resize-y"
          />
        </section>

        {/* Section 4: Generation Parameters */}
        <section className="p-5 space-y-4">
          {/* Resolution */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#CBD5E1]">分辨率</span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0D11] border border-white/[0.08] rounded-lg">
              {RESOLUTIONS.map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => updateField('resolution', res)}
                  className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    draft.resolution === res
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:text-[#EDF0F5]'
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#CBD5E1]">画面比例</span>
            <div className="grid grid-cols-3 gap-1.5">
              {RATIOS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => updateField('ratio', item.value)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    draft.ratio === item.value
                      ? 'bg-[#2563EB]/15 border-[#3B82F6] text-[#93C5FD]'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#94A3B8] hover:text-[#EDF0F5] hover:border-white/[0.16]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="duration-range" className="text-xs font-semibold text-[#CBD5E1]">
                目标时长
              </label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  {DURATION_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => updateField('duration', sec)}
                      className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                        draft.duration === sec
                          ? 'border-[#3B82F6] text-[#93C5FD] bg-[#2563EB]/15'
                          : 'border-white/[0.08] text-[#8A94A6] hover:text-[#EDF0F5]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono font-semibold tabular-nums text-[#EDF0F5] w-8 text-right">
                  {draft.duration}s
                </span>
              </div>
            </div>
            <input
              id="duration-range"
              type="range"
              min={3}
              max={15}
              step={1}
              value={draft.duration}
              onChange={(e) => updateField('duration', Number(e.target.value))}
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
          </div>

          {/* Toggles + Seed */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              role="switch"
              aria-checked={draft.audio}
              onClick={() => updateField('audio', !draft.audio)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                draft.audio
                  ? 'bg-[#2563EB]/10 border-[#3B82F6]/60 text-[#EDF0F5]'
                  : 'bg-[#0B0D11] border-white/[0.08] text-[#94A3B8]'
              }`}
            >
              <span className="text-xs font-medium">同步音频</span>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {draft.audio ? '开启' : '关闭'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={draft.promptExtend}
              onClick={() => updateField('promptExtend', !draft.promptExtend)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                draft.promptExtend
                  ? 'bg-[#2563EB]/10 border-[#3B82F6]/60 text-[#EDF0F5]'
                  : 'bg-[#0B0D11] border-white/[0.08] text-[#94A3B8]'
              }`}
            >
              <span className="text-xs font-medium">提示词扩写</span>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {draft.promptExtend ? '开启' : '关闭'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="seed-input" className="text-xs font-semibold text-[#CBD5E1] shrink-0">
              Seed 种子
            </label>
            <input
              id="seed-input"
              type="text"
              inputMode="numeric"
              value={draft.seedInput}
              onChange={(e) => updateField('seedInput', e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="留空为 null（随机生成）"
              className="flex-1 min-w-0 h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/[0.1] rounded-lg text-[#EDF0F5] placeholder:text-[#475569] focus:outline-none focus:border-[#3B82F6] transition-colors"
            />
          </div>
        </section>
      </div>

      {/* Footer & Submit */}
      <div className="p-5 pt-4 border-t border-white/[0.07] space-y-3 bg-[#0E1117]">
        {apiConfigured === false && !apiKey.trim() && (
          <div className="px-3.5 py-2.5 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-xs text-[#FCD34D] leading-relaxed">
            请在上方「接口配置」中输入 Bearer API Key，或在 Secrets 中配置 <span className="font-mono">MULEROUTER_API_KEY</span>。
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#FCA5A5]"
          >
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              正在提交至 W3.0 Video Prime...
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              提交视频复刻任务
            </>
          )}
        </button>
      </div>
    </form>
  );
}
