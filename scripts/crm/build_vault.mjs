#!/usr/bin/env node
/**
 * Caty Erhard CRM Encrypted Vault Builder
 *
 * Reads canonical SQLite DB (/Users/atina/.hermes/profiles/caty/crm/crm.sqlite)
 * and encrypts contacts + properties into public/data/crm-vault.enc using:
 *   - PBKDF2-HMAC-SHA256 (600,000 iterations, fresh 16-byte random salt)
 *   - AES-256-GCM (fresh 12-byte random IV, 128-bit auth tag, AAD bound to header)
 *   - Gzip compression before encryption for fast mobile download (~10k contacts)
 *
 * Security & privacy invariants:
 *   - Reads passphrase from /Users/atina/.hermes/profiles/caty/workspace/.crm_passphrase
 *   - NEVER prints, logs, or echoes the passphrase or any contact/property PII
 *   - Emits ZERO plaintext counts or timestamps outside the AES-GCM ciphertext
 *   - Excludes is_synthetic=1 rows unless --include-synthetic is explicitly passed
 *   - Uses Node.js built-ins only (node:sqlite, node:crypto, node:zlib)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const DEFAULT_DB = path.join(os.homedir(), '.hermes/profiles/caty/crm/crm.sqlite');
const DEFAULT_PASSPHRASE_FILE = path.join(
  os.homedir(),
  '.hermes/profiles/caty/workspace/.crm_passphrase',
);
const DEFAULT_OUT = path.join(REPO_ROOT, 'public/data/crm-vault.enc');

const VAULT_FORMAT = 'caty-crm-vault';
const VAULT_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const ENCODING = 'gzip+json';
const AAD_STRING = `${VAULT_FORMAT}:v${VAULT_VERSION}:PBKDF2:SHA-256:${PBKDF2_ITERATIONS}:AES-256-GCM:${ENCODING}`;

function parseArgs(argv) {
  const opts = {
    db: DEFAULT_DB,
    passphraseFile: DEFAULT_PASSPHRASE_FILE,
    out: DEFAULT_OUT,
    includeSynthetic: false,
    verifyDecrypt: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--db' && argv[i + 1]) {
      opts.db = path.resolve(argv[++i]);
    } else if (arg === '--passphrase-file' && argv[i + 1]) {
      opts.passphraseFile = path.resolve(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.out = path.resolve(argv[++i]);
    } else if (arg === '--include-synthetic') {
      opts.includeSynthetic = true;
    } else if (arg === '--verify-decrypt') {
      opts.verifyDecrypt = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/crm/build_vault.mjs [--db PATH] [--passphrase-file PATH] [--out PATH] [--include-synthetic] [--verify-decrypt]',
      );
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function safeJsonParse(str, fallback) {
  if (typeof str !== 'string' || !str.trim()) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

const MAX_RAW_VALUE_CHARS = 2000;
const MIN_PASSPHRASE_LENGTH = 16;

function sanitizeRawValue(v) {
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    if (trimmed.length > MAX_RAW_VALUE_CHARS) {
      return `${trimmed.slice(0, MAX_RAW_VALUE_CHARS)}… [truncated ${trimmed.length} chars]`;
    }
    return trimmed;
  }
  if (Array.isArray(v)) {
    const items = v.map(sanitizeRawValue).filter((x) => x !== null);
    return items.length > 0 ? items : null;
  }
  return v;
}

function stripEmptyRawEntries(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return {};
  const cleaned = {};

  // Handle lossless per-source snapshots: { _sources: [{ source, row }, ...] }
  if (Array.isArray(rawObj._sources)) {
    const multiSource = rawObj._sources.length > 1;
    for (const snap of rawObj._sources) {
      if (!snap || typeof snap !== 'object' || !snap.row || typeof snap.row !== 'object') continue;
      const srcLabel = typeof snap.source === 'string' && snap.source.trim() ? snap.source.trim() : 'source';
      for (const [k, v] of Object.entries(snap.row)) {
        if (v === null || v === undefined) continue;
        const sv = sanitizeRawValue(v);
        if (sv === null) continue;
        const key = k in cleaned && multiSource ? `${k} (${srcLabel})` : k;
        if (key in cleaned && JSON.stringify(cleaned[key]) === JSON.stringify(sv)) continue;
        cleaned[key] = sv;
      }
    }
    return cleaned;
  }

  for (const [k, v] of Object.entries(rawObj)) {
    if (v === null || v === undefined) continue;
    const sv = sanitizeRawValue(v);
    if (sv === null) continue;
    cleaned[k] = sv;
  }
  return cleaned;
}

function readPassphrase(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Passphrase file not found: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const passphrase = raw.replace(/[\r\n]+$/, '');
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(
      `Passphrase is too short (${passphrase.length} chars). Public vault requires at least ${MIN_PASSPHRASE_LENGTH} characters (~70+ bits of entropy).`,
    );
  }
  const charClasses = [
    /[a-z]/.test(passphrase),
    /[A-Z]/.test(passphrase),
    /[0-9]/.test(passphrase),
    /[^a-zA-Z0-9]/.test(passphrase),
  ].filter(Boolean).length;
  const wordCount = passphrase.split(/[\s\-_]+/).filter(Boolean).length;
  if (passphrase.length < 24 && charClasses < 3 && wordCount < 5) {
    throw new Error(
      'Passphrase entropy is too low for a public encrypted vault. Use 16+ characters with at least 3 character classes, or 5+ random words.',
    );
  }
  return passphrase;
}

function readDatabase(dbPath, includeSynthetic) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(
      `SQLite database not found at ${dbPath}. Run: python3 scripts/crm/import_contacts.py --init-only`,
    );
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const contactWhere = includeSynthetic ? '' : 'WHERE COALESCE(is_synthetic, 0) = 0';
    const contactRows = db
      .prepare(
        `SELECT
           id, full_name, first_name, last_name,
           phones, primary_phone, emails, primary_email,
           birthday, address, colony, city, state, zip, country, zone,
           label, tags, notes, source, last_contacted,
           marketing_consent, consent_source, consent_updated_at,
           do_not_contact, raw_json, created_at, updated_at
         FROM contacts
         ${contactWhere}
         ORDER BY full_name COLLATE NOCASE ASC`,
      )
      .all();

    const contacts = contactRows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      firstName: r.first_name ?? null,
      lastName: r.last_name ?? null,
      phones: safeJsonParse(r.phones, []),
      primaryPhone: r.primary_phone ?? null,
      emails: safeJsonParse(r.emails, []),
      primaryEmail: r.primary_email ?? null,
      birthday: r.birthday ?? null,
      address: r.address ?? null,
      colony: r.colony ?? null,
      city: r.city ?? null,
      state: r.state ?? null,
      zip: r.zip ?? null,
      country: r.country ?? 'MX',
      zone: typeof r.zone === 'number' ? r.zone : null,
      label: r.label ?? null,
      tags: safeJsonParse(r.tags, []),
      notes: r.notes ?? null,
      source: r.source ?? null,
      lastContacted: r.last_contacted ?? null,
      marketingConsent: r.marketing_consent ?? 'unknown',
      consentSource: r.consent_source ?? null,
      consentUpdatedAt: r.consent_updated_at ?? null,
      doNotContact: Boolean(r.do_not_contact),
      raw: stripEmptyRawEntries(safeJsonParse(r.raw_json, {})),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const propCols = new Set(
      db
        .prepare('PRAGMA table_info(properties)')
        .all()
        .map((c) => c.name),
    );
    const propertyWhere =
      !includeSynthetic && propCols.has('is_synthetic')
        ? 'WHERE COALESCE(is_synthetic, 0) = 0'
        : '';

    const optionalSelect = (col) => (propCols.has(col) ? col : `NULL AS ${col}`);

    const propertyRows = db
      .prepare(
        `SELECT
           id, ${optionalSelect('reference_id')}, title, address, colony, zone,
           property_type, operation, price, currency,
           m2_terreno, m2_construccion, recamaras, banos, estacionamientos,
           age_years, maintenance_fee, maintenance_currency,
           status, owner_contact_id, ${optionalSelect('owner_name')}, ${optionalSelect('owner_phone')},
           price_history_json, listed_at, closed_at, description, photo_links_json,
           notes, activity_log_json, created_at, updated_at
         FROM properties
         ${propertyWhere}
         ORDER BY updated_at DESC`,
      )
      .all();

    const properties = propertyRows.map((r) => ({
      id: r.id,
      referenceId: r.reference_id ?? null,
      title: r.title ?? null,
      address: r.address ?? null,
      colony: r.colony ?? null,
      zone: typeof r.zone === 'number' ? r.zone : null,
      type: r.property_type ?? null,
      operation: r.operation ?? null,
      price: typeof r.price === 'number' ? r.price : null,
      currency: r.currency ?? null,
      m2Terreno: typeof r.m2_terreno === 'number' ? r.m2_terreno : null,
      m2Construccion: typeof r.m2_construccion === 'number' ? r.m2_construccion : null,
      recamaras: typeof r.recamaras === 'number' ? r.recamaras : null,
      banos: typeof r.banos === 'number' ? r.banos : null,
      estacionamientos: typeof r.estacionamientos === 'number' ? r.estacionamientos : null,
      ageYears: typeof r.age_years === 'number' ? r.age_years : null,
      maintenanceFee: typeof r.maintenance_fee === 'number' ? r.maintenance_fee : null,
      maintenanceCurrency: r.maintenance_currency ?? null,
      status: r.status ?? 'borrador',
      ownerContactId: r.owner_contact_id ?? null,
      ownerName: r.owner_name ?? null,
      ownerPhone: r.owner_phone ?? null,
      priceHistory: safeJsonParse(r.price_history_json, []),
      listedAt: r.listed_at ?? null,
      closedAt: r.closed_at ?? null,
      description: r.description ?? null,
      photoLinks: safeJsonParse(r.photo_links_json, []),
      notes: r.notes ?? null,
      activityLog: safeJsonParse(r.activity_log_json, []),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    return { contacts, properties };
  } finally {
    db.close();
  }
}

export function encryptPayload(payloadObj, passphrase) {
  const jsonBytes = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const compressed = zlib.gzipSync(jsonBytes, { level: 9 });

  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = crypto.pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, KEY_BYTES, 'sha256');
  const aad = Buffer.from(AAD_STRING, 'utf8');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  // Zero out derived key material from memory
  key.fill(0);

  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt: salt.toString('base64'),
    },
    cipher: {
      name: 'AES-256-GCM',
      iv: iv.toString('base64'),
      tagLength: 128,
    },
    encoding: ENCODING,
    aad: AAD_STRING,
    ciphertext: combined.toString('base64'),
  };
}

export function decryptVaultEnvelope(envelope, passphrase) {
  if (envelope.format !== VAULT_FORMAT || envelope.version !== VAULT_VERSION) {
    throw new Error('Unsupported vault format or version');
  }
  const salt = Buffer.from(envelope.kdf.salt, 'base64');
  const iv = Buffer.from(envelope.cipher.iv, 'base64');
  const combined = Buffer.from(envelope.ciphertext, 'base64');
  const authTag = combined.subarray(combined.length - 16);
  const encrypted = combined.subarray(0, combined.length - 16);
  const aad = Buffer.from(envelope.aad, 'utf8');

  const key = crypto.pbkdf2Sync(passphrase, salt, envelope.kdf.iterations, KEY_BYTES, 'sha256');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const jsonBytes = envelope.encoding === 'gzip+json' ? zlib.gunzipSync(decrypted) : decrypted;
    return JSON.parse(jsonBytes.toString('utf8'));
  } finally {
    key.fill(0);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const passphrase = readPassphrase(opts.passphraseFile);
  const { contacts, properties } = readDatabase(opts.db, opts.includeSynthetic);

  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    readOnly: true,
    contacts,
    properties,
  };

  const envelope = encryptPayload(payload, passphrase);
  const serialized = JSON.stringify(envelope) + '\n';

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  const tmpOut = `${opts.out}.tmp-${process.pid}`;
  fs.writeFileSync(tmpOut, serialized, 'utf8');
  fs.renameSync(tmpOut, opts.out);

  if (opts.verifyDecrypt) {
    const parsed = JSON.parse(fs.readFileSync(opts.out, 'utf8'));
    const roundTrip = decryptVaultEnvelope(parsed, passphrase);
    if (
      roundTrip.contacts.length !== contacts.length ||
      roundTrip.properties.length !== properties.length
    ) {
      throw new Error('Round-trip decryption count mismatch!');
    }
  }

  // Output ONLY aggregate non-PII stats
  console.log(
    JSON.stringify({
      ok: true,
      out: opts.out,
      bytes: Buffer.byteLength(serialized, 'utf8'),
      contactsCount: contacts.length,
      propertiesCount: properties.length,
      verified: opts.verifyDecrypt,
    }),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
