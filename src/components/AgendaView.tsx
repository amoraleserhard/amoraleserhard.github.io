import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MessageCircle,
  Video,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import type {
  CalendarData,
  CalendarEvent,
  CalendarEventCategory,
  CalendarEventStatus,
} from '../types/calendar';
import { CopyPromptButton } from './CopyPromptButton';

interface AgendaViewProps {
  lang: Lang;
  onBack: () => void;
  onOpenScript: (videoId: string) => void;
}

const AGENDA_COPY = {
  backToHome: { es: 'Volver al inicio', en: 'Back to Home' },
  eyebrow: { es: 'Agenda y sesiones de grabación', en: 'Agenda & Recording Sessions' },
  title: { es: 'Mi agenda', en: 'My Calendar' },
  subtitle: {
    es: 'Tu calendario general y tus sesiones para grabar y revisar videos de YouTube en un solo lugar.',
    en: 'Your general schedule and YouTube filming and review sessions in one calm place.',
  },
  telegramBannerTitle: {
    es: 'Para agregar o mover algo, dile a tu asistente por Telegram',
    en: 'To add or move anything, just tell your assistant on Telegram',
  },
  telegramBannerBody: {
    es: 'Mándale un mensaje o una nota de voz (por ejemplo: «el martes en la mañana grabo») y tu asistente actualiza esta agenda automáticamente.',
    en: 'Send a text or voice note (for example: "Tuesday morning I am filming") and your assistant updates this calendar for you.',
  },
  quickPromptsHeading: {
    es: 'Ejemplos rápidos para mandar por Telegram',
    en: 'Quick examples to send on Telegram',
  },
  quickPrompts: [
    {
      es: 'El martes en la mañana grabo el Guion 01 a las 10:00, confírmalo en mi agenda.',
      en: 'Tuesday morning I will film Script 01 at 10:00, please confirm it on my calendar.',
    },
    {
      es: 'Muéveme la grabación del martes al jueves a las 11:00 de la mañana.',
      en: 'Move Tuesday’s recording session to Thursday at 11:00 AM.',
    },
    {
      es: 'Agrega en mi agenda una reunión el viernes a las 12:00 (duración 1 hora).',
      en: 'Add a meeting to my calendar on Friday at 12:00 (1 hour duration).',
    },
  ],
  todayBtn: { es: 'Hoy', en: 'Today' },
  todayBadge: { es: 'Hoy', en: 'Today' },
  prevMonth: { es: 'Mes anterior', en: 'Previous month' },
  nextMonth: { es: 'Mes siguiente', en: 'Next month' },
  monthHeading: { es: 'Vista mensual', en: 'Month View' },
  upcomingHeading: { es: 'Próximos eventos', en: 'Upcoming Events' },
  selectedDayHeading: { es: 'Eventos del día', en: 'Events on' },
  clearDayFilter: { es: 'Ver todos los próximos', en: 'Show all upcoming' },
  filterAll: { es: 'Todos', en: 'All' },
  filterGrabacion: { es: 'Grabación', en: 'Filming' },
  filterRevision: { es: 'Revisión', en: 'Review' },
  filterGeneral: { es: 'General', en: 'General' },
  openScriptBtn: { es: 'Ver guion (estilo Word)', en: 'Read script (Word view)' },
  rescheduleBtn: { es: 'Pedir cambio por Telegram', en: 'Ask to reschedule' },
  emptyUpcoming: {
    es: 'No hay eventos en esta vista. Para agregar una sesión o cita, dile a tu asistente por Telegram.',
    en: 'No events in this view. To add a session or appointment, tell your assistant on Telegram.',
  },
  loading: { es: 'Cargando tu agenda…', en: 'Loading your calendar…' },
  loadError: {
    es: 'No se pudo cargar el archivo de la agenda en este momento.',
    en: 'Could not load the calendar file right now.',
  },
  weekdays: {
    es: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
    en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
  categoryLabels: {
    grabacion: { es: 'Grabación', en: 'Filming' },
    revision: { es: 'Revisión', en: 'Review' },
    general: { es: 'General', en: 'General' },
  } as Record<CalendarEventCategory, { es: string; en: string }>,
  statusLabels: {
    confirmado: { es: 'Confirmado', en: 'Confirmed' },
    por_confirmar: { es: 'Por confirmar · por verificar', en: 'To confirm · to verify' },
    completado: { es: 'Completado', en: 'Completed' },
    pospuesto: { es: 'Pospuesto', en: 'Postponed' },
  } as Record<CalendarEventStatus, { es: string; en: string }>,
  updatedPrefix: { es: 'Agenda actualizada', en: 'Calendar updated' },
  staticNote: {
    es: 'Calendario de solo lectura · Para agregar o mover algo, dile a tu asistente por Telegram.',
    en: 'Read-only calendar · To add or move anything, tell your assistant on Telegram.',
  },
} as const;

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function getTodayIsoInTimezone(timeZone = 'America/Monterrey'): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // Fall back to local browser clock if timezone is unsupported.
  }
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function normalizeLocalized(value: unknown, fallback = ''): { es: string; en: string } {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return { es: trimmed || fallback, en: trimmed || fallback };
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const es = typeof obj.es === 'string' ? obj.es.trim() : '';
    const en = typeof obj.en === 'string' ? obj.en.trim() : '';
    const resolvedEs = es || en || fallback;
    const resolvedEn = en || es || fallback;
    return { es: resolvedEs, en: resolvedEn };
  }
  return { es: fallback, en: fallback };
}

function normalizeStatus(raw: unknown): CalendarEventStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'confirmado' || s === 'confirmed') return 'confirmado';
  if (s === 'completado' || s === 'completed' || s === 'done') return 'completado';
  if (s === 'pospuesto' || s === 'postponed' || s === 'rescheduled') return 'pospuesto';
  return 'por_confirmar';
}

function normalizeCategory(raw: unknown): CalendarEventCategory {
  const c = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (c === 'grabacion' || c === 'grabación' || c === 'filming' || c === 'recording') {
    return 'grabacion';
  }
  if (c === 'revision' || c === 'revisión' || c === 'review') {
    return 'revision';
  }
  return 'general';
}

function normalizeCalendarData(raw: unknown): CalendarData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid calendar payload');
  }
  const obj = raw as Record<string, unknown>;
  const timezone =
    typeof obj.timezone === 'string' && obj.timezone.trim()
      ? obj.timezone.trim()
      : 'America/Monterrey';
  const updatedAt =
    typeof obj.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.updatedAt)
      ? obj.updatedAt
      : getTodayIsoInTimezone(timezone);

  const rawEvents = Array.isArray(obj.events) ? obj.events : [];
  const events: CalendarEvent[] = [];

  rawEvents.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const e = entry as Record<string, unknown>;
    const date = typeof e.date === 'string' ? e.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      console.warn(`Skipping calendar event with invalid date at index ${index}`);
      return;
    }
    const rawTime = typeof e.time === 'string' ? e.time.trim() : '';
    const time = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '10:00';
    const rawDur = Number(e.durationMinutes);
    const durationMinutes =
      Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : 30;
    const title = normalizeLocalized(e.title, 'Evento en agenda');
    const notes = normalizeLocalized(e.notes, '');
    const id =
      typeof e.id === 'string' && e.id.trim()
        ? e.id.trim()
        : `evt-${date}-${index}`;
    const videoId =
      typeof e.videoId === 'string' && e.videoId.trim()
        ? e.videoId.trim()
        : undefined;

    events.push({
      id,
      date,
      time,
      durationMinutes,
      category: normalizeCategory(e.category),
      status: normalizeStatus(e.status),
      videoId,
      title,
      notes,
    });
  });

  return {
    schemaVersion: Number(obj.schemaVersion) || 1,
    readOnly: obj.readOnly !== false,
    timezone,
    updatedAt,
    events,
  };
}

function parseIsoParts(iso: string): { year: number; monthIndex: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return {
    year: y || new Date().getFullYear(),
    monthIndex: (m || 1) - 1,
    day: d || 1,
  };
}

function formatMonthTitle(year: number, monthIndex: number, lang: Lang): string {
  const date = new Date(year, monthIndex, 1);
  const raw = new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatReadableDate(iso: string, lang: Lang): string {
  const { year, monthIndex, day } = parseIsoParts(iso);
  const date = new Date(year, monthIndex, day);
  const raw = new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatShortDayChip(iso: string, lang: Lang): { dow: string; dayNum: string; monthShort: string } {
  const { year, monthIndex, day } = parseIsoParts(iso);
  const date = new Date(year, monthIndex, day);
  const locale = lang === 'es' ? 'es-MX' : 'en-US';
  const dow = new Intl.DateTimeFormat(locale, { weekday: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  const monthShort = new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  return { dow, dayNum: String(day), monthShort };
}

function formatDuration(minutes: number, lang: Lang): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return lang === 'es'
      ? hrs === 1
        ? '1 hora'
        : `${hrs} horas`
      : hrs === 1
        ? '1 hour'
        : `${hrs} hours`;
  }
  return `${minutes} min`;
}

function statusBadgeStyle(status: CalendarEventStatus): string {
  switch (status) {
    case 'confirmado':
      return 'bg-[#1F2A44] text-[#F7F3EC] border-[#1F2A44]';
    case 'por_confirmar':
      return 'bg-[#F0E8DA] text-[#1F2A44] border-[#A88B5C]/75';
    case 'completado':
      return 'bg-[#F7F3EC] text-[#1F2A44] border-[#1F2A44]/30';
    case 'pospuesto':
      return 'bg-white text-[#5C5752] border-[#1F2A44]/20';
  }
}

export function AgendaView({ lang, onBack, onOpenScript }: AgendaViewProps) {
  const [calendar, setCalendar] = useState<CalendarData | null>(null);
  const [loadError, setLoadError] = useState<boolean>(false);

  const todayIso = useMemo(
    () => getTodayIsoInTimezone(calendar?.timezone || 'America/Monterrey'),
    [calendar?.timezone],
  );
  const todayParts = useMemo(() => parseIsoParts(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.monthIndex);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CalendarEventCategory>('all');

  useEffect(() => {
    let active = true;
    fetch('./data/calendar.json', { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((json) => {
        if (!active) return;
        setCalendar(normalizeCalendarData(json));
      })
      .catch((err: unknown) => {
        if (!active) return;
        console.warn('Calendar load failed:', err);
        setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    if (!calendar) return map;
    for (const ev of calendar.events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [calendar]);

  // Build Monday-first 6-row month grid
  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const jsDay = firstOfMonth.getDay(); // 0=Sun..6=Sat
    const mondayOffset = (jsDay + 6) % 7; // 0=Mon..6=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;

    const cells: Array<{
      iso: string;
      dayNumber: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(viewYear, viewMonth, 1 - mondayOffset + i);
      const iso = toIsoDate(
        cellDate.getFullYear(),
        cellDate.getMonth(),
        cellDate.getDate(),
      );
      cells.push({
        iso,
        dayNumber: cellDate.getDate(),
        inCurrentMonth: cellDate.getMonth() === viewMonth,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const displayedEvents = useMemo(() => {
    if (!calendar) return [];
    const sorted = [...calendar.events].sort((a, b) =>
      `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
    );
    return sorted.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) {
        return false;
      }
      if (selectedDate) {
        return ev.date === selectedDate;
      }
      return ev.date >= todayIso;
    });
  }, [calendar, categoryFilter, selectedDate, todayIso]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToToday = () => {
    setViewYear(todayParts.year);
    setViewMonth(todayParts.monthIndex);
    setSelectedDate(null);
  };

  const c = AGENDA_COPY;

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

      {/* Hero + Telegram Scheduling Note */}
      <section
        aria-labelledby="agenda-title"
        className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg"
      >
        <div className="space-y-6 p-6 sm:p-10">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#F7F3EC] uppercase">
              <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{c.eyebrow[lang]}</span>
            </span>
            <h1
              id="agenda-title"
              className="text-3xl font-bold tracking-tight text-[#F7F3EC] sm:text-4xl"
            >
              {c.title[lang]}
            </h1>
            <p className="max-w-3xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
              {c.subtitle[lang]}
            </p>
          </div>

          {/* Required Telegram update note */}
          <div
            data-testid="agenda-telegram-note"
            className="rounded-2xl border border-[#A88B5C]/70 bg-white/10 p-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#1F2A44]">
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-bold text-[#F7F3EC]">
                  {c.telegramBannerTitle[lang]}
                </p>
                <p className="text-sm leading-relaxed text-[#E6D9C6] sm:text-base">
                  {c.telegramBannerBody[lang]}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-bold tracking-wider text-[#E6D9C6] uppercase">
                {c.quickPromptsHeading[lang]}
              </p>
              <div className="grid gap-2.5 lg:grid-cols-3">
                {c.quickPrompts.map((prompt, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/15 bg-white/8 p-3.5"
                  >
                    <p className="text-sm leading-snug text-[#F7F3EC]">
                      “{prompt[lang]}”
                    </p>
                    <div>
                      <CopyPromptButton
                        text={prompt[lang]}
                        lang={lang}
                        variant="dark"
                        compact
                      />
                    </div>
                  </div>
                ))}
              </div>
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

      {!calendar && !loadError && (
        <div className="ce-card mt-8 rounded-2xl p-10 text-center text-base font-medium text-[#5C5752]">
          {c.loading[lang]}
        </div>
      )}

      {calendar && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1.05fr_1fr] lg:items-start">
          {/* Month Grid */}
          <section
            aria-labelledby="month-grid-heading"
            data-testid="agenda-month-grid"
            className="ce-card min-w-0 rounded-3xl p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {c.monthHeading[lang]}
                </p>
                <h2
                  id="month-grid-heading"
                  className="text-xl font-bold text-[#1F2A44] sm:text-2xl"
                >
                  {formatMonthTitle(viewYear, viewMonth, lang)}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={jumpToToday}
                  data-testid="agenda-today-btn"
                  className="min-h-[40px] rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-3.5 py-1.5 text-sm font-bold text-[#1F2A44] hover:bg-[#E6D9C6]"
                >
                  {c.todayBtn[lang]}
                </button>
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label={c.prevMonth[lang]}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1F2A44]/20 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label={c.nextMonth[lang]}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1F2A44]/20 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Weekday header */}
            <div className="mt-5 grid grid-cols-7 gap-1 text-center sm:gap-1.5">
              {c.weekdays[lang].map((dayName) => (
                <div
                  key={dayName}
                  className="py-1.5 text-xs font-bold tracking-wide text-[#5C5752] uppercase"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Day cells */}
            <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
              {monthCells.map((cell) => {
                const dayEvents = eventsByDate.get(cell.iso) ?? [];
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDate;
                const hasEvents = dayEvents.length > 0;

                const dayAriaLabel = `${formatReadableDate(cell.iso, lang)}${
                  isToday ? `, ${c.todayBadge[lang]}` : ''
                }${
                  hasEvents
                    ? lang === 'es'
                      ? `, ${dayEvents.length} ${dayEvents.length === 1 ? 'evento' : 'eventos'}`
                      : `, ${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}`
                    : ''
                }`;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    data-testid={
                      isToday ? 'agenda-day-today' : `agenda-day-${cell.iso}`
                    }
                    data-today={isToday ? 'true' : undefined}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={dayAriaLabel}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedDate((prev) =>
                        prev === cell.iso ? null : cell.iso,
                      )
                    }
                    className={`flex min-h-[60px] flex-col items-center justify-between rounded-xl border p-1.5 text-center sm:min-h-[76px] sm:p-2 ${
                      isSelected
                        ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC] shadow-sm'
                        : isToday
                          ? 'border-2 border-[#1F2A44] bg-[#F0E8DA] text-[#1F2A44]'
                          : hasEvents
                            ? 'border-[#A88B5C]/70 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#F0E8DA]'
                            : cell.inCurrentMonth
                              ? 'border-[#1F2A44]/10 bg-white text-[#2E2A27] hover:bg-[#F7F3EC]'
                              : 'border-transparent bg-[#F7F3EC]/50 text-[#5C5752]/55'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-0.5">
                      <span
                        className={`text-sm font-bold sm:text-base ${
                          isSelected
                            ? 'text-[#F7F3EC]'
                            : cell.inCurrentMonth
                              ? 'text-[#1F2A44]'
                              : 'text-[#5C5752]/60'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {isToday && (
                        <span
                          className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-bold sm:inline ${
                            isSelected
                              ? 'bg-[#F7F3EC] text-[#1F2A44]'
                              : 'bg-[#1F2A44] text-[#F7F3EC]'
                          }`}
                        >
                          {c.todayBadge[lang]}
                        </span>
                      )}
                    </div>

                    {/* Event indicator dots/count */}
                    <div className="flex items-center justify-center gap-1 pt-1">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <span
                          key={ev.id}
                          className={`h-2 w-2 rounded-full ${
                            isSelected
                              ? 'bg-[#E6D9C6]'
                              : ev.status === 'confirmado'
                                ? 'bg-[#1F2A44]'
                                : 'bg-[#A88B5C]'
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2A44]/10 pt-4 text-xs font-medium text-[#5C5752]">
              <span>{c.staticNote[lang]}</span>
              <span>
                {c.updatedPrefix[lang]}: {calendar.updatedAt}
              </span>
            </div>
          </section>

          {/* Upcoming Events List */}
          <section
            aria-labelledby="upcoming-heading"
            data-testid="agenda-upcoming-list"
            className="min-w-0 space-y-5"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  id="upcoming-heading"
                  className="text-2xl font-bold tracking-tight text-[#1F2A44]"
                >
                  {selectedDate
                    ? `${c.selectedDayHeading[lang]} ${formatReadableDate(
                        selectedDate,
                        lang,
                      )}`
                    : c.upcomingHeading[lang]}
                </h2>
              </div>

              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="min-h-[38px] rounded-full border border-[#1F2A44]/20 bg-white px-3.5 py-1 text-xs font-bold text-[#1F2A44] hover:bg-[#F0E8DA]"
                >
                  {c.clearDayFilter[lang]}
                </button>
              )}
            </div>

            {/* Category filter */}
            <div
              role="group"
              aria-label={lang === 'es' ? 'Filtrar agenda' : 'Filter agenda'}
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  { id: 'all', label: c.filterAll[lang] },
                  { id: 'grabacion', label: c.filterGrabacion[lang] },
                  { id: 'revision', label: c.filterRevision[lang] },
                  { id: 'general', label: c.filterGeneral[lang] },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={categoryFilter === tab.id}
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`min-h-[40px] rounded-full border px-4 py-1.5 text-sm font-semibold ${
                    categoryFilter === tab.id
                      ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                      : 'border-[#1F2A44]/20 bg-white text-[#1F2A44] hover:bg-[#F0E8DA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {displayedEvents.length === 0 ? (
              <div className="ce-card rounded-2xl p-6 text-base text-[#5C5752]">
                {c.emptyUpcoming[lang]}
              </div>
            ) : (
              <div className="space-y-4">
                {displayedEvents.map((ev) => {
                  const chip = formatShortDayChip(ev.date, lang);
                  const isToday = ev.date === todayIso;
                  const reschedulePrompt =
                    lang === 'es'
                      ? `Sobre «${ev.title.es}» del ${formatReadableDate(ev.date, 'es')} a las ${ev.time}: quiero confirmar o mover este horario.`
                      : `About "${ev.title.en}" on ${formatReadableDate(ev.date, 'en')} at ${ev.time}: I want to confirm or move this time.`;

                  return (
                    <article
                      key={ev.id}
                      data-testid={`agenda-event-${ev.id}`}
                      className="ce-card rounded-2xl p-5"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                        {/* Date block */}
                        <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-[#A88B5C]/55 bg-[#F7F3EC] px-4 py-3 text-center sm:w-24 sm:flex-col sm:gap-0.5">
                          <span className="text-xs font-bold tracking-wider text-[#5C5752]">
                            {chip.dow}
                          </span>
                          <span className="text-2xl font-bold leading-tight text-[#1F2A44]">
                            {chip.dayNum}
                          </span>
                          <span className="text-xs font-bold tracking-wider text-[#5C5752]">
                            {chip.monthShort}
                          </span>
                        </div>

                        {/* Event details */}
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {isToday && (
                              <span className="rounded-full bg-[#1F2A44] px-2.5 py-0.5 text-xs font-bold text-[#F7F3EC]">
                                {c.todayBadge[lang]}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-bold ${statusBadgeStyle(
                                ev.status,
                              )}`}
                            >
                              {c.statusLabels[ev.status][lang]}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F3EC] px-2.5 py-0.5 text-xs font-semibold text-[#1F2A44]">
                              {ev.category === 'grabacion' && (
                                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{c.categoryLabels[ev.category][lang]}</span>
                            </span>
                          </div>

                          <h3 className="text-lg font-bold leading-snug text-[#1F2A44] sm:text-xl">
                            {ev.title[lang]}
                          </h3>

                          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2A44]">
                            <Clock className="h-4 w-4 shrink-0 text-[#5C5752]" aria-hidden="true" />
                            <span>
                              {ev.time} · {formatDuration(ev.durationMinutes, lang)}
                            </span>
                          </p>

                          <p className="text-[15px] leading-relaxed text-[#5C5752]">
                            {ev.notes[lang]}
                          </p>

                          <div className="flex flex-wrap items-center gap-2.5 pt-1">
                            {ev.videoId && (
                              <button
                                type="button"
                                data-testid={`agenda-open-script-${ev.id}`}
                                onClick={() => onOpenScript(ev.videoId!)}
                                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1F2A44] px-4 py-2 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                              >
                                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{c.openScriptBtn[lang]}</span>
                              </button>
                            )}

                            <CopyPromptButton
                              text={reschedulePrompt}
                              lang={lang}
                              label={c.rescheduleBtn[lang]}
                              compact
                            />
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
