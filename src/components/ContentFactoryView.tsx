import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Circle,
  Clapperboard,
  ClipboardCheck,
  FileText,
  Layers,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  BRAND_VOICE_RULES,
  IDEA_PIPELINE,
  type Lang,
  PACKAGING_CHECKLIST,
  PLATFORM_CHECKLISTS,
  REFERENCE_CREATORS,
  SCRIPT_STEPS,
  UI_COPY,
  type VideoStageId,
  YOUTUBE_PLAN,
} from '../data/dashboardData';
import { CopyPromptButton } from './CopyPromptButton';

interface ContentFactoryViewProps {
  lang: Lang;
  onBack: () => void;
  onOpenFloor3D: () => void;
  onOpenScript: (videoId: string) => void;
}

const CHECKLIST_STORAGE_KEY = 'caty-erhard-packaging-checklist-v1';

type BoardFilter = 'all' | VideoStageId;

function readSavedChecklist(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, boolean>;
    }
    return {};
  } catch {
    return {};
  }
}

function stageBadgeStyles(stage: VideoStageId): string {
  switch (stage) {
    case 'review_ready':
      return 'bg-[#1F2A44] text-[#F7F3EC] border-[#1F2A44]';
    case 'script_draft':
      return 'bg-[#F0E8DA] text-[#1F2A44] border-[#A88B5C]/65';
    case 'outline_ready':
      return 'bg-[#F7F3EC] text-[#2E2A27] border-[#1F2A44]/25';
  }
}

export function ContentFactoryView({
  lang,
  onBack,
  onOpenFloor3D,
  onOpenScript,
}: ContentFactoryViewProps) {
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(readSavedChecklist);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedMap));
    } catch {
      // Ignore storage errors in private browsing modes.
    }
  }, [checkedMap]);

  const f = UI_COPY.factory;
  const filteredVideos =
    filter === 'all'
      ? YOUTUBE_PLAN
      : YOUTUBE_PLAN.filter((video) => video.stage === filter);

  const completedCount = PACKAGING_CHECKLIST.filter((item) => checkedMap[item.id]).length;

  const toggleItem = (id: string) => {
    setCheckedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetChecklist = () => {
    setCheckedMap({});
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{f.backToHome[lang]}</span>
      </button>

      {/* Factory Hero */}
      <section
        aria-labelledby="factory-title"
        className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg"
      >
        <div className="space-y-6 p-6 sm:p-10">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#F7F3EC] uppercase">
              <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{f.eyebrow[lang]}</span>
            </span>
            <h1
              id="factory-title"
              className="text-3xl font-bold tracking-tight text-[#F7F3EC] sm:text-4xl"
            >
              {f.title[lang]}
            </h1>
            <p className="max-w-3xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
              {f.subtitle[lang]}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onOpenFloor3D}
                data-testid="open-floor-3d-btn"
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-[#F7F3EC] px-6 py-3 text-base font-bold text-[#1F2A44] shadow-md hover:bg-[#E6D9C6]"
              >
                <Box className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{f.openFloor3DCta[lang]}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-[#E6D9C6]">
              {f.openFloor3DSub[lang]}
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/8 p-4 sm:p-5">
            <p className="mb-2 text-xs font-bold tracking-wider text-[#E6D9C6] uppercase">
              {f.quickPromptLabel[lang]}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-base leading-snug text-[#F7F3EC]">
                “{f.quickPromptText[lang]}”
              </p>
              <CopyPromptButton
                text={f.quickPromptText[lang]}
                lang={lang}
                variant="dark"
              />
            </div>
          </div>

          {/* Section jump buttons */}
          <div className="flex flex-wrap gap-2 pt-1">
            {[
              { id: 'tablero-videos', label: f.jumpBoard[lang] },
              { id: 'flujo-ideas', label: f.jumpPipeline[lang] },
              { id: 'pasos-guion', label: f.jumpScript[lang] },
              { id: 'checklist-empaque', label: f.jumpPackaging[lang] },
              { id: 'checklist-plataformas', label: f.jumpPlatforms[lang] },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="min-h-[40px] rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-semibold text-[#F7F3EC] hover:bg-[#F7F3EC] hover:text-[#1F2A44]"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="h-1.5 w-full bg-[#A88B5C]" aria-hidden="true" />
      </section>

      {/* 1. Publishing Status Board (10-Video Plan) */}
      <section
        id="tablero-videos"
        aria-labelledby="board-heading"
        className="mt-12 scroll-mt-36 sm:scroll-mt-24"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <h2
              id="board-heading"
              className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl"
            >
              {f.boardTitle[lang]}
            </h2>
            <p className="max-w-3xl text-base text-[#5C5752]">
              {f.boardSubtitle[lang]}
            </p>
          </div>

          <div
            role="group"
            aria-label={lang === 'es' ? 'Filtrar videos por estado' : 'Filter videos by status'}
            className="flex flex-wrap gap-2"
          >
            {(
              [
                { id: 'all', label: f.filterAll[lang] },
                { id: 'review_ready', label: f.filterReview[lang] },
                { id: 'script_draft', label: f.filterDraft[lang] },
                { id: 'outline_ready', label: f.filterOutline[lang] },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                aria-pressed={filter === tab.id}
                className={`min-h-[40px] rounded-full border px-4 py-1.5 text-sm font-semibold ${
                  filter === tab.id
                    ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                    : 'border-[#1F2A44]/20 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-4">
          {filteredVideos.map((video) => (
            <article
              key={video.id}
              data-testid={`plan-video-${video.number}`}
              onClick={() => onOpenScript(video.id)}
              className="ce-card ce-card-interactive cursor-pointer rounded-2xl p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#1F2A44] text-base font-bold text-[#F7F3EC]">
                    {video.number}
                  </span>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-bold ${stageBadgeStyles(
                          video.stage,
                        )}`}
                      >
                        {f.stageLabels[video.stage][lang]}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-[#A88B5C]/65 bg-[#F7F3EC] px-3 py-0.5 text-xs font-semibold text-[#2E2A27]">
                        {f.verifyBadge[lang]}
                      </span>
                      <span className="text-xs font-medium text-[#5C5752]">
                        {video.format[lang]}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-[#1F2A44] sm:text-xl">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenScript(video.id);
                        }}
                        className="text-left hover:underline"
                      >
                        {video.title[lang]}
                      </button>
                    </h3>

                    <p className="text-sm leading-relaxed text-[#5C5752] sm:text-base">
                      {video.verifyNote[lang]}
                    </p>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center gap-2.5 lg:shrink-0 lg:justify-end"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    data-testid={`open-script-btn-${video.number}`}
                    onClick={() => onOpenScript(video.id)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1F2A44] px-4 py-2 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                  >
                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {video.stage === 'review_ready'
                        ? f.viewScriptPrimaryBtn[lang]
                        : f.viewScriptBtn[lang]}
                    </span>
                  </button>

                  <CopyPromptButton
                    text={video.reviewPrompt[lang]}
                    lang={lang}
                    label={f.reviewVideoBtn[lang]}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 2. Idea Pipeline */}
      <section
        id="flujo-ideas"
        aria-labelledby="pipeline-heading"
        className="mt-14 scroll-mt-36 sm:scroll-mt-24"
      >
        <div className="mb-6 space-y-2">
          <div className="flex items-center gap-2.5 text-[#1F2A44]">
            <Layers className="h-6 w-6" aria-hidden="true" />
            <h2
              id="pipeline-heading"
              className="text-2xl font-bold tracking-tight sm:text-3xl"
            >
              {f.pipelineTitle[lang]}
            </h2>
          </div>
          <p className="max-w-3xl text-base text-[#5C5752]">
            {f.pipelineSubtitle[lang]}
          </p>
        </div>

        <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {IDEA_PIPELINE.map((stage) => (
            <li
              key={stage.step}
              className="ce-card flex flex-col justify-between rounded-2xl p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2A44] text-sm font-bold text-[#F7F3EC]">
                    {stage.step}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#1F2A44]">
                  {stage.title[lang]}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#2E2A27]">
                  {stage.summary[lang]}
                </p>
              </div>
              <p className="mt-4 border-t border-[#A88B5C]/40 pt-3 text-xs font-semibold text-[#5C5752]">
                {stage.ownerNote[lang]}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* 3. Script Drafting Steps + Brand Rules */}
      <section
        id="pasos-guion"
        aria-labelledby="script-heading"
        className="mt-14 scroll-mt-36 sm:scroll-mt-24"
      >
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="ce-card rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-2.5 text-[#1F2A44]">
              <FileText className="h-6 w-6" aria-hidden="true" />
              <h2
                id="script-heading"
                className="text-2xl font-bold tracking-tight"
              >
                {f.scriptTitle[lang]}
              </h2>
            </div>
            <p className="mt-2 text-base text-[#5C5752]">
              {f.scriptSubtitle[lang]}
            </p>

            <ol className="mt-6 space-y-4">
              {SCRIPT_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="flex items-start gap-4 rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-4"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F2A44] text-sm font-bold text-[#F7F3EC]">
                    {item.step}
                  </span>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#1F2A44] sm:text-lg">
                      {item.title[lang]}
                    </h3>
                    <p className="text-[15px] leading-relaxed text-[#2E2A27]">
                      {item.detail[lang]}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="rounded-2xl border border-[#1F2A44]/15 bg-[#F0E8DA] p-6 sm:p-8">
            <div className="flex items-center gap-2.5 text-[#1F2A44]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              <h3 className="text-xl font-bold">{f.brandRulesTitle[lang]}</h3>
            </div>
            <div className="ce-hairline my-4" aria-hidden="true" />
            <ul className="space-y-3.5">
              {BRAND_VOICE_RULES.map((rule, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 text-[15px] leading-relaxed text-[#2E2A27]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#1F2A44]"
                    aria-hidden="true"
                  />
                  <span>{rule[lang]}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      {/* 4. Interactive Title & Thumbnail Checklist */}
      <section
        id="checklist-empaque"
        aria-labelledby="packaging-heading"
        className="mt-14 scroll-mt-36 sm:scroll-mt-24"
      >
        <div className="ce-card rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[#1F2A44]">
                <ClipboardCheck className="h-6 w-6" aria-hidden="true" />
                <h2
                  id="packaging-heading"
                  className="text-2xl font-bold tracking-tight"
                >
                  {f.packagingTitle[lang]}
                </h2>
              </div>
              <p className="text-base text-[#5C5752]">
                {f.packagingSubtitle[lang]}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="rounded-full bg-[#1F2A44] px-4 py-1.5 text-sm font-bold text-[#F7F3EC]">
                {completedCount}/{PACKAGING_CHECKLIST.length} {f.packagingProgress[lang]}
              </span>
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={resetChecklist}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-3.5 py-1.5 text-sm font-semibold text-[#1F2A44] hover:bg-[#E6D9C6]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{f.packagingReset[lang]}</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {PACKAGING_CHECKLIST.map((item) => {
              const checked = Boolean(checkedMap[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleItem(item.id)}
                  className={`flex items-start gap-3.5 rounded-xl border p-4 text-left ${
                    checked
                      ? 'border-[#1F2A44] bg-[#F0E8DA]'
                      : 'border-[#1F2A44]/15 bg-[#F7F3EC] hover:border-[#1F2A44]/35'
                  }`}
                >
                  {checked ? (
                    <CheckCircle2
                      className="mt-0.5 h-6 w-6 shrink-0 text-[#1F2A44]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="mt-0.5 h-6 w-6 shrink-0 text-[#5C5752]"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <span className="block text-base font-bold text-[#1F2A44]">
                      {item.label[lang]}
                    </span>
                    <span className="block text-sm leading-relaxed text-[#5C5752]">
                      {item.helper[lang]}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Platform Checklist + Reference Creators */}
      <section
        id="checklist-plataformas"
        aria-labelledby="platforms-heading"
        className="mt-14 scroll-mt-36 space-y-10 sm:scroll-mt-24"
      >
        <div>
          <div className="mb-6 space-y-2">
            <h2
              id="platforms-heading"
              className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl"
            >
              {f.platformsTitle[lang]}
            </h2>
            <p className="max-w-3xl text-base text-[#5C5752]">
              {f.platformsSubtitle[lang]}
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {PLATFORM_CHECKLISTS.map((platform) => (
              <article
                key={platform.id}
                className="ce-card rounded-2xl p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-[#1F2A44]">
                    {platform.name[lang]}
                  </h3>
                  <span className="shrink-0 rounded-full border border-[#A88B5C]/55 bg-[#F7F3EC] px-3 py-0.5 text-xs font-semibold text-[#2E2A27]">
                    {platform.aspect[lang]}
                  </span>
                </div>
                <div className="ce-hairline my-4" aria-hidden="true" />
                <ul className="space-y-3">
                  {platform.checks.map((check, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[15px] leading-relaxed text-[#2E2A27]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#1F2A44]"
                        aria-hidden="true"
                      />
                      <span>{check[lang]}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>

        {/* Reference Creators */}
        <div className="ce-card rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-[#1F2A44]">
            <Users className="h-6 w-6" aria-hidden="true" />
            <h2 className="text-2xl font-bold tracking-tight">
              {f.creatorsTitle[lang]}
            </h2>
          </div>
          <p className="mt-2 max-w-3xl text-base text-[#5C5752]">
            {f.creatorsSubtitle[lang]}
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {REFERENCE_CREATORS.map((creator) => (
              <div
                key={creator.name.es}
                className="rounded-xl border border-[#1F2A44]/12 bg-[#F7F3EC] p-5"
              >
                <h3 className="text-lg font-bold text-[#1F2A44]">
                  {creator.name[lang]}
                </h3>
                <p className="mt-1 text-sm font-semibold text-[#5C5752]">
                  {creator.focus[lang]}
                </p>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[#2E2A27]">
                  {creator.whatWeStudy[lang]}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
