import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Globe,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import type { Lang, LocalizedText } from '../data/dashboardData';
import type {
  AdsAudienceSummary,
  AdsCreativeSummary,
  AdsFunnelStage,
  AdsItemStatus,
  AdsLang,
  AdsStatusCounts,
  AdsSummaryData,
} from '../types/ads';
import { CopyPromptButton } from './CopyPromptButton';

interface AdsViewProps {
  lang: Lang;
  onBack: () => void;
}

const ADS_COPY = {
  backToHome: { es: 'Volver al inicio', en: 'Back to Home' },
  eyebrow: { es: 'Meta Ads · Instagram y Facebook', en: 'Meta Ads · Instagram & Facebook' },
  title: { es: 'Anuncios', en: 'Paid Ads' },
  subtitle: {
    es: 'Resumen de solo lectura de tus borradores de anuncios y audiencias de Meta. Nada se publica ni se gasta automáticamente: cada pieza pasa primero por revisión y después por tu visto bueno uno a la vez en Telegram.',
    en: 'Read-only overview of your Meta ad drafts and audiences. Nothing publishes or spends automatically: every item is reviewed first and approved by you one at a time on Telegram.',
  },
  guardrailsTitle: {
    es: 'Reglas activas de protección y privacidad',
    en: 'Active Safety & Privacy Guardrails',
  },
  guardrailsItems: [
    {
      es: 'Cero gasto y cero publicación automática (todo se aprueba primero)',
      en: 'Zero automated spend or publishing (everything waits for approval)',
    },
    {
      es: 'Solo contactos con consentimiento explícito de marketing',
      en: 'Only contacts with explicit marketing consent are eligible',
    },
    {
      es: 'Cero datos personales en este panel público (solo conteos agregados)',
      en: 'Zero personal data on this public dashboard (aggregate counts only)',
    },
    {
      es: 'Cumplimiento de Categoría Especial de Vivienda en Meta',
      en: 'Meta Housing Special Ad Category compliant',
    },
  ],
  planHeading: { es: 'Plan activo de campaña', en: 'Active Campaign Plan' },
  objectivesLabel: { es: 'Objetivo', en: 'Objective' },
  geoLabel: { es: 'Ubicación', en: 'Geo Targeting' },
  budgetLabel: { es: 'Escalera de presupuesto', en: 'Budget Ladder' },
  statusLabels: {
    borrador: { es: 'Borrador', en: 'Draft' },
    aprobado: { es: 'Aprobado', en: 'Approved' },
    publicado: { es: 'Publicado', en: 'Published' },
    resultados: { es: 'Resultados', en: 'Results' },
  } as Record<AdsItemStatus, LocalizedText>,
  funnelLabels: {
    cold: { es: 'Frío (prospección)', en: 'Cold (prospecting)' },
    warm: { es: 'Tibio (lista propia)', en: 'Warm (client list)' },
    retargeting: { es: 'Retargeting (web y video)', en: 'Retargeting (site & video)' },
  } as Record<AdsFunnelStage, LocalizedText>,
  creativesHeading: {
    es: 'Borradores de anuncios en tu voz (ES / EN)',
    en: 'Ad Copy Drafts in Your Voice (ES / EN)',
  },
  creativesIntro: {
    es: 'Cuatro ángulos alineados a tus videos y a tu mapa 3D, sin precios ni propiedades inventadas. Revisa uno a la vez cuando quieras.',
    en: 'Four angles aligned with your videos and 3D map, with zero invented listings or prices. Review one at a time whenever you are ready.',
  },
  audiencesHeading: {
    es: 'Audiencias de Meta (solo resumen sin datos personales)',
    en: 'Meta Audiences (Non-PII Summary Only)',
  },
  audiencesIntro: {
    es: 'Los archivos de contactos con consentimiento se guardan únicamente en tu carpeta privada local, nunca en esta página pública.',
    en: 'Consented contact files live exclusively in your private local directory, never on this public page.',
  },
  allFilter: { es: 'Todos', en: 'All' },
  nextQueueTitle: {
    es: 'Siguiente pieza en cola (uno a la vez por Telegram)',
    en: 'Next Item in Queue (One at a Time on Telegram)',
  },
  askAssistantBtn: { es: 'Pedir revisión por Telegram', en: 'Ask for review on Telegram' },
  alejandroReviewed: { es: 'Revisado (Alejandro)', en: 'Reviewed (Alejandro)' },
  alejandroPending: { es: 'Pendiente de revisión técnica', en: 'Awaiting technical review' },
  catyApproved: { es: 'Aprobado por Caty', en: 'Approved by Caty' },
  catyPending: { es: 'Pendiente de tu visto bueno', en: 'Awaiting your sign-off' },
  consentedLabel: { es: 'Con consentimiento', en: 'Consented included' },
  excludedLabel: { es: 'Excluidos sin permiso', en: 'Excluded (consent gate)' },
  loading: { es: 'Cargando resumen de anuncios…', en: 'Loading paid-ads overview…' },
  loadError: {
    es: 'No se pudo cargar el resumen de anuncios en este momento.',
    en: 'Could not load the paid-ads summary right now.',
  },
  emptyFiltered: {
    es: 'No hay borradores con este filtro.',
    en: 'No drafts match this filter.',
  },
  readOnlyFooter: {
    es: 'Panel de solo lectura · Cero datos personales · Para aprobar o ajustar un borrador, dile a tu asistente por Telegram.',
    en: 'Read-only panel · Zero personal data · To approve or edit a draft, tell your assistant on Telegram.',
  },
} as const;

function normLocalized(value: unknown, fallback = ''): LocalizedText {
  if (typeof value === 'string') {
    const t = value.trim();
    return { es: t || fallback, en: t || fallback };
  }
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const es = typeof o.es === 'string' ? o.es.trim() : '';
    const en = typeof o.en === 'string' ? o.en.trim() : '';
    return { es: es || en || fallback, en: en || es || fallback };
  }
  return { es: fallback, en: fallback };
}

function normStatus(raw: unknown): AdsItemStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'aprobado' || s === 'publicado' || s === 'resultados') return s;
  return 'borrador';
}

function normFunnel(raw: unknown): AdsFunnelStage {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'warm' || s === 'retargeting') return s;
  return 'cold';
}

function normLang(raw: unknown): AdsLang {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'en' ? 'en' : 'es';
}

function normCounts(raw: unknown): AdsStatusCounts {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toInt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  return {
    borrador: toInt(o.borrador),
    aprobado: toInt(o.aprobado),
    publicado: toInt(o.publicado),
    resultados: toInt(o.resultados),
  };
}

function normalizeAdsSummary(raw: unknown): AdsSummaryData | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const guard = (o.guardrails && typeof o.guardrails === 'object' ? o.guardrails : {}) as Record<string, unknown>;
  const phase = (o.campaignPhase && typeof o.campaignPhase === 'object' ? o.campaignPhase : {}) as Record<string, unknown>;
  const totals = (o.totals && typeof o.totals === 'object' ? o.totals : {}) as Record<string, unknown>;
  const custom = (totals.customAudienceCounts && typeof totals.customAudienceCounts === 'object'
    ? totals.customAudienceCounts
    : {}) as Record<string, unknown>;

  const toInt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

  const audiences: AdsAudienceSummary[] = Array.isArray(o.audiences)
    ? o.audiences
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((a, idx) => ({
          id: typeof a.id === 'string' ? a.id : `aud-${idx}`,
          version: typeof a.version === 'string' ? a.version : 'v0',
          title: normLocalized(a.title, 'Audiencia Meta'),
          audienceType: typeof a.audienceType === 'string' ? a.audienceType : 'custom_list',
          status: normStatus(a.status),
          reviewedByAlejandro: Boolean(a.reviewedByAlejandro),
          approvedByCaty: Boolean(a.approvedByCaty),
          includedCount: toInt(a.includedCount),
          excludedConsentCount: toInt(a.excludedConsentCount),
          updatedAt: typeof a.updatedAt === 'string' ? a.updatedAt : '',
        }))
    : [];

  const creatives: AdsCreativeSummary[] = Array.isArray(o.creatives)
    ? o.creatives
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((c, idx) => ({
          id: typeof c.id === 'string' ? c.id : `ad-${idx}`,
          version: typeof c.version === 'string' ? c.version : 'v1',
          angle: typeof c.angle === 'string' ? c.angle : 'general',
          angleLabel: normLocalized(c.angleLabel, 'Anuncio'),
          language: normLang(c.language),
          title: normLocalized(c.title, 'Borrador de anuncio'),
          funnelStage: normFunnel(c.funnelStage),
          destination: typeof c.destination === 'string' ? c.destination : 'WhatsApp',
          headline: typeof c.headline === 'string' ? c.headline : '',
          hookPreview: typeof c.hookPreview === 'string' ? c.hookPreview : '',
          cta: typeof c.cta === 'string' ? c.cta : '',
          status: normStatus(c.status),
          reviewedByAlejandro: Boolean(c.reviewedByAlejandro),
          approvedByCaty: Boolean(c.approvedByCaty),
          updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : '',
        }))
    : [];

  const nextRaw = o.nextForApproval && typeof o.nextForApproval === 'object'
    ? (o.nextForApproval as Record<string, unknown>)
    : null;

  return {
    schemaVersion: typeof o.schemaVersion === 'string' ? o.schemaVersion : '1.0',
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : '',
    guardrails: {
      autoSpend: Boolean(guard.autoSpend),
      autoPublish: Boolean(guard.autoPublish),
      consentRequired: guard.consentRequired !== false,
      housingSpecialAdCategory: guard.housingSpecialAdCategory !== false,
      approvalMode: typeof guard.approvalMode === 'string' ? guard.approvalMode : 'one_at_a_time_telegram',
      piiIncluded: Boolean(guard.piiIncluded),
    },
    campaignPhase: {
      current: typeof phase.current === 'string' ? phase.current : 'phase_0_foundation',
      label: normLocalized(phase.label, 'Fase 0 · Preparación'),
      testBudgetLadder: normLocalized(phase.testBudgetLadder),
      geoTargets: normLocalized(phase.geoTargets),
      objectives: normLocalized(phase.objectives),
    },
    totals: {
      audiences: normCounts(totals.audiences),
      creatives: normCounts(totals.creatives),
      customAudienceCounts: {
        totalContactsRead: toInt(custom.totalContactsRead),
        consentedIncluded: toInt(custom.consentedIncluded),
        excludedByConsent: toInt(custom.excludedByConsent),
        duplicatesRemoved: toInt(custom.duplicatesRemoved),
      },
    },
    nextForApproval: nextRaw
      ? {
          id: typeof nextRaw.id === 'string' ? nextRaw.id : '',
          kind: typeof nextRaw.kind === 'string' ? nextRaw.kind : 'creative',
          title: normLocalized(nextRaw.title),
          status: normStatus(nextRaw.status),
        }
      : null,
    audiences,
    creatives,
  };
}

function statusPillClasses(status: AdsItemStatus): string {
  switch (status) {
    case 'aprobado':
      return 'border-emerald-700/25 bg-emerald-50 text-emerald-900';
    case 'publicado':
      return 'border-[#1F2A44]/25 bg-[#1F2A44] text-[#F7F3EC]';
    case 'resultados':
      return 'border-[#A88B5C]/60 bg-[#F0E8DA] text-[#1F2A44]';
    default:
      return 'border-[#A88B5C]/45 bg-[#F7F3EC] text-[#5C5752]';
  }
}

export function AdsView({ lang, onBack }: AdsViewProps) {
  const [data, setData] = useState<AdsSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | AdsItemStatus>('all');
  const [langFilter, setLangFilter] = useState<'all' | AdsLang>('all');

  useEffect(() => {
    let active = true;
    fetch('./data/ads-summary.json', { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        const parsed = normalizeAdsSummary(json);
        if (!parsed) {
          setError(true);
        } else {
          setData(parsed);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredCreatives = useMemo(() => {
    if (!data) return [];
    return data.creatives.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (langFilter !== 'all' && c.language !== langFilter) return false;
      return true;
    });
  }, [data, statusFilter, langFilter]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#1F2A44]/15 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{ADS_COPY.backToHome[lang]}</span>
        </button>
      </div>

      {/* Header */}
      <section className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg">
        <div className="space-y-4 p-6 sm:p-8 lg:p-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wider text-[#E6D9C6] uppercase">
            <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ADS_COPY.eyebrow[lang]}</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {ADS_COPY.title[lang]}
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
            {ADS_COPY.subtitle[lang]}
          </p>
          {data && (
            <div className="pt-1">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#F7F3EC] px-4 py-1.5 text-sm font-bold text-[#1F2A44]">
                <Clock className="h-4 w-4 text-[#A88B5C]" aria-hidden="true" />
                <span>{data.campaignPhase.label[lang]}</span>
              </span>
            </div>
          )}
        </div>
        <div className="h-1.5 w-full bg-[#A88B5C]" aria-hidden="true" />
      </section>

      {loading ? (
        <div className="mt-10 rounded-2xl border border-[#1F2A44]/12 bg-white p-10 text-center text-base font-semibold text-[#5C5752]">
          {ADS_COPY.loading[lang]}
        </div>
      ) : error || !data ? (
        <div className="mt-10 rounded-2xl border border-amber-700/25 bg-amber-50 p-8 text-center text-base font-semibold text-amber-950">
          {ADS_COPY.loadError[lang]}
        </div>
      ) : (
        <>
          {/* Safety & Privacy Guardrails */}
          <section
            aria-label={ADS_COPY.guardrailsTitle[lang]}
            className="mt-8 rounded-2xl border border-[#A88B5C]/45 bg-[#F0E8DA] p-5 sm:p-6"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1F2A44] text-[#F7F3EC]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-2.5">
                <h2 className="text-lg font-bold text-[#1F2A44] sm:text-xl">
                  {ADS_COPY.guardrailsTitle[lang]}
                </h2>
                <ul className="grid gap-2 text-sm text-[#2E2A27] sm:grid-cols-2 sm:text-base">
                  {ADS_COPY.guardrailsItems.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#1F2A44]"
                        aria-hidden="true"
                      />
                      <span>{item[lang]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Summary KPIs + Plan Overview */}
          <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(['borrador', 'aprobado', 'publicado', 'resultados'] as const).map((st) => (
              <div
                key={st}
                className="rounded-2xl border border-[#1F2A44]/12 bg-white p-5 shadow-xs"
              >
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {ADS_COPY.statusLabels[st][lang]}
                </p>
                <p className="mt-2 text-3xl font-bold text-[#1F2A44]">
                  {data.totals.creatives[st]}
                </p>
                <p className="mt-1 text-xs text-[#5C5752]">
                  {lang === 'es' ? 'borradores de anuncios' : 'ad drafts'} ·{' '}
                  {data.totals.audiences[st]} {lang === 'es' ? 'audiencias' : 'audiences'}
                </p>
              </div>
            ))}
          </section>

          {/* Campaign Plan Snapshot */}
          <section className="mt-8 rounded-2xl border border-[#1F2A44]/12 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Target className="h-5 w-5 text-[#1F2A44]" aria-hidden="true" />
              <h2 className="text-xl font-bold text-[#1F2A44]">
                {ADS_COPY.planHeading[lang]}
              </h2>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl bg-[#F7F3EC] p-4">
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {ADS_COPY.objectivesLabel[lang]}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed font-medium text-[#2E2A27]">
                  {data.campaignPhase.objectives[lang]}
                </p>
              </div>
              <div className="rounded-xl bg-[#F7F3EC] p-4">
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {ADS_COPY.geoLabel[lang]}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed font-medium text-[#2E2A27]">
                  {data.campaignPhase.geoTargets[lang]}
                </p>
              </div>
              <div className="rounded-xl bg-[#F7F3EC] p-4">
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {ADS_COPY.budgetLabel[lang]}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed font-medium text-[#2E2A27]">
                  {data.campaignPhase.testBudgetLadder[lang]}
                </p>
              </div>
            </div>

            {data.nextForApproval && (
              <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[#A88B5C]/50 bg-[#F7F3EC] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#1F2A44]" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                      {ADS_COPY.nextQueueTitle[lang]}
                    </p>
                    <p className="mt-0.5 text-base font-bold text-[#1F2A44]">
                      {data.nextForApproval.title[lang]}
                    </p>
                  </div>
                </div>
                <CopyPromptButton
                  text={
                    lang === 'es'
                      ? `Muéstrame por Telegram el borrador de anuncio «${data.nextForApproval.title.es}» para revisarlo una cosa a la vez.`
                      : `Send me the ad draft "${data.nextForApproval.title.en}" on Telegram so we can review it one item at a time.`
                  }
                  lang={lang}
                  label={ADS_COPY.askAssistantBtn[lang]}
                  compact
                />
              </div>
            )}
          </section>

          {/* Creatives Queue */}
          <section aria-labelledby="ads-creatives-heading" className="mt-10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <h2
                  id="ads-creatives-heading"
                  className="text-2xl font-bold text-[#1F2A44]"
                >
                  {ADS_COPY.creativesHeading[lang]}
                </h2>
                <p className="max-w-3xl text-base text-[#5C5752]">
                  {ADS_COPY.creativesIntro[lang]}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'es', 'en'] as const).map((lf) => (
                  <button
                    key={lf}
                    type="button"
                    onClick={() => setLangFilter(lf)}
                    className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-bold uppercase ${
                      langFilter === lf
                        ? 'bg-[#1F2A44] text-[#F7F3EC]'
                        : 'border border-[#1F2A44]/15 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]'
                    }`}
                  >
                    {lf === 'all' ? ADS_COPY.allFilter[lang] : lf.toUpperCase()}
                  </button>
                ))}
                {(['all', 'borrador', 'aprobado', 'publicado', 'resultados'] as const).map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    onClick={() => setStatusFilter(sf)}
                    className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      statusFilter === sf
                        ? 'bg-[#A88B5C] text-[#1F2A44]'
                        : 'border border-[#1F2A44]/15 bg-white text-[#5C5752] hover:bg-[#F0E8DA]'
                    }`}
                  >
                    {sf === 'all' ? ADS_COPY.allFilter[lang] : ADS_COPY.statusLabels[sf][lang]}
                  </button>
                ))}
              </div>
            </div>

            {filteredCreatives.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-[#1F2A44]/10 bg-white p-6 text-center text-sm text-[#5C5752]">
                {ADS_COPY.emptyFiltered[lang]}
              </p>
            ) : (
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                {filteredCreatives.map((creative) => (
                  <article
                    key={creative.id}
                    data-testid={`ad-creative-${creative.id}`}
                    className="flex flex-col justify-between rounded-2xl border border-[#1F2A44]/12 bg-white p-5 shadow-xs sm:p-6"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#1F2A44]/8 px-2.5 py-0.5 text-xs font-bold text-[#1F2A44] uppercase">
                            <Globe className="h-3 w-3" aria-hidden="true" />
                            {creative.language}
                          </span>
                          <span className="rounded-full bg-[#F7F3EC] px-2.5 py-0.5 text-xs font-semibold text-[#5C5752]">
                            {ADS_COPY.funnelLabels[creative.funnelStage][lang]}
                          </span>
                        </div>
                        <span
                          className={`rounded-full border px-3 py-0.5 text-xs font-bold ${statusPillClasses(creative.status)}`}
                        >
                          {ADS_COPY.statusLabels[creative.status][lang]}
                        </span>
                      </div>

                      <p className="mt-3 text-xs font-bold tracking-wider text-[#A88B5C] uppercase">
                        {creative.angleLabel[lang]}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-[#1F2A44]">
                        {creative.title[lang]}
                      </h3>

                      {creative.hookPreview && (
                        <blockquote className="mt-3 rounded-xl border-l-3 border-[#A88B5C] bg-[#F7F3EC] px-3.5 py-2.5 text-sm leading-relaxed text-[#2E2A27]">
                          “{creative.hookPreview}”
                        </blockquote>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#5C5752]">
                        <span>
                          <strong>{lang === 'es' ? 'Destino:' : 'Destination:'}</strong>{' '}
                          {creative.destination}
                        </span>
                        <span>·</span>
                        <span>
                          <strong>CTA:</strong> {creative.cta}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2A44]/10 pt-4">
                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full bg-[#F7F3EC] px-2.5 py-1 font-medium text-[#5C5752]">
                          {creative.reviewedByAlejandro
                            ? ADS_COPY.alejandroReviewed[lang]
                            : ADS_COPY.alejandroPending[lang]}
                        </span>
                        <span className="rounded-full bg-[#F7F3EC] px-2.5 py-1 font-medium text-[#5C5752]">
                          {creative.approvedByCaty
                            ? ADS_COPY.catyApproved[lang]
                            : ADS_COPY.catyPending[lang]}
                        </span>
                      </div>
                      <CopyPromptButton
                        text={
                          lang === 'es'
                            ? `Revisemos juntas el borrador de anuncio «${creative.title.es}» (${creative.id}) una pregunta a la vez.`
                            : `Let us review the ad draft "${creative.title.en}" (${creative.id}) one question at a time.`
                        }
                        lang={lang}
                        compact
                      />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Audiences Readiness */}
          <section aria-labelledby="ads-audiences-heading" className="mt-12">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 text-[#1F2A44]" aria-hidden="true" />
                <h2
                  id="ads-audiences-heading"
                  className="text-2xl font-bold text-[#1F2A44]"
                >
                  {ADS_COPY.audiencesHeading[lang]}
                </h2>
              </div>
              <p className="max-w-3xl text-base text-[#5C5752]">
                {ADS_COPY.audiencesIntro[lang]}
              </p>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              {data.audiences.map((aud) => (
                <article
                  key={aud.id}
                  data-testid={`ad-audience-${aud.id}`}
                  className="rounded-2xl border border-[#1F2A44]/12 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                      {aud.version}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusPillClasses(aud.status)}`}
                    >
                      {ADS_COPY.statusLabels[aud.status][lang]}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-[#1F2A44]">
                    {aud.title[lang]}
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#F7F3EC] p-3 text-xs">
                    <div>
                      <p className="text-[#5C5752]">{ADS_COPY.consentedLabel[lang]}</p>
                      <p className="mt-0.5 text-lg font-bold text-[#1F2A44]">
                        {aud.includedCount.toLocaleString('es-MX')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#5C5752]">{ADS_COPY.excludedLabel[lang]}</p>
                      <p className="mt-0.5 text-lg font-bold text-[#5C5752]">
                        {aud.excludedConsentCount.toLocaleString('es-MX')}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <p className="mt-10 text-center text-sm text-[#5C5752]">
            {ADS_COPY.readOnlyFooter[lang]}
          </p>
        </>
      )}
    </div>
  );
}
