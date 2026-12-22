export type MarketingConsent = 'granted' | 'denied' | 'revoked' | 'unknown';

export type PropertyType =
  | 'casa'
  | 'departamento'
  | 'terreno'
  | 'oficina'
  | 'bodega';

export type PropertyOperation = 'venta' | 'renta';

export type PropertyStatus =
  | 'disponible'
  | 'en_negociacion'
  | 'vendida'
  | 'rentada'
  | 'pausada';

export type CurrencyCode = 'MXN' | 'USD';

export interface CrmContact {
  id: string;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  phones: string[];
  primaryPhone: string | null;
  emails: string[];
  primaryEmail: string | null;
  birthday: string | null;
  address: string | null;
  colony: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string;
  zone: number | null;
  label: string | null;
  tags: string[];
  notes: string | null;
  source: string | null;
  lastContacted: string | null;
  marketingConsent: MarketingConsent;
  consentSource: string | null;
  consentUpdatedAt: string | null;
  doNotContact: boolean;
  raw: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PriceHistoryEntry {
  date: string;
  price: number;
  currency: CurrencyCode;
  note?: string;
}

export interface PhotoLink {
  url: string;
  caption?: string;
}

export interface ActivityLogEntry {
  date: string;
  type?: string;
  summary: string;
  actor?: string;
}

export interface CrmProperty {
  id: string;
  title: string | null;
  address: string;
  colony: string | null;
  zone: number | null;
  type: PropertyType;
  operation: PropertyOperation;
  price: number | null;
  currency: CurrencyCode;
  m2Terreno: number | null;
  m2Construccion: number | null;
  recamaras: number | null;
  banos: number | null;
  estacionamientos: number | null;
  ageYears: number | null;
  maintenanceFee: number | null;
  maintenanceCurrency: CurrencyCode;
  status: PropertyStatus;
  ownerContactId: string | null;
  priceHistory: PriceHistoryEntry[];
  listedAt: string | null;
  closedAt: string | null;
  description: string | null;
  photoLinks: PhotoLink[];
  notes: string | null;
  activityLog: ActivityLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CrmVaultEnvelope {
  format: 'caty-crm-vault';
  version: number;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  cipher: {
    name: 'AES-256-GCM';
    iv: string;
    tagLength: number;
  };
  encoding: 'gzip+json' | 'json';
  aad: string;
  ciphertext: string;
}

export interface CrmVaultPayload {
  schemaVersion: number;
  generatedAt: string;
  readOnly: boolean;
  contacts: CrmContact[];
  properties: CrmProperty[];
}
