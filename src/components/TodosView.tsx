import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  ListChecks,
  MessageCircle,
  Wrench,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import type {
  TodoItem,
  TodosData,
  TodoSection,
  TodoSectionOwner,
  TodoStatus,
} from '../types/todos';
import { CopyPromptButton } from './CopyPromptButton';

interface TodosViewProps {
  lang: Lang;
  onBack: () => void;
  onOpenScript: (videoId: string) => void;
}

const TODOS_COPY = {
  backToHome: { es: 'Volver al inicio', en: 'Back to Home' },
  eyebrow: { es: 'Lista ordenada por áreas', en: 'Sectioned Checklist' },
  title: { es: 'Mis pendientes', en: 'My To-Do List' },
  subtitle: {
    es: 'Todo lo que estamos trabajando, ordenado por área y sin listas eternas. Revisa un área a la vez cuando quieras.',
    en: 'Everything we are working on, grouped cleanly by area with no overwhelming lists. Check one area at a time whenever you want.',
  },
  telegramTitle: {
    es: 'Para agregar, tachar o cambiar un pendiente, dile a tu asistente por Telegram',
    en: 'To add, check off, or update any item, just tell your assistant on Telegram',
  },
  telegramBody: {
    es: 'Esta lista es de solo lectura para que nunca se te borre nada por error. Manda un mensaje o nota de voz y tu asistente la actualiza aquí mismo.',
    en: 'This list is read-only so nothing ever gets erased by accident. Send a text or voice note and your assistant updates it right here.',
  },
  telegramExamples: [
    {
      es: 'Marca como listo el pendiente de revisar el Guion 01 y apunta que lo grabamos el martes.',
      en: 'Mark reviewing Script 01 as done and note that we are filming on Tuesday.',
    },
    {
      es: 'Agrega un pendiente nuevo en Mi sitio web: actualizar fotos de la nueva propiedad.',
      en: 'Add a new item under My Website: update photos for the new property.',
    },
  ],
  allAreas: { es: 'Todas las áreas', en: 'All areas' },
  allStatuses: { es: 'Todos', en: 'All' },
  statusLabels: {
    por_hacer: { es: 'Por hacer', en: 'To do' },
    en_progreso: { es: 'En progreso', en: 'In progress' },
    listo: { es: 'Listo', en: 'Done' },
  } as Record<TodoStatus, { es: string; en: string }>,
  teamBadge: {
    es: 'De nuestro lado · tú no tienes que hacer nada',
    en: 'On our side · nothing for you to do',
  },
  askAssistantBtn: {
    es: 'Pedir a mi asistente',
    en: 'Ask my assistant',
  },
  openScriptBtn: {
    es: 'Ver guion (estilo Word)',
    en: 'Read script (Word view)',
  },
  loading: { es: 'Cargando tus pendientes…', en: 'Loading your to-do list…' },
  loadError: {
    es: 'No se pudo cargar la lista de pendientes en este momento.',
    en: 'Could not load the to-do list right now.',
  },
  emptyFiltered: {
    es: 'No hay elementos con este filtro en esta área.',
    en: 'No items match this filter in this area.',
  },
  updatedPrefix: { es: 'Actualizado', en: 'Updated' },
  readOnlyFooter: {
    es: 'Lista de solo lectura · Para agregar o actualizar algo, dile a tu asistente por Telegram.',
    en: 'Read-only list · To add or update anything, tell your assistant on Telegram.',
  },
} as const;

function normalizeLocalized(value: unknown, fallback = ''): { es: string; en: string } {
  if (typeof value === 'string') {
    const t = value.trim();
    return { es: t || fallback, en: t || fallback };
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const es = typeof obj.es === 'string' ? obj.es.trim() : '';
    const en = typeof obj.en === 'string' ? obj.en.trim() : '';
    return {
      es: es || en || fallback,
      en: en || es || fallback,
    };
  }
  return { es: fallback, en: fallback };
}

function normalizeStatus(raw: unknown): TodoStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'listo' || s === 'done' || s === 'completed' || s === 'completado') {
    return 'listo';
  }
  if (
    s === 'en_progreso' ||
    s === 'en progreso' ||
    s === 'in_progress' ||
    s === 'in progress' ||
    s === 'doing'
  ) {
    return 'en_progreso';
  }
  return 'por_hacer';
}

function normalizeOwner(raw: unknown): TodoSectionOwner {
  const o = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return o === 'team' || o === 'equipo' ? 'team' : 'caty';
}

function normalizeTodosData(raw: unknown): TodosData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid todos payload');
  }
  const obj = raw as Record<string, unknown>;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt.trim()
      : '2026-12-21';

  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const sections: TodoSection[] = [];

  rawSections.forEach((secRaw, sIdx) => {
    if (!secRaw || typeof secRaw !== 'object') return;
    const s = secRaw as Record<string, unknown>;
    const id =
      typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `section-${sIdx}`;
    const title = normalizeLocalized(s.title, 'Área');
    const subtitle = normalizeLocalized(s.subtitle, '');
    const owner = normalizeOwner(s.owner);

    const rawItems = Array.isArray(s.items) ? s.items : [];
    const items: TodoItem[] = [];
    rawItems.forEach((itRaw, iIdx) => {
      if (!itRaw || typeof itRaw !== 'object') return;
      const it = itRaw as Record<string, unknown>;
      const itId =
        typeof it.id === 'string' && it.id.trim()
          ? it.id.trim()
          : `${id}-item-${iIdx}`;
      const itTitle = normalizeLocalized(it.title, 'Pendiente');
      const detail = normalizeLocalized(it.detail, '');
      const prompt = normalizeLocalized(
        it.prompt,
        `Actualízame sobre este pendiente: ${itTitle.es}`,
      );
      const videoId =
        typeof it.videoId === 'string' && it.videoId.trim()
          ? it.videoId.trim()
          : undefined;
      items.push({
        id: itId,
        status: normalizeStatus(it.status),
        title: itTitle,
        detail,
        prompt,
        videoId,
      });
    });

    sections.push({ id, owner, title, subtitle, items });
  });

  return {
    schemaVersion: Number(obj.schemaVersion) || 1,
    readOnly: obj.readOnly !== false,
    updatedAt,
    sections,
  };
}

function statusPillClasses(status: TodoStatus): string {
  switch (status) {
    case 'listo':
      return 'bg-[#1F2A44] text-[#F7F3EC] border-[#1F2A44]';
    case 'en_progreso':
      return 'bg-[#F0E8DA] text-[#1F2A44] border-[#A88B5C]/75';
    case 'por_hacer':
      return 'bg-white text-[#2E2A27] border-[#1F2A44]/25';
  }
}

function StatusIcon({ status }: { status: TodoStatus }) {
  if (status === 'listo') {
    return (
      <CheckCircle2
        className="mt-0.5 h-6 w-6 shrink-0 text-[#1F2A44]"
        aria-hidden="true"
      />
    );
  }
  if (status === 'en_progreso') {
    return (
      <Clock
        className="mt-0.5 h-6 w-6 shrink-0 text-[#1F2A44]"
        aria-hidden="true"
      />
    );
  }
  return (
    <Circle
      className="mt-0.5 h-6 w-6 shrink-0 text-[#5C5752]"
      aria-hidden="true"
    />
  );
}

export function TodosView({ lang, onBack, onOpenScript }: TodosViewProps) {
  const [data, setData] = useState<TodosData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TodoStatus>('all');

  useEffect(() => {
    let active = true;
    fetch('./data/todos.json', { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((json) => {
        if (!active) return;
        setData(normalizeTodosData(json));
      })
      .catch((err: unknown) => {
        if (!active) return;
        console.warn('Todos load failed:', err);
        setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => {
    const out = { por_hacer: 0, en_progreso: 0, listo: 0 };
    if (!data) return out;
    for (const sec of data.sections) {
      for (const item of sec.items) {
        out[item.status] += 1;
      }
    }
    return out;
  }, [data]);

  const visibleSections = useMemo(() => {
    if (!data) return [];
    const base =
      activeSectionId === 'all'
        ? data.sections
        : data.sections.filter((s) => s.id === activeSectionId);
    if (statusFilter === 'all') return base;
    return base.map((sec) => ({
      ...sec,
      items: sec.items.filter((it) => it.status === statusFilter),
    }));
  }, [data, activeSectionId, statusFilter]);

  const c = TODOS_COPY;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{c.backToHome[lang]}</span>
      </button>

      {/* Hero + counters + Telegram note */}
      <section
        aria-labelledby="todos-title"
        className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg"
      >
        <div className="space-y-6 p-6 sm:p-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#F7F3EC] uppercase">
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{c.eyebrow[lang]}</span>
              </span>
              <h1
                id="todos-title"
                className="text-3xl font-bold tracking-tight text-[#F7F3EC] sm:text-4xl"
              >
                {c.title[lang]}
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
                {c.subtitle[lang]}
              </p>
            </div>

            {data && (
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {(['por_hacer', 'en_progreso', 'listo'] as const).map((st) => (
                  <div
                    key={st}
                    className="rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-center"
                  >
                    <p className="text-2xl font-bold text-[#F7F3EC]">
                      {counts[st]}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#E6D9C6]">
                      {c.statusLabels[st][lang]}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Telegram update callout */}
          <div
            data-testid="todos-telegram-note"
            className="rounded-2xl border border-[#A88B5C]/70 bg-white/10 p-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#1F2A44]">
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-bold text-[#F7F3EC]">
                  {c.telegramTitle[lang]}
                </p>
                <p className="text-sm leading-relaxed text-[#E6D9C6] sm:text-base">
                  {c.telegramBody[lang]}
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-2.5 md:grid-cols-2">
              {c.telegramExamples.map((ex, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/15 bg-white/8 p-3.5 sm:flex-row sm:items-center"
                >
                  <p className="text-sm leading-snug text-[#F7F3EC]">
                    “{ex[lang]}”
                  </p>
                  <CopyPromptButton
                    text={ex[lang]}
                    lang={lang}
                    variant="dark"
                    compact
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="h-1.5 w-full bg-[#A88B5C]" aria-hidden="true" />
      </section>

      {loadError && (
        <div
          role="alert"
          className="mt-8 rounded-2xl border border-[#1F2A44]/20 bg-white p-6 text-base text-[#1F2A44]"
        >
          {c.loadError[lang]}
        </div>
      )}

      {!data && !loadError && (
        <div className="ce-card mt-8 rounded-2xl p-10 text-center text-base font-medium text-[#5C5752]">
          {c.loading[lang]}
        </div>
      )}

      {data && (
        <div className="mt-8 space-y-6">
          {/* Area Tabs + Status Filter */}
          <div className="flex flex-col gap-4 rounded-2xl border border-[#1F2A44]/12 bg-white p-4 sm:p-5">
            <div
              role="tablist"
              aria-label={lang === 'es' ? 'Áreas de pendientes' : 'To-do areas'}
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSectionId === 'all'}
                data-testid="todos-tab-all"
                onClick={() => setActiveSectionId('all')}
                className={`min-h-[42px] rounded-full border px-4 py-1.5 text-sm font-bold ${
                  activeSectionId === 'all'
                    ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                    : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                }`}
              >
                {c.allAreas[lang]}
              </button>

              {data.sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  aria-selected={activeSectionId === sec.id}
                  data-testid={`todos-tab-${sec.id}`}
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-semibold ${
                    activeSectionId === sec.id
                      ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                      : sec.owner === 'team'
                        ? 'border-[#A88B5C]/75 bg-[#F0E8DA] text-[#1F2A44] hover:bg-[#E6D9C6]'
                        : 'border-[#1F2A44]/20 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]'
                  }`}
                >
                  {sec.owner === 'team' && (
                    <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{sec.title[lang]}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      activeSectionId === sec.id
                        ? 'bg-[#F7F3EC] text-[#1F2A44]'
                        : 'bg-[#1F2A44]/10 text-[#1F2A44]'
                    }`}
                  >
                    {sec.items.length}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2A44]/10 pt-3">
              <div
                role="group"
                aria-label={lang === 'es' ? 'Filtrar por estado' : 'Filter by status'}
                className="flex flex-wrap gap-2"
              >
                {(
                  [
                    { id: 'all', label: c.allStatuses[lang] },
                    { id: 'por_hacer', label: c.statusLabels.por_hacer[lang] },
                    { id: 'en_progreso', label: c.statusLabels.en_progreso[lang] },
                    { id: 'listo', label: c.statusLabels.listo[lang] },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    aria-pressed={statusFilter === st.id}
                    onClick={() => setStatusFilter(st.id)}
                    className={`min-h-[38px] rounded-full border px-3.5 py-1 text-xs font-bold ${
                      statusFilter === st.id
                        ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                        : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <span className="text-xs font-medium text-[#5C5752]">
                {c.updatedPrefix[lang]}: {data.updatedAt}
              </span>
            </div>
          </div>

          {/* Section Cards */}
          <div className="space-y-6">
            {visibleSections.map((section) => {
              const isTeam = section.owner === 'team';
              return (
                <section
                  key={section.id}
                  data-testid={`todos-section-${section.id}`}
                  aria-labelledby={`todo-sec-${section.id}`}
                  className={`rounded-3xl border p-6 sm:p-8 ${
                    isTeam
                      ? 'border-[#A88B5C]/75 bg-[#F0E8DA] shadow-sm'
                      : 'ce-card'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {isTeam && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-bold text-[#F7F3EC]">
                            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{c.teamBadge[lang]}</span>
                          </span>
                        )}
                      </div>
                      <h2
                        id={`todo-sec-${section.id}`}
                        className="text-2xl font-bold tracking-tight text-[#1F2A44]"
                      >
                        {section.title[lang]}
                      </h2>
                      {section.subtitle[lang] && (
                        <p className="text-base text-[#5C5752]">
                          {section.subtitle[lang]}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="ce-hairline my-5" aria-hidden="true" />

                  {section.items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#1F2A44]/20 bg-white/70 p-4 text-sm font-medium text-[#5C5752]">
                      {c.emptyFiltered[lang]}
                    </p>
                  ) : (
                    <ul className="space-y-4">
                      {section.items.map((item) => (
                        <li
                          key={item.id}
                          data-testid={`todo-item-${item.id}`}
                          className={`rounded-2xl border p-5 ${
                            isTeam
                              ? 'border-[#1F2A44]/15 bg-white'
                              : 'border-[#1F2A44]/12 bg-[#F7F3EC]'
                          }`}
                        >
                          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                            <div className="flex items-start gap-3.5">
                              <StatusIcon status={item.status} />
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-bold ${statusPillClasses(
                                      item.status,
                                    )}`}
                                  >
                                    {c.statusLabels[item.status][lang]}
                                  </span>
                                </div>
                                <h3 className="text-lg font-bold leading-snug text-[#1F2A44]">
                                  {item.title[lang]}
                                </h3>
                                {item.detail[lang] && (
                                  <p className="text-[15px] leading-relaxed text-[#2E2A27]">
                                    {item.detail[lang]}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0 lg:justify-end">
                              {item.videoId && (
                                <button
                                  type="button"
                                  data-testid={`todo-open-script-${item.id}`}
                                  onClick={() => onOpenScript(item.videoId!)}
                                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1F2A44] px-4 py-2 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                                >
                                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>{c.openScriptBtn[lang]}</span>
                                </button>
                              )}

                              <CopyPromptButton
                                text={item.prompt[lang]}
                                lang={lang}
                                label={c.askAssistantBtn[lang]}
                              />
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          <p className="text-center text-sm font-medium text-[#5C5752]">
            {c.readOnlyFooter[lang]}
          </p>
        </div>
      )}
    </div>
  );
}
