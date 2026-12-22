import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bath,
  BedDouble,
  Building2,
  Car,
  Check,
  Copy,
  ExternalLink,
  Filter,
  History,
  Home,
  Image as ImageIcon,
  MapPin,
  Maximize2,
  MessageCircle,
  Search,
  Share2,
  User,
  X,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import { getZoneLabel, SAN_PEDRO_ZONES } from '../data/sanPedroZones';
import {
  formatCurrency,
  formatPhoneDisplay,
  formatShortDate,
  isSafeHttpUrl,
  normalizeSearchText,
} from '../lib/crmVault';
import { buildWhatsAppShareUrl, formatPropertyShareText } from '../lib/propertyShare';
import type {
  CrmContact,
  CrmProperty,
  PropertyOperation,
  PropertyStatus,
  PropertyType,
} from '../types/crm';
import { CopyPromptButton } from './CopyPromptButton';

interface CrmPropertiesPanelProps {
  lang: Lang;
  properties: CrmProperty[];
  contactsById: Map<string, CrmContact>;
  selectedPropertyId: string | null;
  onSelectProperty: (id: string | null) => void;
  onOpenOwnerContact: (contactId: string, propertyTitle: string) => void;
}

const ALL_STATUSES: PropertyStatus[] = [
  'borrador',
  'disponible',
  'en_negociacion',
  'vendida',
  'rentada',
  'pausada',
];

async function copyShareTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below.
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const COPY = {
  searchPlaceholder: {
    es: 'Buscar por dirección, colonia o descripción…',
    en: 'Search by address, neighborhood, or description…',
  },
  searchLabel: { es: 'Buscar propiedades', en: 'Search properties' },
  statsByStatus: { es: 'Resumen por estado', en: 'Totals by status' },
  statsByZone: { es: 'Por zona de San Pedro', en: 'By San Pedro zone' },
  zoneFilter: { es: 'Zona', en: 'Zone' },
  allZones: { es: 'Todas las zonas', en: 'All zones' },
  operationFilter: { es: 'Operación', en: 'Operation' },
  allOperations: { es: 'Venta y renta', en: 'Sale & Rent' },
  statusFilter: { es: 'Estado', en: 'Status' },
  allStatuses: { es: 'Todos los estados', en: 'All statuses' },
  currencyFilter: { es: 'Moneda', en: 'Currency' },
  allCurrencies: { es: 'MXN y USD', en: 'MXN & USD' },
  minPrice: { es: 'Precio mínimo', en: 'Min price' },
  maxPrice: { es: 'Precio máximo', en: 'Max price' },
  clearFilters: { es: 'Limpiar filtros', en: 'Clear filters' },
  showingPrefix: { es: 'Mostrando', en: 'Showing' },
  ofWord: { es: 'de', en: 'of' },
  propertiesWord: { es: 'propiedades', en: 'properties' },
  emptySeedTitle: {
    es: 'Tu inventario de propiedades está listo',
    en: 'Your properties catalog is ready',
  },
  emptySeedBody: {
    es: 'Esta sección arranca vacía a propósito (nunca inventamos propiedades ni precios). Cuando quieras dar de alta una propiedad real, mándale los datos por texto o nota de voz a tu asistente en Telegram.',
    en: 'This section starts empty on purpose (we never invent listings or prices). Whenever you want to add a real property, send the details by text or voice note to your assistant on Telegram.',
  },
  emptySeedPrompt: {
    es: 'Da de alta una propiedad en mi CRM: casa en venta en Zona 6 (Fuentes del Valle), te dicto el precio, medidas y propietario.',
    en: 'Add a property to my CRM: house for sale in Zone 6 (Fuentes del Valle), sending you price, measurements, and owner.',
  },
  emptyFiltered: {
    es: 'Ninguna propiedad coincide con los filtros seleccionados.',
    en: 'No properties match the selected filters.',
  },
  selectHint: {
    es: 'Selecciona una propiedad para ver su ficha completa, propietario vinculado, historial de precios y bitácora.',
    en: 'Select any property to view its full sheet, linked owner, price history, and activity log.',
  },
  backToList: { es: 'Volver a propiedades', en: 'Back to properties' },
  toVerify: { es: 'Por verificar', en: 'To verify' },
  addressToVerify: { es: 'Dirección por verificar', en: 'Address to verify' },
  shareWhatsAppBtn: { es: 'Compartir por WhatsApp', en: 'Share on WhatsApp' },
  copyCardBtn: { es: 'Copiar ficha', en: 'Copy card' },
  copiedCardBtn: { es: 'Ficha copiada', en: 'Card copied' },
  moreShareBtn: { es: 'Más opciones', en: 'More options' },
  shareSectionLabel: { es: 'Compartir ficha de propiedad', en: 'Share property card' },
  ownerHeading: { es: 'Propietario', en: 'Owner' },
  openOwnerBtn: { es: 'Abrir ficha del contacto', en: 'Open contact profile' },
  ownerUnlinkedNote: {
    es: 'Registrado solo por nombre (sin contacto vinculado en CRM)',
    en: 'Recorded by name only (no linked CRM contact)',
  },
  noOwner: { es: 'Propietario por verificar.', en: 'Owner to verify.' },
  referenceLabel: { es: 'Referencia', en: 'Reference' },
  specsHeading: { es: 'Características', en: 'Specifications' },
  landM2: { es: 'Terreno', en: 'Lot size' },
  buildM2: { es: 'Construcción', en: 'Construction' },
  bedrooms: { es: 'Recámaras', en: 'Bedrooms' },
  bathrooms: { es: 'Baños', en: 'Bathrooms' },
  parking: { es: 'Estacionamientos', en: 'Parking' },
  age: { es: 'Antigüedad', en: 'Age' },
  ageNew: { es: 'Nueva / preventa', en: 'New / pre-sale' },
  yearsWord: { es: 'años', en: 'years' },
  maintenance: { es: 'Mantenimiento', en: 'HOA / Maintenance' },
  datesHeading: { es: 'Fechas', en: 'Dates' },
  listedAt: { es: 'Alta', en: 'Listed' },
  closedAt: { es: 'Cierre', en: 'Closed' },
  updatedAt: { es: 'Actualizada', en: 'Updated' },
  descriptionHeading: { es: 'Descripción', en: 'Description' },
  photosHeading: { es: 'Enlaces de fotos', en: 'Photo links' },
  priceHistoryHeading: { es: 'Historial de precio', en: 'Price history' },
  notesHeading: { es: 'Notas', en: 'Notes' },
  activityHeading: { es: 'Bitácora de actividad', en: 'Activity log' },
  editPromptBtn: {
    es: 'Pedir cambio por Telegram',
    en: 'Ask to update on Telegram',
  },
  typeLabels: {
    casa: { es: 'Casa', en: 'House' },
    departamento: { es: 'Departamento', en: 'Apartment' },
    terreno: { es: 'Terreno', en: 'Land / Lot' },
    oficina: { es: 'Oficina', en: 'Office' },
    bodega: { es: 'Bodega', en: 'Warehouse' },
  } as Record<PropertyType, { es: string; en: string }>,
  operationLabels: {
    venta: { es: 'Venta', en: 'For Sale' },
    renta: { es: 'Renta', en: 'For Rent' },
  } as Record<PropertyOperation, { es: string; en: string }>,
  statusLabels: {
    borrador: { es: 'Borrador (por verificar)', en: 'Draft (to verify)' },
    disponible: { es: 'Disponible', en: 'Available' },
    en_negociacion: { es: 'En negociación', en: 'In negotiation' },
    vendida: { es: 'Vendida', en: 'Sold' },
    rentada: { es: 'Rentada', en: 'Rented' },
    pausada: { es: 'Pausada', en: 'Paused' },
  } as Record<PropertyStatus, { es: string; en: string }>,
} as const;

function statusBadgeClasses(status: PropertyStatus): string {
  switch (status) {
    case 'borrador':
      return 'border-[#A88B5C] bg-[#FDF8EC] text-[#7A5B22]';
    case 'disponible':
      return 'border-[#1E6B47]/40 bg-[#EDF7F1] text-[#14532D]';
    case 'en_negociacion':
      return 'border-[#A88B5C] bg-[#F0E8DA] text-[#1F2A44]';
    case 'vendida':
    case 'rentada':
      return 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]';
    case 'pausada':
      return 'border-[#1F2A44]/20 bg-white text-[#5C5752]';
  }
}

export function CrmPropertiesPanel({
  lang,
  properties,
  contactsById,
  selectedPropertyId,
  onSelectProperty,
  onOpenOwnerContact,
}: CrmPropertiesPanelProps) {
  const [query, setQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [operationFilter, setOperationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currencyFilter, setCurrencyFilter] = useState<string>('all');
  const [minPriceStr, setMinPriceStr] = useState('');
  const [maxPriceStr, setMaxPriceStr] = useState('');
  const [copiedCard, setCopiedCard] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    setCopiedCard(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [selectedPropertyId, lang]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const statusCounts = useMemo(() => {
    const counts: Record<PropertyStatus, number> = {
      borrador: 0,
      disponible: 0,
      en_negociacion: 0,
      vendida: 0,
      rentada: 0,
      pausada: 0,
    };
    for (const p of properties) {
      counts[p.status] += 1;
    }
    return counts;
  }, [properties]);

  const zoneCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of properties) {
      if (p.zone !== null) {
        map.set(p.zone, (map.get(p.zone) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [properties]);

  const filtered = useMemo(() => {
    const qNorm = normalizeSearchText(query);
    const minVal = minPriceStr.trim() ? Number(minPriceStr.replace(/[^\d.]/g, '')) : null;
    const maxVal = maxPriceStr.trim() ? Number(maxPriceStr.replace(/[^\d.]/g, '')) : null;

    return properties.filter((p) => {
      if (zoneFilter !== 'all' && p.zone !== Number(zoneFilter)) return false;
      if (operationFilter !== 'all' && p.operation !== operationFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (currencyFilter !== 'all' && p.currency !== currencyFilter) return false;
      if (minVal !== null && Number.isFinite(minVal)) {
        if (p.price === null || p.price < minVal) return false;
      }
      if (maxVal !== null && Number.isFinite(maxVal)) {
        if (p.price === null || p.price > maxVal) return false;
      }
      if (qNorm) {
        const blob = normalizeSearchText(
          [
            p.title ?? '',
            p.address ?? '',
            p.colony ?? '',
            p.description ?? '',
            p.notes ?? '',
            p.referenceId ?? '',
            p.ownerName ?? '',
            p.id,
          ].join(' '),
        );
        if (!blob.includes(qNorm)) return false;
      }
      return true;
    });
  }, [properties, query, zoneFilter, operationFilter, statusFilter, currencyFilter, minPriceStr, maxPriceStr]);

  const selectedProperty = useMemo(() => {
    if (!selectedPropertyId) return null;
    return properties.find((p) => p.id === selectedPropertyId) ?? null;
  }, [properties, selectedPropertyId]);

  const ownerContact = selectedProperty?.ownerContactId
    ? contactsById.get(selectedProperty.ownerContactId) ?? null
    : null;

  const shareText = useMemo(() => {
    if (!selectedProperty) return '';
    return formatPropertyShareText(selectedProperty, lang);
  }, [selectedProperty, lang]);

  const whatsAppShareUrl = useMemo(() => {
    if (!selectedProperty) return '';
    return buildWhatsAppShareUrl(selectedProperty, lang);
  }, [selectedProperty, lang]);

  const handleCopyCard = async () => {
    if (!shareText) return;
    const ok = await copyShareTextToClipboard(shareText);
    if (ok) {
      setCopiedCard(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCard(false);
      }, 2400);
    }
  };

  const handleNativeShare = async () => {
    if (!selectedProperty || !shareText || !canNativeShare) return;
    try {
      await navigator.share({
        title: selectedProperty.title ?? selectedProperty.colony ?? 'Caty Erhard',
        text: shareText,
      });
    } catch {
      // User dismissed share sheet or share unavailable; ignore silently.
    }
  };

  const hasActiveFilters =
    query.trim().length > 0 ||
    zoneFilter !== 'all' ||
    operationFilter !== 'all' ||
    statusFilter !== 'all' ||
    currencyFilter !== 'all' ||
    minPriceStr.trim().length > 0 ||
    maxPriceStr.trim().length > 0;

  const clearFilters = () => {
    setQuery('');
    setZoneFilter('all');
    setOperationFilter('all');
    setStatusFilter('all');
    setCurrencyFilter('all');
    setMinPriceStr('');
    setMaxPriceStr('');
  };

  const c = COPY;

  if (properties.length === 0) {
    return (
      <section
        data-testid="crm-properties-empty"
        className="ce-card rounded-3xl p-8 text-center sm:p-12"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A88B5C]/50 bg-[#F7F3EC] text-[#1F2A44]">
          <Home className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-2xl font-bold text-[#1F2A44]">{c.emptySeedTitle[lang]}</h2>
        <p className="mx-auto mt-2 max-w-xl text-base leading-relaxed text-[#5C5752]">
          {c.emptySeedBody[lang]}
        </p>
        <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-[#1F2A44]/12 bg-[#F7F3EC] p-4 text-left">
          <p className="text-sm leading-snug text-[#2E2A27]">“{c.emptySeedPrompt[lang]}”</p>
          <div className="mt-3">
            <CopyPromptButton text={c.emptySeedPrompt[lang]} lang={lang} compact />
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Stats: Totals by Status + Zone Breakdown */}
      <section aria-label={c.statsByStatus[lang]} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {ALL_STATUSES.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                aria-pressed={active}
                data-testid={`crm-prop-stat-${st}`}
                onClick={() => setStatusFilter((prev) => (prev === st ? 'all' : st))}
                className={`rounded-2xl border p-4 text-left ${
                  active
                    ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC] shadow-md'
                    : 'ce-card ce-card-interactive text-[#1F2A44]'
                }`}
              >
                <p className="text-2xl font-bold">{statusCounts[st]}</p>
                <p
                  className={`mt-0.5 text-xs font-semibold ${
                    active ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                  }`}
                >
                  {c.statusLabels[st][lang]}
                </p>
              </button>
            );
          })}
        </div>

        {zoneCounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1F2A44]/12 bg-white px-4 py-3">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.statsByZone[lang]}:
            </span>
            {zoneCounts.map(([zoneNum, count]) => {
              const active = zoneFilter === String(zoneNum);
              return (
                <button
                  key={zoneNum}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setZoneFilter((prev) => (prev === String(zoneNum) ? 'all' : String(zoneNum)))
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                    active
                      ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                      : 'border-[#A88B5C]/60 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                  }`}
                >
                  <span>{getZoneLabel(zoneNum, lang, true)}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                      active ? 'bg-[#F7F3EC] text-[#1F2A44]' : 'bg-[#1F2A44]/10 text-[#1F2A44]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Filters Card */}
      <section aria-label={c.searchLabel[lang]} className="ce-card rounded-3xl p-5 sm:p-6">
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
            data-testid="crm-properties-search"
            className="min-h-[50px] w-full rounded-2xl border border-[#1F2A44]/20 bg-[#F7F3EC] py-3 pr-11 pl-12 text-base font-medium text-[#1F2A44] placeholder:text-[#5C5752]/80 focus:border-[#1F2A44] focus:bg-white"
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

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.zoneFilter[lang]}
            </span>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              data-testid="crm-prop-filter-zone"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allZones[lang]}</option>
              {SAN_PEDRO_ZONES.map((z) => (
                <option key={z.zone} value={String(z.zone)}>
                  {z.label[lang]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.operationFilter[lang]}
            </span>
            <select
              value={operationFilter}
              onChange={(e) => setOperationFilter(e.target.value)}
              data-testid="crm-prop-filter-operation"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allOperations[lang]}</option>
              <option value="venta">{c.operationLabels.venta[lang]}</option>
              <option value="renta">{c.operationLabels.renta[lang]}</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.statusFilter[lang]}
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              data-testid="crm-prop-filter-status"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allStatuses[lang]}</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {c.statusLabels[st][lang]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.currencyFilter[lang]}
            </span>
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            >
              <option value="all">{c.allCurrencies[lang]}</option>
              <option value="MXN">MXN</option>
              <option value="USD">USD</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.minPrice[lang]}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={minPriceStr}
              onChange={(e) => setMinPriceStr(e.target.value)}
              placeholder="0"
              data-testid="crm-prop-filter-min-price"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
              {c.maxPrice[lang]}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={maxPriceStr}
              onChange={(e) => setMaxPriceStr(e.target.value)}
              placeholder="∞"
              data-testid="crm-prop-filter-max-price"
              className="min-h-[44px] w-full rounded-xl border border-[#1F2A44]/20 bg-white px-3 py-2 text-sm font-semibold text-[#1F2A44]"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2A44]/10 pt-3">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#A88B5C]/70 bg-white px-4 py-1 text-xs font-bold text-[#1F2A44] hover:bg-[#F0E8DA]"
            >
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{c.clearFilters[lang]}</span>
            </button>
          ) : (
            <span />
          )}

          <p data-testid="crm-properties-count" className="text-sm font-semibold text-[#5C5752]">
            {c.showingPrefix[lang]} {filtered.length} {c.ofWord[lang]} {properties.length}{' '}
            {c.propertiesWord[lang]}
          </p>
        </div>
      </section>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.15fr] lg:items-start">
        {/* Property Cards */}
        <section
          aria-label={lang === 'es' ? 'Listado de propiedades' : 'Property list'}
          className={`min-w-0 space-y-3 ${selectedProperty ? 'hidden lg:block' : 'block'}`}
        >
          {filtered.length === 0 ? (
            <div className="ce-card rounded-2xl p-6 text-base text-[#5C5752]">
              {c.emptyFiltered[lang]}
            </div>
          ) : (
            <ul className="space-y-3" data-testid="crm-properties-list">
              {filtered.map((prop) => {
                const isSelected = prop.id === selectedPropertyId;
                return (
                  <li key={prop.id}>
                    <button
                      type="button"
                      data-testid={`crm-property-row-${prop.id}`}
                      onClick={() => onSelectProperty(prop.id)}
                      className={`w-full rounded-2xl border p-5 text-left ${
                        isSelected
                          ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC] shadow-md'
                          : 'ce-card ce-card-interactive text-[#2E2A27]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              isSelected
                                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                                : 'bg-[#F0E8DA] text-[#1F2A44]'
                            }`}
                          >
                            {prop.operation ? c.operationLabels[prop.operation][lang] : c.toVerify[lang]} ·{' '}
                            {prop.type ? c.typeLabels[prop.type][lang] : c.toVerify[lang]}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              isSelected
                                ? 'border-white/30 bg-white/15 text-[#F7F3EC]'
                                : statusBadgeClasses(prop.status)
                            }`}
                          >
                            {c.statusLabels[prop.status][lang]}
                          </span>
                        </div>

                        {prop.zone !== null && (
                          <span
                            className={`text-xs font-semibold ${
                              isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                            }`}
                          >
                            {getZoneLabel(prop.zone, lang, true)}
                          </span>
                        )}
                      </div>

                      <p
                        className={`mt-2.5 text-lg font-bold leading-snug ${
                          isSelected ? 'text-[#F7F3EC]' : 'text-[#1F2A44]'
                        }`}
                      >
                        {prop.title ?? prop.address ?? prop.colony ?? c.addressToVerify[lang]}
                      </p>
                      <p
                        className={`mt-0.5 text-sm ${
                          isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                        }`}
                      >
                        {prop.colony ? `${prop.colony} · ` : ''}
                        {prop.address ?? c.addressToVerify[lang]}
                      </p>

                      <p
                        className={`mt-3 text-xl font-bold ${
                          isSelected ? 'text-[#F7F3EC]' : 'text-[#1F2A44]'
                        }`}
                      >
                        {formatCurrency(prop.price, prop.currency, lang)}
                      </p>

                      <div
                        className={`mt-3 flex flex-wrap gap-3 text-xs font-semibold ${
                          isSelected ? 'text-[#E6D9C6]' : 'text-[#5C5752]'
                        }`}
                      >
                        {prop.m2Terreno !== null && <span>{prop.m2Terreno} m² T</span>}
                        {prop.m2Construccion !== null && <span>{prop.m2Construccion} m² C</span>}
                        {prop.recamaras !== null && <span>{prop.recamaras} rec.</span>}
                        {prop.banos !== null && <span>{prop.banos} baños</span>}
                        {prop.estacionamientos !== null && <span>{prop.estacionamientos} estac.</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Property Detail Card */}
        <section
          aria-label={c.specsHeading[lang]}
          className={`min-w-0 lg:sticky lg:top-24 ${selectedProperty ? 'block' : 'hidden lg:block'}`}
        >
          {!selectedProperty ? (
            <div className="ce-card rounded-3xl p-8 text-center text-base text-[#5C5752]">
              <Building2 className="mx-auto h-10 w-10 text-[#A88B5C]" aria-hidden="true" />
              <p className="mt-3">{c.selectHint[lang]}</p>
            </div>
          ) : (
            <article
              data-testid="crm-property-detail"
              className="ce-card rounded-3xl p-6 sm:p-8"
            >
              <button
                type="button"
                onClick={() => onSelectProperty(null)}
                className="mb-4 inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-4 py-1.5 text-sm font-bold text-[#1F2A44] lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{c.backToList[lang]}</span>
              </button>

              {/* Badges + Title + Price */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-bold text-[#F7F3EC]">
                    {selectedProperty.operation
                      ? c.operationLabels[selectedProperty.operation][lang]
                      : c.toVerify[lang]}{' '}
                    ·{' '}
                    {selectedProperty.type
                      ? c.typeLabels[selectedProperty.type][lang]
                      : c.toVerify[lang]}
                  </span>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${statusBadgeClasses(
                      selectedProperty.status,
                    )}`}
                  >
                    {c.statusLabels[selectedProperty.status][lang]}
                  </span>
                  {selectedProperty.zone !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#A88B5C]/70 bg-[#F0E8DA] px-3 py-1 text-xs font-bold text-[#1F2A44]">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{getZoneLabel(selectedProperty.zone, lang)}</span>
                    </span>
                  )}
                </div>

                <h2 className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl">
                  {selectedProperty.title ??
                    selectedProperty.address ??
                    selectedProperty.colony ??
                    c.addressToVerify[lang]}
                </h2>
                <p className="text-base font-medium text-[#5C5752]">
                  {selectedProperty.address ?? c.addressToVerify[lang]}
                  {selectedProperty.colony ? ` · ${selectedProperty.colony}` : ''}
                </p>
                <p className="text-2xl font-bold text-[#1F2A44] sm:text-3xl">
                  {formatCurrency(selectedProperty.price, selectedProperty.currency, lang)}
                </p>
              </div>

              {/* Share Property Actions (WhatsApp + Copy Card + Native Share) */}
              <div
                aria-label={c.shareSectionLabel[lang]}
                className="mt-5 flex flex-wrap items-center gap-2.5"
              >
                <a
                  href={whatsAppShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="crm-property-whatsapp-share"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1E6B47] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#175538] sm:flex-none"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{c.shareWhatsAppBtn[lang]}</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopyCard}
                  data-testid="crm-property-copy-card"
                  className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-bold ${
                    copiedCard
                      ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                      : 'border-[#1F2A44]/25 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                  }`}
                >
                  {copiedCard ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{copiedCard ? c.copiedCardBtn[lang] : c.copyCardBtn[lang]}</span>
                </button>

                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    data-testid="crm-property-native-share"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#A88B5C]/70 bg-white px-4 py-2.5 text-sm font-bold text-[#1F2A44] hover:bg-[#F0E8DA]"
                  >
                    <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{c.moreShareBtn[lang]}</span>
                  </button>
                )}

                <span className="sr-only" role="status" aria-live="polite">
                  {copiedCard ? c.copiedCardBtn[lang] : ''}
                </span>
              </div>

              {/* Linked Owner Contact Card (Tap-through or Unlinked Name) */}
              <div className="mt-5 rounded-2xl border border-[#A88B5C]/65 bg-[#F0E8DA] p-4">
                <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                  {c.ownerHeading[lang]}
                </p>
                {ownerContact ? (
                  <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1F2A44] text-[#F7F3EC]">
                        <User className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-base font-bold text-[#1F2A44]">{ownerContact.fullName}</p>
                        <p className="text-sm font-medium text-[#5C5752]">
                          {ownerContact.primaryPhone
                            ? formatPhoneDisplay(ownerContact.primaryPhone)
                            : ownerContact.primaryEmail ?? c.toVerify[lang]}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="crm-property-owner-link"
                      onClick={() =>
                        onOpenOwnerContact(
                          ownerContact.id,
                          selectedProperty.title ??
                            selectedProperty.address ??
                            selectedProperty.colony ??
                            selectedProperty.id,
                        )
                      }
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1F2A44] px-4 py-2 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                    >
                      <span>{c.openOwnerBtn[lang]}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : selectedProperty.ownerName || selectedProperty.ownerPhone ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-base font-bold text-[#1F2A44]">
                      {selectedProperty.ownerName ?? c.toVerify[lang]}
                    </p>
                    {selectedProperty.ownerPhone && (
                      <p className="text-sm font-medium text-[#5C5752]">
                        {formatPhoneDisplay(selectedProperty.ownerPhone)}
                      </p>
                    )}
                    <p className="text-xs text-[#5C5752]">{c.ownerUnlinkedNote[lang]}</p>
                  </div>
                ) : (
                  <p className="mt-1.5 text-sm text-[#5C5752]">{c.noOwner[lang]}</p>
                )}
              </div>

              <div className="ce-hairline my-5" aria-hidden="true" />

              {/* Specs Grid */}
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-[#5C5752] uppercase">
                    <Maximize2 className="h-3.5 w-3.5 text-[#A88B5C]" aria-hidden="true" />
                    <span>{c.landM2[lang]}</span>
                  </dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.m2Terreno !== null
                      ? `${selectedProperty.m2Terreno} m²`
                      : c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-[#5C5752] uppercase">
                    <Building2 className="h-3.5 w-3.5 text-[#A88B5C]" aria-hidden="true" />
                    <span>{c.buildM2[lang]}</span>
                  </dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.m2Construccion !== null
                      ? `${selectedProperty.m2Construccion} m²`
                      : c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-[#5C5752] uppercase">
                    <BedDouble className="h-3.5 w-3.5 text-[#A88B5C]" aria-hidden="true" />
                    <span>{c.bedrooms[lang]}</span>
                  </dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.recamaras ?? c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-[#5C5752] uppercase">
                    <Bath className="h-3.5 w-3.5 text-[#A88B5C]" aria-hidden="true" />
                    <span>{c.bathrooms[lang]}</span>
                  </dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.banos ?? c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-[#5C5752] uppercase">
                    <Car className="h-3.5 w-3.5 text-[#A88B5C]" aria-hidden="true" />
                    <span>{c.parking[lang]}</span>
                  </dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.estacionamientos ?? c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                  <dt className="text-xs font-bold text-[#5C5752] uppercase">{c.age[lang]}</dt>
                  <dd className="mt-1 text-base font-bold text-[#1F2A44]">
                    {selectedProperty.ageYears === null
                      ? c.toVerify[lang]
                      : selectedProperty.ageYears === 0
                        ? c.ageNew[lang]
                        : `${selectedProperty.ageYears} ${c.yearsWord[lang]}`}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5 sm:col-span-2">
                  <dt className="text-xs font-bold text-[#5C5752] uppercase">
                    {c.maintenance[lang]}
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-[#1F2A44]">
                    {selectedProperty.maintenanceFee !== null
                      ? formatCurrency(
                          selectedProperty.maintenanceFee,
                          selectedProperty.maintenanceCurrency,
                          lang,
                        )
                      : c.toVerify[lang]}
                  </dd>
                </div>

                <div className="rounded-xl border border-[#1F2A44]/10 bg-white p-3.5">
                  <dt className="text-xs font-bold text-[#5C5752] uppercase">
                    {selectedProperty.referenceId ? c.referenceLabel[lang] : 'ID'}
                  </dt>
                  <dd className="mt-1 truncate text-xs font-mono text-[#5C5752]">
                    {selectedProperty.referenceId ?? selectedProperty.id}
                  </dd>
                </div>
              </dl>

              {/* Description */}
              {selectedProperty.description && (
                <div className="mt-5 rounded-2xl border border-[#1F2A44]/12 bg-white p-4">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.descriptionHeading[lang]}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-[#2E2A27]">
                    {selectedProperty.description}
                  </p>
                </div>
              )}

              {/* Photo Links */}
              {selectedProperty.photoLinks.length > 0 && (
                <div className="mt-5 space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    <span>{c.photosHeading[lang]}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedProperty.photoLinks
                      .filter((ph) => isSafeHttpUrl(ph.url))
                      .map((ph, idx) => (
                        <a
                          key={`${ph.url}-${idx}`}
                          href={ph.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] px-4 py-1.5 text-sm font-semibold text-[#1F2A44] hover:bg-[#E6D9C6]"
                        >
                          <span>{ph.caption ?? `${lang === 'es' ? 'Foto' : 'Photo'} ${idx + 1}`}</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ))}
                  </div>
                </div>
              )}

              {/* Price History */}
              {selectedProperty.priceHistory.length > 0 && (
                <div className="mt-5 space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    <History className="h-4 w-4" aria-hidden="true" />
                    <span>{c.priceHistoryHeading[lang]}</span>
                  </p>
                  <ul className="space-y-2">
                    {selectedProperty.priceHistory.map((item, idx) => (
                      <li
                        key={`${item.date}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] px-3.5 py-2.5 text-sm"
                      >
                        <span className="font-bold text-[#1F2A44]">
                          {formatCurrency(item.price, item.currency, lang)}
                        </span>
                        <span className="text-xs font-medium text-[#5C5752]">
                          {formatShortDate(item.date, lang)}
                          {item.note ? ` · ${item.note}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Notes */}
              {selectedProperty.notes && (
                <div className="mt-5 rounded-2xl border border-[#A88B5C]/45 bg-[#F7F3EC] p-4">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.notesHeading[lang]}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-[#2E2A27]">
                    {selectedProperty.notes}
                  </p>
                </div>
              )}

              {/* Activity Log */}
              {selectedProperty.activityLog.length > 0 && (
                <div className="mt-5 space-y-2">
                  <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                    {c.activityHeading[lang]}
                  </p>
                  <ul className="space-y-2">
                    {selectedProperty.activityLog.map((entry, idx) => (
                      <li
                        key={`${entry.date}-${idx}`}
                        className="rounded-xl border border-[#1F2A44]/10 bg-white px-3.5 py-2.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#5C5752]">
                          <span>{formatShortDate(entry.date, lang)}</span>
                          {entry.type && (
                            <span className="rounded-full bg-[#F7F3EC] px-2 py-0.5 text-[#1F2A44]">
                              {entry.type}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[#2E2A27]">{entry.summary}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Dates + Telegram Edit Prompt */}
              <div className="mt-5 flex flex-wrap gap-4 border-t border-[#1F2A44]/10 pt-4 text-xs font-medium text-[#5C5752]">
                <span>
                  {c.listedAt[lang]}: {formatShortDate(selectedProperty.listedAt, lang)}
                </span>
                {selectedProperty.closedAt && (
                  <span>
                    {c.closedAt[lang]}: {formatShortDate(selectedProperty.closedAt, lang)}
                  </span>
                )}
                <span>
                  {c.updatedAt[lang]}: {formatShortDate(selectedProperty.updatedAt, lang)}
                </span>
              </div>

              <div className="mt-5">
                <CopyPromptButton
                  text={
                    lang === 'es'
                      ? `Actualiza en mi CRM la propiedad «${selectedProperty.title ?? selectedProperty.address ?? selectedProperty.colony ?? selectedProperty.id}» (ID ${selectedProperty.id}): `
                      : `Update property "${selectedProperty.title ?? selectedProperty.address ?? selectedProperty.colony ?? selectedProperty.id}" (ID ${selectedProperty.id}) in my CRM: `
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
