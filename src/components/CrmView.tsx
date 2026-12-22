import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageCircle,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import {
  clearSavedPassphrase,
  decryptCrmVault,
  fetchCrmVaultEnvelope,
  formatShortDate,
  getSavedPassphrase,
  savePassphrase,
  WrongPassphraseError,
} from '../lib/crmVault';
import type { CrmContact, CrmProperty, CrmVaultEnvelope, CrmVaultPayload } from '../types/crm';
import { CopyPromptButton } from './CopyPromptButton';
import { CrmContactsPanel } from './CrmContactsPanel';
import { CrmPropertiesPanel } from './CrmPropertiesPanel';

interface CrmViewProps {
  lang: Lang;
  onBack: () => void;
}

type CrmSubTab = 'contacts' | 'properties';

const CRM_COPY = {
  backToHome: { es: 'Volver al inicio', en: 'Back to Home' },
  eyebrow: { es: 'Bóveda privada cifrada', en: 'Encrypted Private Vault' },
  title: { es: 'Mi CRM', en: 'My CRM' },
  subtitle: {
    es: 'Tus contactos y propiedades en un solo lugar sereno y ordenado. Todo se descifra únicamente dentro de tu navegador con tu clave personal.',
    en: 'Your contacts and properties in one calm, organized workspace. Everything is decrypted strictly inside your browser with your personal passphrase.',
  },
  unlockHeading: {
    es: 'Abre tu bóveda privada',
    en: 'Unlock your private vault',
  },
  unlockBody: {
    es: 'Este archivo está cifrado con AES-256-GCM. Sin tu clave nadie puede ver nombres, teléfonos ni propiedades.',
    en: 'This vault is encrypted with AES-256-GCM. Without your passphrase nobody can view names, phone numbers, or properties.',
  },
  passphraseLabel: { es: 'Clave personal del CRM', en: 'Personal CRM passphrase' },
  passphrasePlaceholder: { es: 'Escribe tu clave…', en: 'Enter your passphrase…' },
  rememberLabel: {
    es: 'Confiar en este dispositivo: no pedirme la clave por 30 días',
    en: 'Trust this device: don’t ask for the passphrase for 30 days',
  },
  unlockBtn: { es: 'Desbloquear CRM', en: 'Unlock CRM' },
  unlockingBtn: { es: 'Descifrando bóveda…', en: 'Decrypting vault…' },
  loadingVault: { es: 'Preparando bóveda cifrada…', en: 'Loading encrypted vault…' },
  wrongPassphrase: {
    es: 'La clave no coincide. Verifica mayúsculas y vuelve a intentarlo.',
    en: 'That passphrase did not match. Check capitalization and try again.',
  },
  vaultError: {
    es: 'No se pudo cargar la bóveda cifrada en este momento.',
    en: 'Could not load the encrypted vault right now.',
  },
  lockBtn: { es: 'Bloquear y olvidar clave', en: 'Lock & forget passphrase' },
  tabContacts: { es: 'Contactos', en: 'Contacts' },
  tabProperties: { es: 'Propiedades', en: 'Properties' },
  statContacts: { es: 'Contactos', en: 'Contacts' },
  statProperties: { es: 'Propiedades', en: 'Properties' },
  updatedLabel: { es: 'Bóveda actualizada', en: 'Vault updated' },
  telegramTitle: {
    es: 'Modo solo lectura · Edita diciéndole a tu asistente por Telegram',
    en: 'Read-only mode · Make edits by telling your assistant on Telegram',
  },
  telegramBody: {
    es: 'Para cuidar tus datos, este tablero web es solo de consulta. Manda un mensaje o nota de voz por Telegram para agregar notas, cambiar precios o registrar propiedades.',
    en: 'To protect your data, this web view is read-only. Send a text or voice note on Telegram to add notes, update prices, or register properties.',
  },
  telegramExamples: [
    {
      es: 'Agrega una nota en mi CRM al contacto que acabo de ver hoy: busca casa en Zona 6 con 4 recámaras.',
      en: 'Add a note in my CRM for the client I met today: looking for a 4-bedroom house in Zone 6.',
    },
    {
      es: 'Registra una nueva propiedad en venta en Zona 2 (Campestre) y vincúlala con su propietario.',
      en: 'Add a new property for sale in Zone 2 (Campestre) and link it to its owner.',
    },
  ],
} as const;

export function CrmView({ lang, onBack }: CrmViewProps) {
  const [envelope, setEnvelope] = useState<CrmVaultEnvelope | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [payload, setPayload] = useState<CrmVaultPayload | null>(null);

  const [passphraseInput, setPassphraseInput] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [rememberOnDevice, setRememberOnDevice] = useState(true);
  const [decrypting, setDecrypting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<CrmSubTab>(() => {
    const h = window.location.hash.toLowerCase();
    return h.includes('propiedades') || h.includes('properties') ? 'properties' : 'contacts';
  });
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [returnToProperty, setReturnToProperty] = useState<{ id: string; label: string } | null>(
    null,
  );

  const c = CRM_COPY;

  // Fetch encrypted envelope once and attempt auto-unlock if passphrase was saved locally
  useEffect(() => {
    let active = true;
    fetchCrmVaultEnvelope()
      .then(async (env) => {
        if (!active) return;
        setEnvelope(env);
        const saved = getSavedPassphrase();
        if (saved) {
          setDecrypting(true);
          try {
            const decrypted = await decryptCrmVault(env, saved);
            if (!active) return;
            setPayload(decrypted);
            setAuthError(null);
          } catch {
            if (!active) return;
            clearSavedPassphrase();
          } finally {
            if (active) setDecrypting(false);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setVaultError(c.vaultError[lang]);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleUnlock = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!envelope) return;
      const candidate = passphraseInput;
      if (!candidate.trim()) return;

      setDecrypting(true);
      setAuthError(null);
      try {
        const decrypted = await decryptCrmVault(envelope, candidate);
        if (rememberOnDevice) {
          savePassphrase(candidate);
        } else {
          clearSavedPassphrase();
        }
        setPayload(decrypted);
        setPassphraseInput('');
      } catch (err) {
        if (err instanceof WrongPassphraseError) {
          setAuthError(c.wrongPassphrase[lang]);
        } else {
          setAuthError(c.vaultError[lang]);
        }
      } finally {
        setDecrypting(false);
      }
    },
    [envelope, passphraseInput, rememberOnDevice, lang, c.wrongPassphrase, c.vaultError],
  );

  const handleLock = () => {
    clearSavedPassphrase();
    setPayload(null);
    setPassphraseInput('');
    setSelectedContactId(null);
    setSelectedPropertyId(null);
    setReturnToProperty(null);
    setAuthError(null);
  };

  const contactsById = useMemo(() => {
    const map = new Map<string, CrmContact>();
    if (!payload) return map;
    for (const contact of payload.contacts) {
      map.set(contact.id, contact);
    }
    return map;
  }, [payload]);

  const propertiesByOwner = useMemo(() => {
    const map = new Map<string, CrmProperty[]>();
    if (!payload) return map;
    for (const prop of payload.properties) {
      if (!prop.ownerContactId) continue;
      const list = map.get(prop.ownerContactId) ?? [];
      list.push(prop);
      map.set(prop.ownerContactId, list);
    }
    return map;
  }, [payload]);

  const handleOpenOwnerContact = (contactId: string, propertyTitle: string) => {
    if (selectedPropertyId) {
      setReturnToProperty({ id: selectedPropertyId, label: propertyTitle });
    }
    setSelectedContactId(contactId);
    setSubTab('contacts');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPropertyFromContact = (propertyId: string) => {
    setReturnToProperty(null);
    setSelectedPropertyId(propertyId);
    setSubTab('properties');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReturnToProperty = () => {
    if (returnToProperty) {
      setSelectedPropertyId(returnToProperty.id);
    }
    setReturnToProperty(null);
    setSubTab('properties');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

      {/* Hero Header */}
      <section
        aria-labelledby="crm-title"
        className="overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#1F2A44] text-[#F7F3EC] shadow-lg"
      >
        <div className="space-y-6 p-6 sm:p-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white/8 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#F7F3EC] uppercase">
                {payload ? (
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{c.eyebrow[lang]}</span>
              </span>
              <h1
                id="crm-title"
                className="text-3xl font-bold tracking-tight text-[#F7F3EC] sm:text-4xl"
              >
                {c.title[lang]}
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-[#F7F3EC]/90 sm:text-lg">
                {c.subtitle[lang]}
              </p>
            </div>

            {payload && (
              <div className="flex flex-col items-start gap-3 sm:items-end">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-center">
                    <p
                      data-testid="crm-total-contacts"
                      className="text-2xl font-bold text-[#F7F3EC]"
                    >
                      {payload.contacts.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#E6D9C6]">
                      {c.statContacts[lang]}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-center">
                    <p
                      data-testid="crm-total-properties"
                      className="text-2xl font-bold text-[#F7F3EC]"
                    >
                      {payload.properties.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#E6D9C6]">
                      {c.statProperties[lang]}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLock}
                  data-testid="crm-lock-btn"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-xs font-bold text-[#F7F3EC] hover:bg-white/20"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{c.lockBtn[lang]}</span>
                </button>
              </div>
            )}
          </div>

          {payload && (
            <div className="rounded-2xl border border-[#A88B5C]/70 bg-white/10 p-5">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#1F2A44]">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-bold text-[#F7F3EC] sm:text-lg">
                    {c.telegramTitle[lang]}
                  </p>
                  <p className="text-sm leading-relaxed text-[#E6D9C6]">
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
                    <p className="text-sm leading-snug text-[#F7F3EC]">“{ex[lang]}”</p>
                    <CopyPromptButton text={ex[lang]} lang={lang} variant="dark" compact />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="h-1.5 w-full bg-[#A88B5C]" aria-hidden="true" />
      </section>

      {/* Vault Load Error */}
      {vaultError && (
        <div
          role="alert"
          className="mt-8 rounded-2xl border border-[#9B2C2C]/35 bg-[#FDF2F2] p-6 text-base font-semibold text-[#7F1D1D]"
        >
          {vaultError}
        </div>
      )}

      {/* Loading envelope */}
      {!envelope && !vaultError && (
        <div className="ce-card mt-8 rounded-2xl p-10 text-center text-base font-medium text-[#5C5752]">
          {c.loadingVault[lang]}
        </div>
      )}

      {/* Unlock Screen */}
      {envelope && !payload && (
        <section
          aria-labelledby="crm-unlock-heading"
          data-testid="crm-unlock-screen"
          className="ce-card mx-auto mt-8 max-w-xl rounded-3xl p-6 sm:p-10"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1F2A44] text-[#F7F3EC]">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="crm-unlock-heading"
                className="text-2xl font-bold tracking-tight text-[#1F2A44]"
              >
                {c.unlockHeading[lang]}
              </h2>
              <p className="text-sm font-medium text-[#5C5752]">
                AES-256-GCM · PBKDF2-SHA256
              </p>
            </div>
          </div>

          <p className="mt-4 text-base leading-relaxed text-[#2E2A27]">{c.unlockBody[lang]}</p>

          <form onSubmit={handleUnlock} className="mt-6 space-y-5">
            <div className="space-y-2">
              <label
                htmlFor="crm-passphrase-input"
                className="block text-sm font-bold text-[#1F2A44]"
              >
                {c.passphraseLabel[lang]}
              </label>
              <div className="relative">
                <input
                  id="crm-passphrase-input"
                  data-testid="crm-passphrase-input"
                  type={showPassphrase ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={passphraseInput}
                  onChange={(e) => setPassphraseInput(e.target.value)}
                  placeholder={c.passphrasePlaceholder[lang]}
                  disabled={decrypting}
                  required
                  className="min-h-[54px] w-full rounded-2xl border border-[#1F2A44]/25 bg-[#F7F3EC] py-3 pr-12 pl-4 text-lg font-semibold text-[#1F2A44] placeholder:text-[#5C5752]/70 focus:border-[#1F2A44] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassphrase((v) => !v)}
                  aria-label={
                    showPassphrase
                      ? lang === 'es'
                        ? 'Ocultar clave'
                        : 'Hide passphrase'
                      : lang === 'es'
                        ? 'Mostrar clave'
                        : 'Show passphrase'
                  }
                  className="absolute top-1/2 right-3 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#E6D9C6]"
                >
                  {showPassphrase ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#1F2A44]/12 bg-[#F7F3EC] px-4 py-3 text-sm font-medium text-[#2E2A27]">
              <input
                type="checkbox"
                checked={rememberOnDevice}
                onChange={(e) => setRememberOnDevice(e.target.checked)}
                data-testid="crm-remember-checkbox"
                className="h-5 w-5 accent-[#1F2A44]"
              />
              <span>{c.rememberLabel[lang]}</span>
            </label>

            {authError && (
              <div
                role="alert"
                data-testid="crm-unlock-error"
                className="rounded-xl border border-[#9B2C2C]/35 bg-[#FDF2F2] px-4 py-3 text-sm font-bold text-[#7F1D1D]"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={decrypting || !passphraseInput.trim()}
              data-testid="crm-unlock-btn"
              className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1F2A44] px-6 py-3.5 text-base font-bold text-[#F7F3EC] shadow-md hover:bg-[#161F33] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <span>{decrypting ? c.unlockingBtn[lang] : c.unlockBtn[lang]}</span>
            </button>
          </form>
        </section>
      )}

      {/* Unlocked CRM Workspace */}
      {payload && (
        <div className="mt-8 space-y-6" data-testid="crm-unlocked-workspace">
          {/* Sub-view Switcher: Contactos / Propiedades */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1F2A44]/12 bg-white p-3.5 sm:px-5">
            <div
              role="tablist"
              aria-label={lang === 'es' ? 'Secciones del CRM' : 'CRM sections'}
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'contacts'}
                data-testid="crm-tab-contacts"
                onClick={() => {
                  setReturnToProperty(null);
                  setSubTab('contacts');
                }}
                className={`inline-flex min-h-[46px] items-center gap-2 rounded-full border px-5 py-2 text-base font-bold ${
                  subTab === 'contacts'
                    ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                    : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>{c.tabContacts[lang]}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    subTab === 'contacts'
                      ? 'bg-[#F7F3EC] text-[#1F2A44]'
                      : 'bg-[#1F2A44]/10 text-[#1F2A44]'
                  }`}
                >
                  {payload.contacts.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'properties'}
                data-testid="crm-tab-properties"
                onClick={() => {
                  setReturnToProperty(null);
                  setSubTab('properties');
                }}
                className={`inline-flex min-h-[46px] items-center gap-2 rounded-full border px-5 py-2 text-base font-bold ${
                  subTab === 'properties'
                    ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                    : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                }`}
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                <span>{c.tabProperties[lang]}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    subTab === 'properties'
                      ? 'bg-[#F7F3EC] text-[#1F2A44]'
                      : 'bg-[#1F2A44]/10 text-[#1F2A44]'
                  }`}
                >
                  {payload.properties.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}
                </span>
              </button>
            </div>

            {payload.generatedAt && (
              <span className="text-xs font-semibold text-[#5C5752]">
                {c.updatedLabel[lang]}: {formatShortDate(payload.generatedAt, lang)}
              </span>
            )}
          </div>

          {subTab === 'contacts' ? (
            <CrmContactsPanel
              lang={lang}
              contacts={payload.contacts}
              propertiesByOwner={propertiesByOwner}
              selectedContactId={selectedContactId}
              onSelectContact={setSelectedContactId}
              onOpenProperty={handleOpenPropertyFromContact}
              returnToPropertyLabel={returnToProperty?.label ?? null}
              onReturnToProperty={handleReturnToProperty}
            />
          ) : (
            <CrmPropertiesPanel
              lang={lang}
              properties={payload.properties}
              contactsById={contactsById}
              selectedPropertyId={selectedPropertyId}
              onSelectProperty={setSelectedPropertyId}
              onOpenOwnerContact={handleOpenOwnerContact}
            />
          )}
        </div>
      )}
    </div>
  );
}
