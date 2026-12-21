import type { LocalizedText } from '../data/dashboardData';

export type FloorStationId =
  | 'ideas'
  | 'guiones'
  | 'empaque'
  | 'produccion'
  | 'publicado';

export interface FloorStation {
  id: FloorStationId;
  num: number;
  name: LocalizedText;
  shortName: LocalizedText;
  description: LocalizedText;
  emptyNote: LocalizedText;
}

export interface FloorWorkItem {
  id: string;
  number: string;
  stationId: FloorStationId;
  title: LocalizedText;
  shortTitle: LocalizedText;
  format: LocalizedText;
  statusLabel: LocalizedText;
  needsVerification: boolean;
  verifyNote: LocalizedText;
  nextStep: LocalizedText;
  reviewPrompt: LocalizedText;
}

export interface ContentFactoryState {
  schemaVersion: number;
  readOnly: boolean;
  updatedAt: string;
  owner: string;
  stations: FloorStation[];
  items: FloorWorkItem[];
}

export type FloorSelection =
  | { kind: 'station'; id: FloorStationId }
  | { kind: 'item'; id: string }
  | null;
