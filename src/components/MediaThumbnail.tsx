import { Film, Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { sanitizeHttpUrl } from '../lib/urlUtils';

interface ImageThumbProps {
  url: string;
  alt: string;
  className?: string;
}

export function SafeImageThumb({ url, alt, className = 'w-10 h-10' }: ImageThumbProps) {
  const safeUrl = sanitizeHttpUrl(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeUrl]);

  if (!safeUrl || failed) {
    return (
      <div
        className={`${className} flex items-center justify-center rounded-md bg-[#181C25] border border-white/[0.08] text-[#64748B] shrink-0`}
        title={safeUrl ? '图片预览加载失败，提交时仍将传递原地址' : '等待输入有效图片地址'}
      >
        <ImageIcon className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={safeUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-md object-cover bg-[#181C25] border border-white/[0.08] shrink-0`}
    />
  );
}

interface VideoThumbProps {
  url: string;
  className?: string;
  interactive?: boolean;
}

export function SafeVideoThumb({
  url,
  className = 'w-full aspect-video',
  interactive = false,
}: VideoThumbProps) {
  const safeUrl = sanitizeHttpUrl(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeUrl]);

  if (!safeUrl || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center gap-1.5 rounded-lg bg-[#141821] border border-white/[0.08] text-[#64748B] px-3 text-center`}
      >
        <Film className="w-5 h-5" />
        <span className="text-xs text-[#94A3B8]">
          {safeUrl ? '浏览器暂无法直接解码预览，仍可提交地址' : '输入视频 URL 后可在此预览'}
        </span>
      </div>
    );
  }

  return (
    <video
      src={safeUrl}
      controls={interactive}
      muted={!interactive}
      playsInline
      preload="metadata"
      onError={() => setFailed(true)}
      className={`${className} rounded-lg bg-black object-contain border border-white/[0.08]`}
    />
  );
}
