# Meta Paid-Ads Engine Scripts (`scripts/ads/`)

Offline, human-in-the-loop tooling for Caty Erhard's Meta (Instagram + Facebook) paid-ads foundation.

## Hard Rules (Enforced in Code)
- **Zero automated spend & zero automated publishing:** scripts only prepare local files for Alejandro's review and Caty's one-at-a-time Telegram approval. Uploading and launching in Meta Ads Manager remain manual.
- **Strict consent gate:** contacts without affirmative `marketing_consent` (or flagged `do_not_contact` / `unsubscribed` / `revoked` / `null`) are **always excluded** and counted by reason in `validation_report.json`.
- **Zero PII in this public repo:** `meta_audience.py` refuses to write outputs inside the git repository. All audience CSVs and the private ledger live in `/Users/atina/.hermes/profiles/caty/crm/ads/` (`chmod 700`, files `chmod 600`).
- **PII scanner on public summary:** `ledger.py export-public-summary` rejects any email, phone, local `/Users/` path, or contact-level key before writing `public/data/ads-summary.json`.

## Quick Commands

Run from the repository root (`PYTHONPATH=.`):

```bash
# 1. Initialize private ads dir (chmod 700) and seed draft ledger
PYTHONPATH=. python3 scripts/ads/ledger.py init

# 2. Package consented contacts from canonical CRM SQLite (read-only)
PYTHONPATH=. python3 scripts/ads/meta_audience.py \
  --version aud-20261222-v1 \
  --register-ledger

# 2b. Or package from a CSV before CRM SQLite is populated
PYTHONPATH=. python3 scripts/ads/meta_audience.py \
  --csv /Users/atina/.hermes/profiles/caty/crm/contacts-export/contacts.csv \
  --version aud-20261222-csv-v1 \
  --register-ledger

# 3. Get the SINGLE next draft awaiting review/approval (one at a time)
PYTHONPATH=. python3 scripts/ads/ledger.py next-approval --for alejandro
PYTHONPATH=. python3 scripts/ads/ledger.py next-approval --for caty

# 4. Record Alejandro review / Caty approval / manual launch
PYTHONPATH=. python3 scripts/ads/ledger.py update-status \
  --id ad-01-costo-vida-es \
  --status borrador \
  --alejandro-reviewed

PYTHONPATH=. python3 scripts/ads/ledger.py update-status \
  --id ad-01-costo-vida-es \
  --status aprobado \
  --caty-approved

# 5. Export strictly non-PII summary JSON for the dashboard's read-only "Anuncios" panel
PYTHONPATH=. python3 scripts/ads/ledger.py export-public-summary \
  --out public/data/ads-summary.json
```

## Outputs (Private Dir Only)
`/Users/atina/.hermes/profiles/caty/crm/ads/exports/<version>/`:
- `meta_custom_audience_plain.csv` — normalized plaintext (`email,phone,fn,ln,city,zip,country`), E.164 phones, lowercase names/emails, ISO country (`MX` / `US`).
- `meta_custom_audience_sha256.csv` — Meta-spec SHA-256 hex hashed variant (digits-only phone with country code, lowercase country, empty fields never hashed).
- `validation_report.json` — aggregate counts, exclusion reasons, identifier coverage, and Meta Lookalike / Housing Special Ad Category readiness notes (zero PII).

## Running Synthetic Tests
```bash
PYTHONPATH=. python3 -m unittest discover -s scripts/ads/tests -v
```
