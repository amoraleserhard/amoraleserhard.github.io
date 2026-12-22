import type { Lang } from '../data/dashboardData';
import type {
  ActivityLogEntry,
  CrmContact,
  CrmProperty,
  CrmVaultEnvelope,
  CrmVaultPayload,
  CurrencyCode,
  MarketingConsent,
  PhotoLink,
  PriceHistoryEntry,
  PropertyOperation,
  PropertyStatus,
  PropertyType,
} from '../types/crm';

const STORAGE_KEY = 'caty_crm_passphrase_v1';
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 2_000_000;

/** How long a trusted device skips the passphrase prompt before asking again. */
export const TRUST_DURATION_DAYS = 30;
const TRUST_DURATION_MS = TRUST_DURATION_DAYS * 24 * 60 * 60 * 1000;

type StoredPassphrase = { p: string; exp: number };

export class WrongPassphraseError extends Error {
  constructor() {
    super('Wrong passphrase');
    this.name = 'WrongPassphraseError';
  }
}

export class VaultLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultLoadError';
  }
}

export function getSavedPassphrase(): string | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as Partial<StoredPassphrase>;
      if (typeof parsed.p !== 'string' || !parsed.p) {
        clearSavedPassphrase();
        return null;
      }
      if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
        // Trust window expired: ask for the passphrase again.
        clearSavedPassphrase();
        return null;
      }
      return parsed.p;
    }
    // Legacy plain value: keep it working but upgrade it to a timed trust window.
    savePassphrase(raw);
    return raw;
  } catch {
    return null;
  }
}

export function savePassphrase(passphrase: string): void {
  try {
    const payload: StoredPassphrase = { p: passphrase, exp: Date.now() + TRUST_DURATION_MS };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (e.g. private browsing quota)
  }
}

export function clearSavedPassphrase(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function base64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function gunzipToString(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new VaultLoadError('Browser does not support DecompressionStream');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export async function fetchCrmVaultEnvelope(): Promise<CrmVaultEnvelope> {
  const res = await fetch('./data/crm-vault.enc', { cache: 'no-cache' });
  if (!res.ok) {
    throw new VaultLoadError(`HTTP ${res.status}`);
  }
  const json = (await res.json()) as unknown;
  if (!json || typeof json !== 'object') {
    throw new VaultLoadError('Invalid vault file');
  }
  const env = json as Partial<CrmVaultEnvelope>;
  if (
    env.format !== 'caty-crm-vault' ||
    env.version !== 1 ||
    env.kdf?.name !== 'PBKDF2' ||
    env.kdf?.hash !== 'SHA-256' ||
    env.cipher?.name !== 'AES-256-GCM' ||
    (env.encoding !== 'gzip+json' && env.encoding !== 'json') ||
    typeof env.kdf?.salt !== 'string' ||
    typeof env.cipher?.iv !== 'string' ||
    typeof env.ciphertext !== 'string' ||
    typeof env.aad !== 'string'
  ) {
    throw new VaultLoadError('Unsupported vault envelope format');
  }
  if (
    typeof env.kdf.iterations !== 'number' ||
    !Number.isFinite(env.kdf.iterations) ||
    !Number.isInteger(env.kdf.iterations) ||
    env.kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    env.kdf.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new VaultLoadError('Invalid KDF parameters');
  }
  const expectedAad = `${env.format}:v${env.version}:${env.kdf.name}:${env.kdf.hash}:${env.kdf.iterations}:${env.cipher.name}:${env.encoding}`;
  if (env.aad !== expectedAad) {
    throw new VaultLoadError('Vault envelope header mismatch');
  }
  return env as CrmVaultEnvelope;
}

function asStringOrNull(val: unknown): string | null {
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

function asNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((s) => s.length > 0);
}

function normalizeConsent(val: unknown): MarketingConsent {
  if (val === 'granted' || val === 'denied' || val === 'revoked') return val;
  return 'unknown';
}

function normalizePropertyType(val: unknown): PropertyType | null {
  if (
    val === 'casa' ||
    val === 'departamento' ||
    val === 'terreno' ||
    val === 'oficina' ||
    val === 'bodega'
  ) {
    return val;
  }
  return null;
}

function normalizeOperation(val: unknown): PropertyOperation | null {
  if (val === 'venta' || val === 'renta') return val;
  return null;
}

function normalizeCurrency(val: unknown): CurrencyCode | null {
  if (val === 'MXN' || val === 'USD') return val;
  return null;
}

function normalizeStatus(val: unknown): PropertyStatus {
  if (
    val === 'borrador' ||
    val === 'disponible' ||
    val === 'en_negociacion' ||
    val === 'vendida' ||
    val === 'rentada' ||
    val === 'pausada'
  ) {
    return val;
  }
  return 'borrador';
}

function normalizeVaultPayload(raw: unknown): CrmVaultPayload {
  if (!raw || typeof raw !== 'object') {
    throw new VaultLoadError('Decrypted payload is not an object');
  }
  const obj = raw as Record<string, unknown>;
  const rawContacts = Array.isArray(obj.contacts) ? obj.contacts : [];
  const rawProperties = Array.isArray(obj.properties) ? obj.properties : [];

  const contacts: CrmContact[] = [];
  rawContacts.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const c = entry as Record<string, unknown>;
    const phones = asStringArray(c.phones);
    const emails = asStringArray(c.emails);
    const fullName =
      asStringOrNull(c.fullName) ?? emails[0] ?? phones[0] ?? `Contacto ${idx + 1}`;
    const zoneNum = asNumberOrNull(c.zone);
    const zone = zoneNum !== null && zoneNum >= 1 && zoneNum <= 15 ? Math.round(zoneNum) : null;
    const rawObj =
      c.raw && typeof c.raw === 'object' && !Array.isArray(c.raw)
        ? (c.raw as Record<string, unknown>)
        : {};

    contacts.push({
      id: asStringOrNull(c.id) ?? `cnt_${idx}`,
      fullName,
      firstName: asStringOrNull(c.firstName),
      lastName: asStringOrNull(c.lastName),
      phones,
      primaryPhone: asStringOrNull(c.primaryPhone) ?? phones[0] ?? null,
      emails,
      primaryEmail: asStringOrNull(c.primaryEmail) ?? emails[0] ?? null,
      birthday: asStringOrNull(c.birthday),
      address: asStringOrNull(c.address),
      colony: asStringOrNull(c.colony),
      city: asStringOrNull(c.city),
      state: asStringOrNull(c.state),
      zip: asStringOrNull(c.zip),
      country: asStringOrNull(c.country) ?? 'MX',
      zone,
      label: asStringOrNull(c.label),
      tags: asStringArray(c.tags),
      notes: asStringOrNull(c.notes),
      source: asStringOrNull(c.source),
      lastContacted: asStringOrNull(c.lastContacted),
      marketingConsent: normalizeConsent(c.marketingConsent),
      consentSource: asStringOrNull(c.consentSource),
      consentUpdatedAt: asStringOrNull(c.consentUpdatedAt),
      doNotContact: Boolean(c.doNotContact),
      raw: rawObj,
      createdAt: asStringOrNull(c.createdAt) ?? '',
      updatedAt: asStringOrNull(c.updatedAt) ?? '',
    });
  });

  const properties: CrmProperty[] = [];
  rawProperties.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const p = entry as Record<string, unknown>;
    const zoneNum = asNumberOrNull(p.zone);
    const zone = zoneNum !== null && zoneNum >= 1 && zoneNum <= 15 ? Math.round(zoneNum) : null;

    const rawPhotos = Array.isArray(p.photoLinks) ? p.photoLinks : [];
    const photoLinks: PhotoLink[] = [];
    for (const item of rawPhotos) {
      if (typeof item === 'string' && isSafeHttpUrl(item)) {
        photoLinks.push({ url: item });
      } else if (item && typeof item === 'object') {
        const ph = item as Record<string, unknown>;
        if (typeof ph.url === 'string' && isSafeHttpUrl(ph.url)) {
          photoLinks.push({
            url: ph.url,
            caption: asStringOrNull(ph.caption) ?? undefined,
          });
        }
      }
    }

    const rawPriceHistory = Array.isArray(p.priceHistory) ? p.priceHistory : [];
    const priceHistory: PriceHistoryEntry[] = [];
    for (const item of rawPriceHistory) {
      if (!item || typeof item !== 'object') continue;
      const ph = item as Record<string, unknown>;
      const priceVal = asNumberOrNull(ph.price);
      const dateVal = asStringOrNull(ph.date);
      if (priceVal !== null && dateVal) {
        priceHistory.push({
          date: dateVal,
          price: priceVal,
          currency: normalizeCurrency(ph.currency),
          note: asStringOrNull(ph.note) ?? undefined,
        });
      }
    }

    const rawLog = Array.isArray(p.activityLog) ? p.activityLog : [];
    const activityLog: ActivityLogEntry[] = [];
    for (const item of rawLog) {
      if (!item || typeof item !== 'object') continue;
      const al = item as Record<string, unknown>;
      const summary = asStringOrNull(al.summary);
      if (summary) {
        activityLog.push({
          date: asStringOrNull(al.date) ?? '',
          type: asStringOrNull(al.type) ?? undefined,
          summary,
          actor: asStringOrNull(al.actor) ?? undefined,
        });
      }
    }

    properties.push({
      id: asStringOrNull(p.id) ?? `prop_${idx}`,
      referenceId: asStringOrNull(p.referenceId),
      title: asStringOrNull(p.title),
      address: asStringOrNull(p.address),
      colony: asStringOrNull(p.colony),
      zone,
      type: normalizePropertyType(p.type),
      operation: normalizeOperation(p.operation),
      price: asNumberOrNull(p.price),
      currency: normalizeCurrency(p.currency),
      m2Terreno: asNumberOrNull(p.m2Terreno),
      m2Construccion: asNumberOrNull(p.m2Construccion),
      recamaras: asNumberOrNull(p.recamaras),
      banos: asNumberOrNull(p.banos),
      estacionamientos: asNumberOrNull(p.estacionamientos),
      ageYears: asNumberOrNull(p.ageYears),
      maintenanceFee: asNumberOrNull(p.maintenanceFee),
      maintenanceCurrency: normalizeCurrency(p.maintenanceCurrency),
      status: normalizeStatus(p.status),
      ownerContactId: asStringOrNull(p.ownerContactId),
      ownerName: asStringOrNull(p.ownerName),
      ownerPhone: asStringOrNull(p.ownerPhone),
      priceHistory,
      listedAt: asStringOrNull(p.listedAt),
      closedAt: asStringOrNull(p.closedAt),
      description: asStringOrNull(p.description),
      photoLinks,
      notes: asStringOrNull(p.notes),
      activityLog,
      createdAt: asStringOrNull(p.createdAt) ?? '',
      updatedAt: asStringOrNull(p.updatedAt) ?? '',
    });
  });

  return {
    schemaVersion: Number(obj.schemaVersion) || 1,
    generatedAt: asStringOrNull(obj.generatedAt) ?? '',
    readOnly: obj.readOnly !== false,
    contacts,
    properties,
  };
}

export async function decryptCrmVault(
  envelope: CrmVaultEnvelope,
  passphrase: string,
): Promise<CrmVaultPayload> {
  if (!window.crypto?.subtle) {
    throw new VaultLoadError('WebCrypto API is unavailable in this browser context');
  }

  const encoder = new TextEncoder();
  const salt = base64ToUint8Array(envelope.kdf.salt);
  const iv = base64ToUint8Array(envelope.cipher.iv);
  const ciphertext = base64ToUint8Array(envelope.ciphertext);
  if (salt.length < 16 || iv.length !== 12 || ciphertext.length <= 16) {
    throw new VaultLoadError('Corrupted vault cryptographic parameters');
  }
  const expectedAad = `${envelope.format}:v${envelope.version}:${envelope.kdf.name}:${envelope.kdf.hash}:${envelope.kdf.iterations}:${envelope.cipher.name}:${envelope.encoding}`;
  const aad = encoder.encode(expectedAad);

  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: envelope.kdf.iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
        tagLength: envelope.cipher.tagLength || 128,
      },
      aesKey,
      ciphertext,
    );
  } catch {
    throw new WrongPassphraseError();
  }

  const plainBytes = new Uint8Array(plaintextBuf);
  const jsonText =
    envelope.encoding === 'gzip+json'
      ? await gunzipToString(plainBytes)
      : new TextDecoder().decode(plainBytes);

  const parsed = JSON.parse(jsonText) as unknown;
  return normalizeVaultPayload(parsed);
}

// ---------- Formatting & URL Helpers ----------

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function formatPhoneDisplay(e164: string): string {
  const cleaned = e164.trim();
  const digits = cleaned.replace(/\D/g, '');
  // Mexico +52 + 10 digits -> +52 81 8087 2002 (for 81/55/33) or +52 818 087 2002
  if (cleaned.startsWith('+52') && digits.length === 12) {
    const local = digits.slice(2);
    if (local.startsWith('81') || local.startsWith('55') || local.startsWith('33')) {
      return `+52 ${local.slice(0, 2)} ${local.slice(2, 6)} ${local.slice(6)}`;
    }
    return `+52 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  // US/Canada +1 + 10 digits
  if (cleaned.startsWith('+1') && digits.length === 11) {
    const local = digits.slice(1);
    return `+1 (${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  }
  return cleaned;
}

export function buildTelUrl(e164: string): string {
  const safe = e164.replace(/[^\d+]/g, '');
  return `tel:${safe}`;
}

export function buildWhatsAppUrl(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  return `https://wa.me/${digits}`;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatCurrency(
  amount: number | null | undefined,
  currency: CurrencyCode | null | undefined,
  lang: Lang,
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return lang === 'es' ? 'Por verificar' : 'To verify';
  }
  const locale = lang === 'es' ? 'es-MX' : 'en-US';
  if (!currency) {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(amount);
    return lang === 'es'
      ? `$${formatted} (moneda por verificar)`
      : `$${formatted} (currency to verify)`;
  }
  try {
    const formatted = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
    return `${formatted} ${currency}`;
  } catch {
    return `$${Math.round(amount).toLocaleString()} ${currency}`;
  }
}

export function formatShortDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return '—';
  // Month-day only birthday (--MM-DD)
  const mdMatch = /^--(\d{2})-(\d{2})$/.exec(iso);
  if (mdMatch) {
    const d = new Date(2000, Number(mdMatch[1]) - 1, Number(mdMatch[2]));
    return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', {
      day: 'numeric',
      month: 'long',
    }).format(d);
  }
  const datePart = iso.slice(0, 10);
  const fullMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (fullMatch) {
    const d = new Date(Number(fullMatch[1]), Number(fullMatch[2]) - 1, Number(fullMatch[3]));
    return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }
  return iso;
}
