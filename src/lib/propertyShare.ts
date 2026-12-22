import { type Lang, UI_COPY, WEBSITE_URL } from '../data/dashboardData';
import { getZoneLabel } from '../data/sanPedroZones';
import type { CrmProperty, PropertyOperation, PropertyType } from '../types/crm';

export const MAX_WHATSAPP_URL_LENGTH = 1800;

const TYPE_LABELS: Record<PropertyType, { es: string; en: string }> = {
  casa: { es: 'Casa', en: 'House' },
  departamento: { es: 'Departamento', en: 'Apartment' },
  terreno: { es: 'Terreno', en: 'Land / Lot' },
  oficina: { es: 'Oficina', en: 'Office' },
  bodega: { es: 'Bodega', en: 'Warehouse' },
};

const OPERATION_HEADLINE: Record<PropertyOperation, { es: string; en: string }> = {
  venta: { es: 'en Venta', en: 'For Sale' },
  renta: { es: 'en Renta', en: 'For Rent' },
};

function formatCompactPrice(property: CrmProperty, lang: Lang): string | null {
  if (property.price === null || !Number.isFinite(property.price)) return null;
  const locale = lang === 'es' ? 'es-MX' : 'en-US';
  const numStr = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(property.price);
  return property.currency ? `$${numStr} ${property.currency}` : `$${numStr}`;
}

function truncateDescription(raw: string, maxChars: number): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized || maxChars <= 0) return '';
  if (normalized.length <= maxChars) return normalized;
  const slice = normalized.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxChars * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-–—]+$/, '').trim()}…`;
}

function formatLocationLine(property: CrmProperty, lang: Lang): string | null {
  const parts: string[] = [];
  if (property.colony) {
    parts.push(property.colony.trim());
  }
  if (property.zone !== null) {
    const zoneShort = getZoneLabel(property.zone, lang, true);
    const zoneBasic = lang === 'es' ? `Zona ${property.zone}` : `Zone ${property.zone}`;
    if (property.colony) {
      // Avoid repeating the colony name if the zone label already contains it
      const colLower = property.colony.trim().toLowerCase();
      parts.push(zoneShort.toLowerCase().includes(colLower) ? zoneBasic : zoneShort);
    } else {
      parts.push(zoneShort);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Generates a compact, client-ready WhatsApp text card for a property in the active UI language.
 * Includes ONLY fields actually present on the property plus Caty's verified public site info.
 * Never invents claims, prices, specs, or unverified contact numbers.
 */
export function formatPropertyShareText(
  property: CrmProperty,
  lang: Lang,
  maxDescChars = 220,
): string {
  const sections: string[] = [];

  // 1. Headline: Tipo + Operación (only what is present)
  const typeLabel = property.type ? TYPE_LABELS[property.type][lang] : null;
  const opLabel = property.operation ? OPERATION_HEADLINE[property.operation][lang] : null;
  let headline: string;
  if (typeLabel && opLabel) {
    headline = lang === 'es' ? `*${typeLabel} ${opLabel}*` : `*${typeLabel} · ${opLabel}*`;
  } else if (typeLabel) {
    headline = `*${typeLabel}*`;
  } else if (opLabel) {
    headline =
      lang === 'es' ? `*Propiedad ${opLabel}*` : `*Property · ${opLabel}*`;
  } else {
    headline = lang === 'es' ? '*Propiedad*' : '*Property*';
  }

  const headerLines = [headline];
  const locationLine = formatLocationLine(property, lang);
  if (locationLine) {
    headerLines.push(`📍 ${locationLine}`);
  }
  const priceLine = formatCompactPrice(property, lang);
  if (priceLine) {
    headerLines.push(`💰 *${priceLine}*`);
  }
  sections.push(headerLines.join('\n'));

  // 2. Specs (only present values)
  const specLines: string[] = [];
  if (property.recamaras !== null) {
    specLines.push(
      lang === 'es' ? `• Recámaras: ${property.recamaras}` : `• Bedrooms: ${property.recamaras}`,
    );
  }
  if (property.banos !== null) {
    specLines.push(
      lang === 'es' ? `• Baños: ${property.banos}` : `• Bathrooms: ${property.banos}`,
    );
  }
  if (property.m2Terreno !== null) {
    specLines.push(
      lang === 'es' ? `• Terreno: ${property.m2Terreno} m²` : `• Lot: ${property.m2Terreno} m²`,
    );
  }
  if (property.m2Construccion !== null) {
    specLines.push(
      lang === 'es'
        ? `• Construcción: ${property.m2Construccion} m²`
        : `• Construction: ${property.m2Construccion} m²`,
    );
  }
  if (property.estacionamientos !== null) {
    specLines.push(
      lang === 'es'
        ? `• Estacionamientos: ${property.estacionamientos}`
        : `• Parking: ${property.estacionamientos}`,
    );
  }
  if (specLines.length > 0) {
    sections.push(specLines.join('\n'));
  }

  // 3. Short description (only if present)
  if (property.description && maxDescChars > 0) {
    const shortDesc = truncateDescription(property.description, maxDescChars);
    if (shortDesc) {
      sections.push(shortDesc);
    }
  }

  // 4. Verified public signature (only public details already in site data)
  const signature =
    lang === 'es'
      ? `${UI_COPY.brandName} · Asesora inmobiliaria\nSan Pedro Garza García\n${WEBSITE_URL}`
      : `${UI_COPY.brandName} · Real Estate Advisor\nSan Pedro Garza García\n${WEBSITE_URL}`;
  sections.push(signature);

  return sections.join('\n\n');
}

/**
 * Builds a WhatsApp share anchor URL (`https://wa.me/?text=...`) guaranteed to stay
 * safely below WhatsApp / browser URL length limits.
 */
export function buildWhatsAppShareUrl(property: CrmProperty, lang: Lang): string {
  for (const limit of [220, 140, 80, 0]) {
    const text = formatPropertyShareText(property, lang, limit);
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    if (url.length <= MAX_WHATSAPP_URL_LENGTH) {
      return url;
    }
  }
  const fallback = formatPropertyShareText(property, lang, 0);
  return `https://wa.me/?text=${encodeURIComponent(fallback.slice(0, 500))}`;
}
