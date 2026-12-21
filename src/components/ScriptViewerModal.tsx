import { Fragment, type ReactNode, useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import {
  type Lang,
  type PlanVideo,
  UI_COPY,
} from '../data/dashboardData';
import { CopyPromptButton } from './CopyPromptButton';

export interface ScriptDocumentPayload {
  id: string;
  number: string;
  title: string;
  docxFilename: string;
  docxUrl: string;
  updatedAt: string;
  wordCount: number;
  markdown: string;
}

interface ScriptViewerModalProps {
  video: PlanVideo;
  lang: Lang;
  onClose: () => void;
}

const scriptCache = new Map<string, ScriptDocumentPayload>();

const VIEWER_COPY = {
  eyebrow: {
    es: 'Documento de guion · Lectura estilo Word',
    en: 'Script Document · Word-Style Reader',
  },
  downloadWord: {
    es: 'Descargar Word (.docx)',
    en: 'Download Word (.docx)',
  },
  printPdf: {
    es: 'Imprimir / PDF',
    en: 'Print / PDF',
  },
  copyFullScript: {
    es: 'Copiar texto completo',
    en: 'Copy full script',
  },
  close: {
    es: 'Cerrar',
    en: 'Close',
  },
  loading: {
    es: 'Abriendo el guion completo…',
    en: 'Opening the full script…',
  },
  error: {
    es: 'Este guion está en borrador y no se pudo cargar en este momento.',
    en: 'This script draft could not be loaded right now.',
  },
  masthead: {
    es: 'Caty Erhard · Asesora inmobiliaria certificada · San Pedro Garza García',
    en: 'Caty Erhard · Certified Real Estate Advisor · San Pedro Garza García',
  },
  wordsLabel: {
    es: 'palabras aprox.',
    en: 'approx. words',
  },
  updatedLabel: {
    es: 'Actualizado',
    en: 'Updated',
  },
  spanishDocNotice: {
    es: 'El guion está redactado en español (es-MX), listo para grabar en tu voz.',
    en: 'The script itself is written in Mexican Spanish (es-MX), ready for Caty to film in her own voice.',
  },
} as const;

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|\[(?:VERIFICAR|CONFIRMAR)[^\]]*\])/gi;
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-bold text-[#1F2A44]">
          {renderInline(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      const isVerify = /verificar|confirmar/i.test(inner);
      nodes.push(
        <span
          key={key++}
          className={
            isVerify
              ? 'mx-0.5 inline-block rounded-md border border-[#A88B5C]/75 bg-[#F0E8DA] px-2 py-0.5 text-sm font-bold text-[#1F2A44]'
              : 'rounded bg-[#F7F3EC] px-1.5 py-0.5 text-[0.92em] font-semibold text-[#1F2A44]'
          }
        >
          {inner}
        </span>,
      );
    } else if (token.startsWith('[') && token.endsWith(']')) {
      nodes.push(
        <span
          key={key++}
          className="mx-0.5 inline-block rounded-md border border-[#A88B5C]/75 bg-[#F0E8DA] px-2 py-0.5 text-sm font-bold text-[#1F2A44]"
        >
          {token}
        </span>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic text-[#5C5752]">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderMarkdownBlocks(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
      blocks.push(
        <hr
          key={key++}
          className="my-6 border-0 border-t border-[#E6D9C6]"
        />,
      );
      i++;
      continue;
    }

    // Fenced code block (often YouTube description templates)
    if (trimmed.startsWith('```')) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={key++}
          className="my-4 overflow-x-auto whitespace-pre-wrap rounded-xl border border-[#1F2A44]/15 bg-[#F7F3EC] p-4 font-sans text-[15px] leading-relaxed text-[#2E2A27]"
        >
          {codeLines.join('\n')}
        </pre>,
      );
      continue;
    }

    // Table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:\-|]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(
          lines[i]
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim()),
        );
        i++;
      }
      blocks.push(
        <div
          key={key++}
          className="my-5 overflow-x-auto rounded-xl border border-[#1F2A44]/15"
        >
          <table className="w-full min-w-[520px] border-collapse text-left text-[15px]">
            <thead>
              <tr className="bg-[#1F2A44] text-[#F7F3EC]">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="border-b border-[#A88B5C] px-4 py-3 font-bold"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={rIdx % 2 === 0 ? 'bg-white' : 'bg-[#F7F3EC]'}
                >
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="border-t border-[#E6D9C6] px-4 py-3 align-top leading-relaxed text-[#2E2A27]"
                    >
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2
          key={key++}
          className="mb-4 text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl"
        >
          {renderInline(trimmed.slice(2).trim())}
        </h2>,
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={key++}
          className="mt-8 mb-3 border-b-2 border-[#A88B5C]/55 pb-2 text-xl font-bold text-[#1F2A44] sm:text-2xl"
        >
          {renderInline(trimmed.slice(3).trim())}
        </h3>,
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={key++}
          className="mt-6 mb-2 text-lg font-bold text-[#1F2A44] sm:text-xl"
        >
          {renderInline(trimmed.slice(4).trim())}
        </h4>,
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      blocks.push(
        <h5
          key={key++}
          className="mt-5 mb-1.5 text-base font-bold text-[#1F2A44] sm:text-lg"
        >
          {renderInline(trimmed.slice(5).trim())}
        </h5>,
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        qLines.push(lines[i].trim().slice(2).trim());
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-4 rounded-r-xl border-l-4 border-[#A88B5C] bg-[#F7F3EC] px-5 py-3.5 text-[16px] leading-relaxed text-[#2E2A27]"
        >
          {renderInline(qLines.join(' '))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, '').trim());
        i++;
      }
      blocks.push(
        <ul
          key={key++}
          className="my-3 list-disc space-y-2 pl-6 text-[16px] leading-[1.7] text-[#2E2A27]"
        >
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i++;
      }
      blocks.push(
        <ol
          key={key++}
          className="my-3 list-decimal space-y-2 pl-6 text-[16px] leading-[1.7] text-[#2E2A27]"
        >
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p
        key={key++}
        className="my-3 text-[16px] leading-[1.75] text-[#2E2A27] sm:text-[17px]"
      >
        {renderInline(trimmed)}
      </p>,
    );
    i++;
  }

  return blocks;
}

export function ScriptViewerModal({
  video,
  lang,
  onClose,
}: ScriptViewerModalProps) {
  const [doc, setDoc] = useState<ScriptDocumentPayload | null>(
    () => scriptCache.get(video.id) ?? null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cached = scriptCache.get(video.id);
    if (cached) {
      setDoc(cached);
      setError(null);
      return;
    }

    let active = true;
    setDoc(null);
    setError(null);

    fetch(`./data/scripts/${video.id}.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ScriptDocumentPayload>;
      })
      .then((payload) => {
        if (!active) return;
        scriptCache.set(video.id, payload);
        setDoc(payload);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Load error');
      });

    return () => {
      active = false;
    };
  }, [video.id]);

  // Escape key + body scroll lock
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const stageLabel = UI_COPY.factory.stageLabels[video.stage][lang];

  return (
    <div
      data-testid="script-viewer-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-viewer-title"
      className="script-print-root fixed inset-0 z-50 flex items-center justify-center bg-[#161F33]/75 p-2 backdrop-blur-xs sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="script-print-shell flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#1F2A44]/20 bg-[#F0E8DA] shadow-2xl">
        {/* Sticky Word-style top bar */}
        <div className="no-print border-b-2 border-[#A88B5C] bg-[#1F2A44] px-4 py-4 text-[#F7F3EC] sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F3EC] px-2.5 py-0.5 text-xs font-bold text-[#1F2A44]">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>#{video.number}</span>
                </span>
                <span className="rounded-full border border-[#A88B5C]/70 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-[#E6D9C6]">
                  {stageLabel}
                </span>
                <span className="hidden text-xs text-[#E6D9C6] sm:inline">
                  {VIEWER_COPY.eyebrow[lang]}
                </span>
              </div>
              <h2
                id="script-viewer-title"
                className="text-lg font-bold leading-snug text-[#F7F3EC] sm:text-xl"
              >
                {video.title[lang]}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              data-testid="script-viewer-close"
              aria-label={VIEWER_COPY.close[lang]}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-[#F7F3EC] hover:bg-white/20"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Action buttons: Download Word + Print/PDF */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            {doc && (
              <a
                href={doc.docxUrl}
                download={doc.docxFilename}
                data-testid="script-download-docx"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F7F3EC] px-4 py-2 text-sm font-bold text-[#1F2A44] hover:bg-[#E6D9C6]"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{VIEWER_COPY.downloadWord[lang]}</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              data-testid="script-print-pdf"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-[#F7F3EC] hover:bg-white/20"
            >
              <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{VIEWER_COPY.printPdf[lang]}</span>
            </button>

            {doc && (
              <CopyPromptButton
                text={doc.markdown}
                lang={lang}
                label={VIEWER_COPY.copyFullScript[lang]}
                variant="dark"
                compact
              />
            )}
          </div>
        </div>

        {/* Scrollable paper canvas */}
        <div className="script-print-scroll flex-1 overflow-y-auto px-3 py-5 sm:px-8 sm:py-8">
          <article
            data-testid="script-document-paper"
            className="script-print-paper mx-auto max-w-[780px] rounded-2xl border border-[#1F2A44]/12 bg-white px-5 py-7 shadow-md sm:px-11 sm:py-10"
          >
            {/* Editorial document masthead */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#A88B5C] pb-3 text-xs font-semibold tracking-wide text-[#5C5752] uppercase">
              <span>{VIEWER_COPY.masthead[lang]}</span>
              {doc && (
                <span>
                  {doc.wordCount.toLocaleString()} {VIEWER_COPY.wordsLabel[lang]} ·{' '}
                  {VIEWER_COPY.updatedLabel[lang]}: {doc.updatedAt}
                </span>
              )}
            </div>

            {lang === 'en' && (
              <p className="no-print mb-5 rounded-xl border border-[#A88B5C]/60 bg-[#F7F3EC] px-4 py-3 text-sm font-medium text-[#1F2A44]">
                {VIEWER_COPY.spanishDocNotice.en}
              </p>
            )}

            {!doc && !error && (
              <div className="py-16 text-center text-base font-medium text-[#5C5752]">
                {VIEWER_COPY.loading[lang]}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#1F2A44]/20 bg-[#F7F3EC] p-6 text-base text-[#1F2A44]"
              >
                {VIEWER_COPY.error[lang]}
              </div>
            )}

            {doc && (
              <Fragment>{renderMarkdownBlocks(doc.markdown)}</Fragment>
            )}
          </article>
        </div>

        {/* Bottom quick-action bar keeping review prompt handy */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2A44]/15 bg-white px-4 py-3.5 sm:px-6">
          <CopyPromptButton
            text={video.reviewPrompt[lang]}
            lang={lang}
            label={UI_COPY.factory.reviewVideoBtn[lang]}
          />
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-5 py-2 text-sm font-bold text-[#1F2A44] hover:bg-[#E6D9C6]"
          >
            {VIEWER_COPY.close[lang]}
          </button>
        </div>
      </div>
    </div>
  );
}
