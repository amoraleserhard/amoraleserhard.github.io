import type { LocalizedText } from '../data/dashboardData';

export type TodoStatus = 'por_hacer' | 'en_progreso' | 'listo';
export type TodoSectionOwner = 'caty' | 'team';

export interface TodoItem {
  id: string;
  status: TodoStatus;
  title: LocalizedText;
  detail: LocalizedText;
  prompt: LocalizedText;
  videoId?: string;
}

export interface TodoSection {
  id: string;
  owner: TodoSectionOwner;
  title: LocalizedText;
  subtitle: LocalizedText;
  items: TodoItem[];
}

export interface TodosData {
  schemaVersion: number;
  readOnly: boolean;
  updatedAt: string;
  sections: TodoSection[];
}
