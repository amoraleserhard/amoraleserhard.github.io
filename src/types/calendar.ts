import type { LocalizedText } from '../data/dashboardData';

export type CalendarEventCategory = 'grabacion' | 'revision' | 'general';

export type CalendarEventStatus =
  | 'confirmado'
  | 'por_confirmar'
  | 'completado'
  | 'pospuesto';

export interface CalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD in America/Monterrey
  time: string; // HH:MM (24h)
  durationMinutes: number;
  category: CalendarEventCategory;
  status: CalendarEventStatus;
  videoId?: string;
  title: LocalizedText;
  notes: LocalizedText;
}

export interface CalendarData {
  schemaVersion: number;
  readOnly: boolean;
  timezone: string;
  updatedAt: string;
  events: CalendarEvent[];
}
