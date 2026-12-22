import type { LocalizedText } from '../data/dashboardData';

export type AdsItemStatus = 'borrador' | 'aprobado' | 'publicado' | 'resultados';
export type AdsFunnelStage = 'cold' | 'warm' | 'retargeting';
export type AdsLang = 'es' | 'en';

export interface AdsStatusCounts {
  borrador: number;
  aprobado: number;
  publicado: number;
  resultados: number;
}

export interface AdsAudienceSummary {
  id: string;
  version: string;
  title: LocalizedText;
  audienceType: string;
  status: AdsItemStatus;
  reviewedByAlejandro: boolean;
  approvedByCaty: boolean;
  includedCount: number;
  excludedConsentCount: number;
  updatedAt: string;
}

export interface AdsCreativeSummary {
  id: string;
  version: string;
  angle: string;
  angleLabel: LocalizedText;
  language: AdsLang;
  title: LocalizedText;
  funnelStage: AdsFunnelStage;
  destination: string;
  headline: string;
  hookPreview: string;
  cta: string;
  status: AdsItemStatus;
  reviewedByAlejandro: boolean;
  approvedByCaty: boolean;
  updatedAt: string;
}

export interface AdsSummaryData {
  schemaVersion: string;
  updatedAt: string;
  guardrails: {
    autoSpend: boolean;
    autoPublish: boolean;
    consentRequired: boolean;
    housingSpecialAdCategory: boolean;
    approvalMode: string;
    piiIncluded: boolean;
  };
  campaignPhase: {
    current: string;
    label: LocalizedText;
    testBudgetLadder: LocalizedText;
    geoTargets: LocalizedText;
    objectives: LocalizedText;
  };
  totals: {
    audiences: AdsStatusCounts;
    creatives: AdsStatusCounts;
    customAudienceCounts: {
      totalContactsRead: number;
      consentedIncluded: number;
      excludedByConsent: number;
      duplicatesRemoved: number;
    };
  };
  nextForApproval: {
    id: string;
    kind: string;
    title: LocalizedText;
    status: AdsItemStatus;
  } | null;
  audiences: AdsAudienceSummary[];
  creatives: AdsCreativeSummary[];
}
