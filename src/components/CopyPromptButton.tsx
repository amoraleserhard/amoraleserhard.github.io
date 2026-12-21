import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { type Lang, UI_COPY } from '../data/dashboardData';

interface CopyPromptButtonProps {
  text: string;
  lang: Lang;
  label?: string;
  compact?: boolean;
  variant?: 'light' | 'dark';
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below.
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CopyPromptButton({
  text,
  lang,
  label,
  compact = false,
  variant = 'light',
}: CopyPromptButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2200);
    }
  };

  const buttonText = copied
    ? UI_COPY.copiedLabel[lang]
    : label ?? UI_COPY.copyLabel[lang];

  const baseClasses = compact
    ? 'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold min-h-[40px]'
    : 'inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold min-h-[44px]';

  const variantClasses =
    variant === 'dark'
      ? copied
        ? 'bg-[#E6D9C6] text-[#1F2A44] border border-[#E6D9C6]'
        : 'bg-white/12 text-[#F7F3EC] border border-white/25 hover:bg-white/20'
      : copied
        ? 'bg-[#1F2A44] text-[#F7F3EC] border border-[#1F2A44]'
        : 'bg-[#F7F3EC] text-[#1F2A44] border border-[#1F2A44]/20 hover:bg-[#E6D9C6] hover:border-[#1F2A44]/35';

  const accessibleLabel = copied
    ? UI_COPY.copiedLabel[lang]
    : label
      ? `${label}: ${text}`
      : `${UI_COPY.copyAriaPrefix[lang]} ${text}`;

  return (
    <span className="inline-flex shrink-0 items-center">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={accessibleLabel}
        className={`${baseClasses} ${variantClasses}`}
      >
        {copied ? (
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{buttonText}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? UI_COPY.copiedLabel[lang] : ''}
      </span>
    </span>
  );
}
