# Meta Lookalike (Special Ad Audience) & Retargeting Readiness Guide

**Owner:** Alejandro (technical setup) · **Final Approval:** Caty Erhard  
**Scope:** San Pedro Garza García, Monterrey metro, and Houston / Texas buyers  
**Guardrails:** Zero auto-spend · Zero auto-publish · Strict marketing consent only · Zero client PII in this public repo.

---

## 1. Critical Meta Policy Gate: Housing Special Ad Category

Real estate advertising on Meta (buying, selling, renting properties, or real-estate advisory services) falls under Meta's **Special Ad Category: Housing** (*Categoría de anuncios especiales: Vivienda*).

Before creating any audience or campaign in Meta Ads Manager:
1. Toggle **Special Ad Categories → Housing** at the Campaign level.
2. Understand how Housing affects audiences:
   - **Standard Lookalike Audiences are replaced by Special Ad Audiences** (1%, 2%, 3% similarity built from the exact same consented Custom Audience seed list, excluding protected demographic attributes).
   - **Geo targeting uses a minimum 15-mile (~25 km) radius** around a city or pin (no ZIP-code inclusion/exclusion, no sub-15-mile pin drops).
   - **Age (18–65+) and Gender (All)** remain broad; qualification happens through **creative + ad copy + Click-to-WhatsApp / Lead Form questions**, not restricted targeting.
   - This protects Caty's ad account from rejection or restriction in both Mexico and US/Texas campaigns.

---

## 2. Seed Source List Readiness (Consented Custom Audience)

The seed list comes from Caty's ~10,000-contact CRM database via `scripts/ads/meta_audience.py`:
- **Consent requirement ("Meta ds" / Custom Audience Terms):** Only contacts with affirmative `marketing_consent` (and `do_not_contact = false`) are exported. Contacts with missing, unknown, false, or revoked consent are excluded and reported in `validation_report.json`.
- **Upload file (private only, outside repo):**
  `/Users/atina/.hermes/profiles/caty/crm/ads/exports/<version>/meta_custom_audience_sha256.csv` (or `meta_custom_audience_plain.csv` — Meta hashes client-side on upload, though pre-hashed SHA-256 is preferred for defense-in-depth).
- **Columns provided:** `email, phone, fn, ln, city, zip, country`.

### Seed Size & Match-Rate Reality Check
| Metric | Meta Minimum | Recommended Target | What to Check in `validation_report.json` |
|---|---:|---:|---|
| Consented MX contacts uploaded | 100 matched | **1,000–5,000+** | `meta_readiness.mx_consented_contacts` |
| Expected Meta match rate (email + E.164 phone) | ~30% | **45%–65%** | `identifier_coverage.both_email_and_phone` |
| Minimum matched seed for 1%–3% MX Lookalike / Special Ad Audience | 100 in MX | **>= 1,000 in MX** | `meta_readiness.recommended_lookalike_seed_mx_1000` |

> **If consented MX contacts are < 1,000 initially:** Still upload the consented list for **Warm** campaigns and **re-permission** unverified contacts through normal CRM/WhatsApp touchpoints before scaling Lookalikes. Never relax the consent gate to inflate list size.

---

## 3. Creating 1%, 2%, and 3% MX Lookalike / Special Ad Audiences

Once the consented Custom Audience (`Caty - Lista Clientes Consented - v1`) finishes populating in **Meta Ads Manager → Audiences**:

1. Click **Create Audience → Special Ad Audience** (or **Lookalike Audience** if creating a non-Housing brand/educational video-view campaign, though Housing is the default for all real-estate lead campaigns).
2. **Select Source:** `Caty - Lista Clientes Consented - v1`.
3. **Select Audience Location:** `Mexico` (`MX`).
4. **Select Audience Size (Create 3 separate tiers):**
   - **1% MX (`LAL_MX_1pct_v1`)** — highest similarity to Caty's past clients. Use FIRST in Phase 1 test.
   - **2% MX (`LAL_MX_2pct_v1`)** — broader reach once 1% saturates or frequency rises > 2.5.
   - **3% MX (`LAL_MX_3pct_v1`)** — expansion tier for Phase 2/3 scaling.
5. **Apply Geo at the Ad Set Level:**
   - The Lookalike/Special Ad Audience is defined at the country level (`MX`), then **narrowed at the Ad Set level** to **San Pedro Garza García + Monterrey metro (25 km / 15-mile radius)**.
   - For US/Texas buyers, create a separate `US` 1% Special Ad Audience *only* if `country_breakdown.US >= 100` matched contacts; otherwise run Houston/Texas geo-broad with strong qualifying copy and Lead Form questions.
6. **Exclude Existing Warm/Recent Leads:** In Cold ad sets, exclude `Caty - Lista Clientes Consented - v1` and `Leads 30d` so cold budget reaches genuinely new prospects.

---

## 4. Retargeting Audiences (Site Visitors + Video Viewers + Social Engagers)

Retargeting captures high-intent people who already watched Caty explain San Pedro or explored her 3D Map, at a fraction of cold CPL.

### 4.1 Website Visitors (Requires Meta Pixel Setup — Phase 0)
- **Prerequisite:** Install Meta Pixel (and verify domain) on `catyerhard.com` and optionally `amoraleserhard.github.io/caty-erhard-map/` (only after Alejandro confirms cookie/privacy notice alignment).
- **Audiences to build in Ads Manager → Custom Audiences → Website:**
  1. `RT_Web_All_30d` — All website + 3D map visitors in the last **30 days** (highest intent).
  2. `RT_Web_All_90d` — All website + 3D map visitors in the last **90 days** (broader pool for small traffic).
  3. `RT_Web_3DMap_180d` — Visitors who interacted with the **San Pedro 3D Map** in the last **180 days**.

### 4.2 Video Viewers (Zero Pixel Needed — Ready Immediately on IG + FB)
Build in **Ads Manager → Custom Audiences → Video**:
1. `RT_Video_50pct_90d` — People who watched at least **50%** of Caty's Instagram Reels or Facebook videos (especially *Costo de vida San Pedro 2027*, *15 zonas*, and *San Pedro vs. Monterrey*) in the last **90 days**.
2. `RT_Video_ThruPlay_30d` — People who completed **ThruPlay (15s+ or full short video)** in the last **30 days**.
3. `RT_Video_25pct_180d` — Broader fallback pool if 50%/90d is under 1,000 people.

### 4.3 Instagram & Facebook Engagers (Zero Pixel Needed)
Build in **Ads Manager → Custom Audiences → Instagram Account / Facebook Page**:
1. `RT_IG_Engagers_30d` & `RT_IG_Engagers_90d` — Anyone who visited `@catyerhard`, saved a post, messaged, or engaged with a Reel/ad.
2. `RT_FB_Engagers_90d` — Facebook Page engagers.

---

## 5. Monthly Hygiene & Consent Revocation Sync

1. **Monthly refresh:** Re-run `scripts/ads/meta_audience.py --version aud-YYYYMM-v1 --register-ledger` against the updated `crm.sqlite`.
2. **Immediate opt-out removal:** If any contact revokes marketing consent or sets `do_not_contact = 1` in CRM, re-upload the refreshed list in Meta Ads Manager using **Replace Customers** (or **Remove Customers**) within 7 days.
3. **Audit trail:** Record every audience upload version and date in `/Users/atina/.hermes/profiles/caty/crm/ads/ledger.json` (`status: borrador -> aprobado -> publicado`).
