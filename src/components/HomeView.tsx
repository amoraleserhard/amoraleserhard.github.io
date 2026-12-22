import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clapperboard,
  Globe,
  ListChecks,
  MapPin,
  Mic,
  Search,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  type AreaIconKey,
  DASHBOARD_AREAS,
  type Lang,
  MAP_3D_URL,
  UI_COPY,
  type ViewId,
} from '../data/dashboardData';
import { CopyPromptButton } from './CopyPromptButton';

interface HomeViewProps {
  lang: Lang;
  onNavigate: (view: ViewId) => void;
}

function AreaIcon({ icon }: { icon: AreaIconKey }) {
  const props = { className: 'h-6 w-6 text-[#1F2A44]', 'aria-hidden': true as const };
  switch (icon) {
    case 'globe':
      return <Globe {...props} />;
    case 'map':
      return <MapPin {...props} />;
    case 'clapperboard':
      return <Clapperboard {...props} />;
    case 'share':
      return <Share2 {...props} />;
    case 'search':
      return <Search {...props} />;
    case 'mic':
      return <Mic {...props} />;
  }
}

export function HomeView({ lang, onNavigate }: HomeViewProps) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Hero */}
      <section
        aria-labelledby="hero-title"
        className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg"
      >
        <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:p-12">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#F7F3EC] uppercase">
                {UI_COPY.brandName}
              </span>
              <span className="text-sm font-medium text-[#E6D9C6]">
                {UI_COPY.brandRole[lang]}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-lg font-medium text-[#E6D9C6] sm:text-xl">
                {UI_COPY.heroGreeting[lang]}
              </p>
              <h1
                id="hero-title"
                className="text-3xl font-bold tracking-tight text-[#F7F3EC] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.15]"
              >
                {UI_COPY.heroHeading[lang]}
              </h1>
            </div>

            <p className="max-w-2xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
              {UI_COPY.heroSubtitle[lang]}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <a
                href={MAP_3D_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="hero-map-cta"
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full bg-[#F7F3EC] px-6 py-3.5 text-base font-bold text-[#1F2A44] shadow-md hover:bg-[#E6D9C6]"
              >
                <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{UI_COPY.heroMapCta[lang]}</span>
                <ArrowUpRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={() => onNavigate('factory')}
                data-testid="hero-factory-cta"
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-base font-semibold text-[#F7F3EC] hover:bg-white/18"
              >
                <Clapperboard className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{UI_COPY.heroFactoryCta[lang]}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('agenda')}
                data-testid="hero-agenda-cta"
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-base font-semibold text-[#F7F3EC] hover:bg-white/18"
              >
                <Calendar className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{UI_COPY.heroAgendaCta[lang]}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('todos')}
                data-testid="hero-todos-cta"
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-base font-semibold text-[#F7F3EC] hover:bg-white/18"
              >
                <ListChecks className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{UI_COPY.heroTodosCta[lang]}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('crm')}
                data-testid="hero-crm-cta"
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full border border-[#A88B5C]/75 bg-white/12 px-6 py-3.5 text-base font-semibold text-[#F7F3EC] hover:bg-white/20"
              >
                <Users className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{UI_COPY.heroCrmCta[lang]}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mx-auto flex flex-col items-center lg:mx-0">
            <div className="relative h-36 w-36 overflow-hidden rounded-full border-2 border-[#A88B5C] bg-[#F7F3EC] shadow-lg sm:h-44 sm:w-44">
              <img
                src="./assets/brand/caty-portrait.webp"
                alt="Caty Erhard"
                className="h-full w-full object-cover object-top"
              />
            </div>
          </div>
        </div>
        <div className="h-1.5 w-full bg-[#A88B5C]" aria-hidden="true" />
      </section>

      {/* Calm working-style callout */}
      <section
        aria-label={UI_COPY.howToAskBannerTitle[lang]}
        className="mt-8 rounded-2xl border border-[#A88B5C]/45 bg-[#F0E8DA] p-5 sm:p-6"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1F2A44] text-[#F7F3EC]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#1F2A44] sm:text-xl">
              {UI_COPY.howToAskBannerTitle[lang]}
            </h2>
            <p className="text-base leading-relaxed text-[#2E2A27]">
              {UI_COPY.howToAskBannerBody[lang]}
            </p>
          </div>
        </div>
      </section>

      {/* 6 Assistant Area Cards */}
      <section aria-labelledby="areas-heading" className="mt-10 sm:mt-12">
        <div className="mb-7 space-y-2">
          <h2
            id="areas-heading"
            className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl"
          >
            {UI_COPY.areasHeading[lang]}
          </h2>
          <p className="max-w-3xl text-base text-[#5C5752] sm:text-lg">
            {UI_COPY.areasIntro[lang]}
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {DASHBOARD_AREAS.map((area) => (
            <article
              key={area.id}
              data-testid={`area-card-${area.id}`}
              className="ce-card ce-card-interactive flex flex-col justify-between rounded-2xl p-6 sm:p-7"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#A88B5C]/45 bg-[#F7F3EC]">
                      <AreaIcon icon={area.icon} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold text-[#1F2A44] sm:text-2xl">
                        {area.title[lang]}
                      </h3>
                      <p className="text-sm font-medium text-[#5C5752]">
                        {area.tagline[lang]}
                      </p>
                    </div>
                  </div>

                  {area.highlightCount && (
                    <span className="shrink-0 rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-semibold text-[#F7F3EC]">
                      {area.highlightCount[lang]}
                    </span>
                  )}
                </div>

                <div className="ce-hairline my-4" aria-hidden="true" />

                <p className="text-base leading-relaxed text-[#2E2A27]">
                  {area.description[lang]}
                </p>

                <div className="mt-5 space-y-2.5">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {UI_COPY.promptsHeading[lang]}
                  </p>
                  <ul className="space-y-2.5">
                    {area.prompts.map((prompt, index) => (
                      <li
                        key={index}
                        className="flex flex-col gap-2.5 rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <p className="text-[15px] leading-snug text-[#2E2A27]">
                          “{prompt[lang]}”
                        </p>
                        <CopyPromptButton
                          text={prompt[lang]}
                          lang={lang}
                          compact
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {area.action && (
                <div className="mt-6 border-t border-[#1F2A44]/10 pt-5">
                  {area.action.href ? (
                    <a
                      href={area.action.href}
                      target={area.action.external ? '_blank' : undefined}
                      rel={area.action.external ? 'noopener noreferrer' : undefined}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#1F2A44] px-5 py-2.5 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                    >
                      <span>{area.action.label[lang]}</span>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  ) : area.action.view ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(area.action!.view!)}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#1F2A44] px-5 py-2.5 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                    >
                      <span>{area.action.label[lang]}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
