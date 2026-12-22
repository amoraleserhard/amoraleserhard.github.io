import type { Lang } from './dashboardData';

export interface SanPedroZone {
  zone: number;
  label: { es: string; en: string };
  short: { es: string; en: string };
}

export const SAN_PEDRO_ZONES: SanPedroZone[] = [
  { zone: 1, label: { es: 'Zona 1 · Valle Oriente', en: 'Zone 1 · Valle Oriente' }, short: { es: 'Z1 · Valle Oriente', en: 'Z1 · Valle Oriente' } },
  { zone: 2, label: { es: 'Zona 2 · Campestre', en: 'Zone 2 · Campestre' }, short: { es: 'Z2 · Campestre', en: 'Z2 · Campestre' } },
  { zone: 3, label: { es: 'Zona 3', en: 'Zone 3' }, short: { es: 'Zona 3', en: 'Zone 3' } },
  { zone: 4, label: { es: 'Zona 4', en: 'Zone 4' }, short: { es: 'Zona 4', en: 'Zone 4' } },
  { zone: 5, label: { es: 'Zona 5', en: 'Zone 5' }, short: { es: 'Zona 5', en: 'Zone 5' } },
  { zone: 6, label: { es: 'Zona 6 · Sta. Engracia / Fuentes del Valle', en: 'Zone 6 · Sta. Engracia / Fuentes del Valle' }, short: { es: 'Z6 · Fuentes del Valle', en: 'Z6 · Fuentes del Valle' } },
  { zone: 7, label: { es: 'Zona 7', en: 'Zone 7' }, short: { es: 'Zona 7', en: 'Zone 7' } },
  { zone: 8, label: { es: 'Zona 8', en: 'Zone 8' }, short: { es: 'Zona 8', en: 'Zone 8' } },
  { zone: 9, label: { es: 'Zona 9 · Del Rosario', en: 'Zone 9 · Del Rosario' }, short: { es: 'Z9 · Del Rosario', en: 'Z9 · Del Rosario' } },
  { zone: 10, label: { es: 'Zona 10 · Mirasierra / Palo Blanco', en: 'Zone 10 · Mirasierra / Palo Blanco' }, short: { es: 'Z10 · Mirasierra', en: 'Z10 · Mirasierra' } },
  { zone: 11, label: { es: 'Zona 11 · La Cima', en: 'Zone 11 · La Cima' }, short: { es: 'Z11 · La Cima', en: 'Z11 · La Cima' } },
  { zone: 12, label: { es: 'Zona 12 · Santa Bárbara', en: 'Zone 12 · Santa Bárbara' }, short: { es: 'Z12 · Santa Bárbara', en: 'Z12 · Santa Bárbara' } },
  { zone: 13, label: { es: 'Zona 13', en: 'Zone 13' }, short: { es: 'Zona 13', en: 'Zone 13' } },
  { zone: 14, label: { es: 'Zona 14', en: 'Zone 14' }, short: { es: 'Zona 14', en: 'Zone 14' } },
  { zone: 15, label: { es: 'Zona 15', en: 'Zone 15' }, short: { es: 'Zona 15', en: 'Zone 15' } },
];

const ZONE_MAP = new Map<number, SanPedroZone>(SAN_PEDRO_ZONES.map((z) => [z.zone, z]));

export function getZoneLabel(zone: number | null | undefined, lang: Lang, short = false): string {
  if (typeof zone !== 'number') {
    return lang === 'es' ? 'Sin zona' : 'No zone';
  }
  const found = ZONE_MAP.get(zone);
  if (!found) {
    return lang === 'es' ? `Zona ${zone}` : `Zone ${zone}`;
  }
  return short ? found.short[lang] : found.label[lang];
}
