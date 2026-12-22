import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Filter,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Tag,
  User,
  X,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import { getZoneLabel, SAN_PEDRO_ZONES } from '../data/sanPedroZones';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatCurrency,
  formatPhoneDisplay,
  formatShortDate,
  normalizeSearchText,
} from '../lib/crmVault';
import type { CrmContact, CrmProperty, MarketingConsent } from '../types/crm';
import { CopyPromptButton } from './CopyPromptButton';

interface CrmContactsPanelProps {
  lang: Lang;
  contacts: CrmContact[];
  propertiesByOwner: Map<string, CrmProperty[]>;
  selectedContactId: string | null;
  onSelectContact: (id: string | null) => void;
  onOpenProperty: (propertyId: string) => void;
  returnToPropertyLabel: string | null;
  onReturnToProperty: () => void;
}

const PAGE_SIZE = 50;

const COPY = {
  searchPlaceholder: {
    es: 'Buscar por nombre, teléfono, correo o etiqueta…',
    en: 'Search by name, phone, email, or tag…',
  },
  searchLabel: { es: 'Buscar contactos', en: 'Search contacts' },
  zoneFilter: { es: 'Zona', en: 'Zone' },
  allZones: { es: 'Todas las zonas', en: 'All zones' },
  noZone: { es: 'Sin zona asignada', en: 'No zone assigned' },
  labelFilter: { es: 'Tipo / Etiqueta', en: 'Type / Label' },
  allLabels: { es: 'Todos los tipos', en: 'All types' },
  consentFilter: { es: 'Consentimiento', en: 'Consent' },
  allConsents: { es: 'Todo consentimiento', en: 'All consent states' },
  hasEmail: { es: 'Con correo', en: 'Has email' },
  hasPhone: { es: 'Con teléfono', en: 'Has phone' },
  clearFilters: { es: 'Limpiar filtros', en: 'Clear filters' },
  showingPrefix: { es: 'Mostrando', en: 'Showing' },
  ofWord: { es: 'de', en: 'of' },
  contactsWord: { es: 'contactos', en: 'contacts' },
  loadMore: { es: 'Mostrar 50 más', en: 'Show 50 more' },
  emptyVaultTitle: {
    es: 'Tu bóveda de contactos está lista',
    en: 'Your contacts vault is ready',
  },
  emptyVaultBody: {
    es: 'Aún no hay contactos importados en tu base local. En cuanto importemos tu lista (CSV, Excel o vCard), aparecerán aquí cifrados de forma privada.',
    en: 'No contacts have been imported into your local database yet. As soon as we import your list (CSV, Excel, or vCard), they will appear here privately encrypted.',
  },
  emptySearch: {
    es: 'Ningún contacto coincide con tu búsqueda o filtros actuales.',
    en: 'No contacts match your current search or filters.',
  },
  selectHint: {
    es: 'Selecciona un contacto de la lista para ver su ficha completa, teléfono, WhatsApp y notas.',
    en: 'Select any contact from the list to view their full profile, phone, WhatsApp, and notes.',
  },
  backToList: { es: 'Volver a la lista', en: 'Back to list' },
  backToProperty: { es: 'Volver a la propiedad', en: 'Back to property' },
  copyPhone: { es: 'Copiar teléfono', en: 'Copy phone' },
  copiedPhone: { es: 'Teléfono copiado', en: 'Phone copied' },
  callBtn: { es: 'Llamar', en: 'Call' },
  whatsappBtn: { es: 'WhatsApp', en: 'WhatsApp' },
  phonesHeading: { es: 'Teléfonos', en: 'Phones' },
  emailsHeading: { es: 'Correos electrónicos', en: 'Emails' },
  detailsHeading: { es: 'Ficha del contacto', en: 'Contact details' },
  birthday: { es: 'Cumpleaños', en: 'Birthday' },
  address: { es: 'Dirección', en: 'Address' },
  colony: { es: 'Colonia', en: 'Neighborhood / Colony' },
  zone: { es: 'Zona (mapa San Pedro)', en: 'Zone (San Pedro map)' },
  cityState: { es: 'Ciudad / C.P.', en: 'City / Postal code' },
  label: { es: 'Tipo / Etiqueta', en: 'Type / Label' },
  source: { es: 'Fuente', en: 'Source' },
  lastContacted: { es: 'Último contacto', en: 'Last contacted' },
  consent: { es: 'Consentimiento de marketing', en: 'Marketing consent' },
  dates: { es: 'Fechas de registro', en: 'Record dates' },
  created: { es: 'Creado', en: 'Created' },
  updated: { es: 'Actualizado', en: 'Updated' },
  tagsHeading: { es: 'Etiquetas', en: 'Tags' },
  notesHeading: { es: 'Notas', en: 'Notes' },
  noNotes: { es: 'Sin notas registradas.', en: 'No notes recorded.' },
  linkedPropertiesHeading: { es: 'Propiedades vinculadas', en: 'Linked properties' },
  rawHeading: {
    es: 'Datos originales del archivo importado',
    en: 'Original imported file fields',
  },
  editPromptBtn: {
    es: 'Pedir cambio por Telegram',
    en: 'Ask to update on Telegram',
  },
  doNotContactBadge: {
    es: 'No contactar (baja)',
    en: 'Do not contact',
  },
  consentLabels: {
    granted: { es: 'Autorizado', en: 'Granted' },
    denied: { es: 'No autorizado', en: 'Denied' },
    revoked: { es: 'Baja / revocado', en: 'Revoked' },
    unknown: { es: 'Sin confirmar', en: 'Unconfirmed' },
  } as Record<MarketingConsent, { es: string; en: string }>,
} as const;

function consentBadgeClass(consent: MarketingConsent, dnc: boolean): string {
  if (dnc || consent === 'revoked') {
    return 'border-[#9B2C2C]/35 bg-[#FDF2F2] text-[#7F1D1D]';
  }
  if (consent === 'granted') {
    return 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]';
  }
  if (consent === 'denied') {
    return 'border-[#1F2A44]/25 bg-white text-[#5C5752]';
  }
  return 'border-[#A88B5C]/70 bg-[#F0E8DA] text-[#1F2A44]';
}

interface IndexedContact {
  contact: CrmContact;
  searchBlob: string;
  phoneDigits: string;
}

export function CrmContactsPanel({
  lang,
  contacts,
  propertiesByOwner,
  selectedContactId,
  onSelectContact,
  onOpenProperty,
  returnToPropertyLabel,
  onReturnToProperty,
}: CrmContactsPanelProps) {
  const [query, setQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [consentFilter, setConsentFilter] = useState<string>('all');
  const [onlyWithEmail, setOnlyWithEmail] = useState(false);
  const [onlyWithPhone, setOnlyWithPhone] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  // Pre-build search index once per decrypted dataset (handles 10,000+ rows in <5ms)
  const indexed = useMemo<IndexedContact[]>(() => {
    return contacts.map((c) => {
      const textParts = [
        c.fullName,
        c.phones.join(' '),
        c.emails.join(' '),
        c.tags.join(' '),
        c.label ?? '',
        c.colony ?? '',
        c.address ?? '',
        c.notes ?? '',
      ];
      const digits = c.phones.map((p) => p.replace(/\D/g, '')).join(' ');
      return {
        contact: c,
        searchBlob: normalizeSearchText(textParts.join(' ')),
        phoneDigits: digits,
      };
    });
  }, [contacts]);

  const availableLabels = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      if (c.label) set.add(c.label);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, lang === 'es' ? 'es' : 'en'));
  }, [contacts, lang]);

  const filtered = useMemo(() => {
    const qNorm = normalizeSearchText(query);
    const qDigits = query.replace(/\D/g, '');
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];

    return indexed.filter(({ contact: c, searchBlob, phoneDigits }) => {
      if (zoneFilter === 'none') {
        if (c.zone !== null) return false;
      } else if (zoneFilter !== 'all') {
        if (c.zone !== Number(zoneFilter)) return false;
      }

      if (labelFilter !== 'all' && c.label !== labelFilter) {
        return false;
      }

      if (consentFilter !== 'all' && c.marketingConsent !== consentFilter) {
        return false;
      }

      if (onlyWithEmail && c.emails.length === 0) {
        return false;
      }

      if (onlyWithPhone && c.phones.length === 0) {
        return false;
      }

      if (tokens.length > 0) {
        const allTextMatch = tokens.every((tok) => searchBlob.includes(tok));
        const digitMatch = qDigits.length >= 3 && phoneDigits.includes(qDigits);
        if (!allTextMatch && !digitMatch) return false;
      }

      return true;
    });
  }, [indexed, query, zoneFilter, labelFilter, consentFilter, onlyWithEmail, onlyWithPhone]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, zoneFilter, labelFilter, consentFilter, onlyWithEmail, onlyWithPhone]);

  useEffect(() => {
    setShowRaw(false);
  }, [selectedContactId]);

  const selectedContact = useMemo(() => {
    if (!selectedContactId) return null;
    return contacts.find((c) => c.id === selectedContactId) ?? null;
  }, [contacts, selectedContactId]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    zoneFilter !== 'all' ||
    labelFilter !== 'all' ||
    consentFilter !== 'all' ||
    onlyWithEmail ||
    onlyWithPhone;

  const clearAllFilters = () => {
    setQuery('');
    setZoneFilter('all');
    setLabelFilter('all');
    setConsentFilter('all');
    setOnlyWithEmail(false);
    setOnlyWithPhone(false);
  };

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const c = COPY;
  const visibleSlice = filtered.slice(0, visibleCount);
  const linkedProps = selectedContact ? propertiesByOwner.get(selectedContact.id) ?? [] : [];
  const rawEntries = selectedContact ? Object.entries(selectedContact.raw) : [];

  if (contacts.length === 0) {
    return (
      <section
        data-testid="crm-contacts-empty"
        className="ce-card rounded-3xl p-8 text-center sm:p-12"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A88B5C]/50 bg-[#F7F3EC] text-[#1F2A44]">
          <User className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-2xl font-bold text-[#1F2A44]">{c.emptyVaultTitle[lang]}</h2>
        <p className="mx-auto mt-2 max-w-xl text-base leading-relaxed text-[#5C5752]">
          {c.emptyVaultBody[lang]}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Return-to-property breadcrumb if tapped from a property */}
      {returnToPropertyLabel && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#A88B5C]/60 bg-[#F0E8DA] px-4 py-3">
          <p className="text-sm font-semibold text-[#1F2A44]">
            {lang === 'es'
              ? `Propietario vinculado desde: ${returnToPropertyLabel}`
              : `Owner linked from: ${returnToPropertyLabel}`}
          </p>
          <button
            type="button"
            onClick={onReturnToProperty}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1F2A44] px-4 py-1.5 text-xs font-bold text-[#F7F3EC] hover:bg-[#161F33]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{c.backToProperty[lang]}</span>
          </button>
        </div>
      )}

      {/* Search & Filters Card */}
      <section
        aria-label={c.searchLabel[lang]}
        className="ce-card rounded-3xl p-5 sm:p-6"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#5C5752]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={c.searchPlaceholder[lang]}
            aria-label={c.searchLabel[lang]}
            data-testid="crm-contacts-search"
            className="min-h-[52px] w-full rounded-2xl border border-[#1F2A44]/20 bg-[#F7F3EC] py-3 pr-11 pl-12 text-base font-medium text-[#1F2A44] placeholder:text-[#5C5752]/80 focus:border-[#1F2A44] focus:bg-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={lang === 'es' ? 'Borrar búsqueda' : 'Clear search'}
              className="absolute top-1/2 right-3 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#E6D9C6]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.zoneFilter[lang]}
            </span>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              data-testid="crm-filter-zone"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3.5 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allZones[lang]}</option>
              <option value="none">{c.noZone[lang]}</option>
              {SAN_PEDRO_ZONES.map((z) => (
                <option key={z.zone} value={String(z.zone)}>
                  {z.label[lang]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.labelFilter[lang]}
            </span>
            <select
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              data-testid="crm-filter-label"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3.5 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allLabels[lang]}</option>
              {availableLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.consentFilter[lang]}
            </span>
            <select
              value={consentFilter}
              onChange={(e) => setConsentFilter(e.target.value)}
              data-testid="crm-filter-consent"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3.5 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allConsents[lang]}</option>
              <option value="granted">{c.consentLabels.granted[lang]}</option>
              <option value="unknown">{c.consentLabels.unknown[lang]}</option>
              <option value="denied">{c.consentLabels.denied[lang]}</option>
              <option value="revoked">{c.consentLabels.revoked[lang]}</option>
            </select>
          </label>
        </div>

        {/* Toggle pills + Result count */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2A44]/10 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={onlyWithPhone}
              data-testid="crm-filter-has-phone"
              onClick={() => setOnlyWithPhone((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold ${
                onlyWithPhone
                  ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                  : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
              }`}
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              <span>{c.hasPhone[lang]}</span>
            </button>

            <button
              type="button"
              aria-pressed={onlyWithEmail}
              data-testid="crm-filter-has-email"
              onClick={() => setOnlyWithEmail((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold ${
                onlyWithEmail
                  ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                  : 'border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
              }`}
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>{c.hasEmail[lang]}</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                data-testid="crm-contacts-clear-filters"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#A88B5C]/70 bg-white px-4 py-1.5 text-sm font-bold text-[#1F2A44] hover:bg-[#F0E8DA]"
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{c.clearFilters[lang]}</span>
              </button>
            )}
          </div>

          <p data-testid="crm-contacts-count" className="text-sm font-semibold text-[#5C5752]">
            {c.showingPrefix[lang]} {visibleSlice.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}{' '}
            {c.ofWord[lang]} {filtered.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')}{' '}
            {c.contactsWord[lang]}
          </p>
        </div>
      </section>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.15fr] lg:items-start">
        {/* Contacts List (hidden on mobile when a detail is open) */}
        <section
          aria-label={lang === 'es' ? 'Resultados de contactos' : 'Contact results'}
          className={`min-w-0 space-y-3 ${selectedContact ? 'hidden lg:block' : 'block'}`}
        >
          {filtered.length === 0 ? (
            <div className="ce-card rounded-2xl p-6 text-base text-[#5C5752]">
              {c.emptySearch[lang]}
            </div>
          ) : (
            <>
              <ul className="space-y-2.5" data-testid="crm-contacts-list">
                {visibleSlice.map(({ contact }) => {
                  const isSelected = contact.id === selectedContactId;
                  return (
                    <li key={contact.id}>
                      <button
                        type="button"
                        data-testid={`crm-contact-row-${contact.id}`}
                        onClick={() => onSelectContact(contact.id)}
                        className={`w-full rounded-2xl border p-4 text-left sm:p-5 ${
                          isSelected
                            ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC] shadow-md'
                            : 'ce-card ce-card-interactive text-[#2E2A27]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <p
                              className={`truncate text-lg font-bold ${
                                isSelected ? 'text-[#F7F3EC]' : 'text-[#1F2A44]'
                              }`}
                            >
                              {contact.fullName}
                            </p>
                            <p
                              className={`text-sm font-semibold ${
                                isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                              }`}
                            >
                              {contact.primaryPhone
                                ? formatPhoneDisplay(contact.primaryPhone)
                                : contact.primaryEmail ?? '—'}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            {contact.label && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  isSelected
                                    ? 'bg-[#F7F3EC] text-[#1F2A44]'
                                    : 'bg-[#F0E8DA] text-[#1F2A44]'
                                }`}
                              >
                                {contact.label}
                              </span>
                            )}
                            {contact.zone !== null && (
                              <span
                                className={`text-xs font-semibold ${
                                  isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                                }`}
                              >
                                {getZoneLabel(contact.zone, lang, true)}
                              </span>
                            )}
                          </div>
                        </div>

                        {contact.tags.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {contact.tags.slice(0, 4).map((tag) => (
                              <span
                                key={tag}
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                  isSelected
                                    ? 'border-white/25 bg-white/12 text-[#F7F3EC]'
                                    : 'border-[#1F2A44]/15 bg-[#F7F3EC] text-[#2E2A27]'
                                }`}
                              >
                                {tag}
                              </span>
                            ))}
                            {contact.tags.length > 4 && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                                }`}
                              >
                                +{contact.tags.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>

              {visibleSlice.length < filtered.length && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    data-testid="crm-contacts-load-more"
                    className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-[#1F2A44]/25 bg-white px-6 py-2.5 text-sm font-bold text-[#1F2A44] hover:bg-[#F0E8DA]"
                  >
                    {c.loadMore[lang]} ({filtered.length - visibleSlice.length}{' '}
                    {lang === 'es' ? 'restantes' : 'remaining'})
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Contact Detail Card */}
        <section
          aria-label={c.detailsHeading[lang]}
          className={`min-w-0 lg:sticky lg:top-24 ${selectedContact ? 'block' : 'hidden lg:block'}`}
        >
          {!selectedContact ? (
            <div className="ce-card rounded-3xl p-8 text-center text-base text-[#5C5752]">
              <User className="mx-auto h-10 w-10 text-[#A88B5C]" aria-hidden="true" />
              <p className="mt-3">{c.selectHint[lang]}</p>
            </div>
          ) : (
            <article
              data-testid="crm-contact-detail"
              className="ce-card rounded-3xl p-6 sm:p-8"
            >
              {/* Mobile back button */}
              <button
                type="button"
                onClick={() => onSelectContact(null)}
                data-testid="crm-contact-back-mobile"
                className="mb-4 inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-4 py-1.5 text-sm font-bold text-[#1F2A44] lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{c.backToList[lang]}</span>
              </button>

              {/* Header */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedContact.label && (
                    <span className="rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-bold text-[#F7F3EC]">
                      {selectedContact.label}
                    </span>
                  )}
                  {selectedContact.zone !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#A88B5C]/70 bg-[#F0E8DA] px-3 py-1 text-xs font-bold text-[#1F2A44]">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{getZoneLabel(selectedContact.zone, lang)}</span>
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${consentBadgeClass(
                      selectedContact.marketingConsent,
                      selectedContact.doNotContact,
                    )}`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {selectedContact.doNotContact
                        ? c.doNotContactBadge[lang]
                        : c.consentLabels[selectedContact.marketingConsent][lang]}
                    </span>
                  </span>
                </div>

                <h2 className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl">
                  {selectedContact.fullName}
                </h2>
              </div>

              {/* Primary Phone Actions: Copy, Call, WhatsApp */}
              {selectedContact.primaryPhone && (
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    data-testid="crm-btn-copy-phone"
                    onClick={() => handleCopy(selectedContact.primaryPhone!, 'primary-phone')}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[#1F2A44]/25 bg-[#F7F3EC] px-4 py-2.5 text-sm font-bold text-[#1F2A44] hover:bg-[#E6D9C6] sm:flex-initial"
                  >
                    {copiedKey === 'primary-phone' ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>{c.copiedPhone[lang]}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>{c.copyPhone[lang]}</span>
                      </>
                    )}
                  </button>

                  <a
                    href={buildTelUrl(selectedContact.primaryPhone)}
                    data-testid="crm-btn-call"
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1F2A44] px-5 py-2.5 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33] sm:flex-initial"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>{c.callBtn[lang]}</span>
                  </a>

                  <a
                    href={buildWhatsAppUrl(selectedContact.primaryPhone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="crm-btn-whatsapp"
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[#1E6B47] bg-[#1E6B47] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#165538] sm:flex-initial"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{c.whatsappBtn[lang]}</span>
                  </a>
                </div>
              )}

              <div className="ce-hairline my-5" aria-hidden="true" />

              {/* Phones & Emails */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-4">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.phonesHeading[lang]}
                  </p>
                  {selectedContact.phones.length === 0 ? (
                    <p className="mt-1.5 text-sm text-[#5C5752]">—</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {selectedContact.phones.map((phone, idx) => (
                        <li key={phone} className="flex items-center justify-between gap-2">
                          <span className="text-base font-bold text-[#1F2A44]">
                            {formatPhoneDisplay(phone)}
                          </span>
                          {idx > 0 && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopy(phone, `phone-${idx}`)}
                                className="rounded-full border border-[#1F2A44]/20 bg-white px-2.5 py-1 text-xs font-bold text-[#1F2A44] hover:bg-[#E6D9C6]"
                              >
                                {copiedKey === `phone-${idx}` ? 'OK' : c.copyPhone[lang]}
                              </button>
                              <a
                                href={buildWhatsAppUrl(phone)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-full bg-[#1E6B47] px-2.5 py-1 text-xs font-bold text-white"
                              >
                                WA
                              </a>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-4">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.emailsHeading[lang]}
                  </p>
                  {selectedContact.emails.length === 0 ? (
                    <p className="mt-1.5 text-sm text-[#5C5752]">—</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {selectedContact.emails.map((email) => (
                        <li key={email}>
                          <a
                            href={`mailto:${email}`}
                            className="break-all text-sm font-semibold text-[#1F2A44] underline decoration-[#A88B5C] underline-offset-2 hover:opacity-80"
                          >
                            {email}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* All Canonical Fields */}
              <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.birthday[lang]}
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#2E2A27]">
                    <Calendar className="h-4 w-4 text-[#A88B5C]" aria-hidden="true" />
                    <span>{formatShortDate(selectedContact.birthday, lang)}</span>
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.zone[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {getZoneLabel(selectedContact.zone, lang)}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.colony[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {selectedContact.colony ?? '—'}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.cityState[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {[selectedContact.city, selectedContact.state, selectedContact.zip, selectedContact.country]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5 sm:col-span-2">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.address[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {selectedContact.address ?? '—'}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.source[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {selectedContact.source ?? '—'}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.lastContacted[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {formatShortDate(selectedContact.lastContacted, lang)}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.consent[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#2E2A27]">
                    {c.consentLabels[selectedContact.marketingConsent][lang]}
                    {selectedContact.consentSource ? ` · ${selectedContact.consentSource}` : ''}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.dates[lang]}
                  </dt>
                  <dd className="mt-1 text-xs font-medium text-[#5C5752]">
                    {c.created[lang]}: {formatShortDate(selectedContact.createdAt, lang)} ·{' '}
                    {c.updated[lang]}: {formatShortDate(selectedContact.updatedAt, lang)}
                  </dd>
                </div>
              </dl>

              {/* Tags */}
              {selectedContact.tags.length > 0 && (
                <div className="mt-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{c.tagsHeading[lang]}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedContact.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-3 py-1 text-xs font-bold text-[#1F2A44]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Notes */}
              <div className="mt-5 rounded-2xl border border-[#A88B5C]/45 bg-[#F7F3EC] p-4">
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {c.notesHeading[lang]}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-[#2E2A27]">
                  {selectedContact.notes ?? c.noNotes[lang]}
                </p>
              </div>

              {/* Linked Properties */}
              {linkedProps.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {c.linkedPropertiesHeading[lang]} ({linkedProps.length})
                    </span>
                  </p>
                  <div className="space-y-2">
                    {linkedProps.map((prop) => (
                      <button
                        key={prop.id}
                        type="button"
                        onClick={() => onOpenProperty(prop.id)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#1F2A44]/18 bg-white p-3.5 text-left hover:bg-[#F0E8DA]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#1F2A44]">
                            {prop.title ??
                              prop.address ??
                              (lang === 'es' ? 'Dirección por verificar' : 'Address to verify')}
                          </p>
                          <p className="text-xs text-[#5C5752]">
                            {prop.colony ?? getZoneLabel(prop.zone, lang, true)} ·{' '}
                            {formatCurrency(prop.price, prop.currency, lang)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-bold text-[#F7F3EC]">
                          {lang === 'es' ? 'Ver' : 'View'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Lossless Original Export Fields (Collapsible) */}
              {rawEntries.length > 0 && (
                <div className="mt-5 rounded-2xl border border-[#1F2A44]/12 bg-white">
                  <button
                    type="button"
                    onClick={() => setShowRaw((v) => !v)}
                    aria-expanded={showRaw}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold tracking-wider text-[#5C5752] uppercase hover:bg-[#F7F3EC]"
                  >
                    <span>
                      {c.rawHeading[lang]} ({rawEntries.length})
                    </span>
                    {showRaw ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  {showRaw && (
                    <dl className="grid gap-2 border-t border-[#1F2A44]/10 p-4 sm:grid-cols-2">
                      {rawEntries.map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-[#F7F3EC] p-2.5">
                          <dt className="text-[11px] font-bold text-[#5C5752]">{k}</dt>
                          <dd className="mt-0.5 break-words text-xs font-medium text-[#2E2A27]">
                            {typeof v === 'string' ? v : JSON.stringify(v)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}

              {/* Telegram Edit Prompt */}
              <div className="mt-6 border-t border-[#1F2A44]/10 pt-5">
                <CopyPromptButton
                  text={
                    lang === 'es'
                      ? `Actualiza en mi CRM el contacto «${selectedContact.fullName}» (ID ${selectedContact.id}): `
                      : `Update contact "${selectedContact.fullName}" (ID ${selectedContact.id}) in my CRM: `
                  }
                  lang={lang}
                  label={c.editPromptBtn[lang]}
                />
              </div>
            </article>
          )}
        </section>
      </div>
    </div>
  );
}
