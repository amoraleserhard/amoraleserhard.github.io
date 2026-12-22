#!/usr/bin/env python3
"""Meta Custom Audience packager for Caty Erhard's CRM contacts.

Reads contacts strictly read-only from either:
  1) Canonical CRM SQLite DB (/Users/atina/.hermes/profiles/caty/crm/crm.sqlite), or
  2) A CSV file (--csv) while the CRM export is pending.

Hard rules enforced in code:
  - STRICT CONSENT GATE: only contacts with explicit marketing consent and not
    marked do_not_contact/unsubscribed are included. All exclusions are counted
    by reason in validation_report.json.
  - ZERO PII IN REPO: refuses to write audience outputs anywhere inside the git
    repository. Default output dir is /Users/atina/.hermes/profiles/caty/crm/ads/
    (enforced chmod 700; exported files chmod 600).
  - ZERO AUTO-PUBLISH / ZERO SPEND: generates local CSV artifacts for human
    review and manual upload into Meta Ads Manager.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import sqlite3
import sys
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Sequence

DEFAULT_SQLITE_PATH = Path.home() / ".hermes/profiles/caty/crm/crm.sqlite"
DEFAULT_PRIVATE_ADS_DIR = Path.home() / ".hermes/profiles/caty/crm/ads"

META_COLUMNS: tuple[str, ...] = ("email", "phone", "fn", "ln", "city", "zip", "country")

CONSENT_GRANTED_VALUES = frozenset(
    {
        "1",
        "true",
        "yes",
        "si",
        "sí",
        "granted",
        "consented",
        "opt_in",
        "opt-in",
        "optin",
        "autorizado",
        "autorizada",
        "approved",
    }
)

CONSENT_REVOKED_VALUES = frozenset(
    {
        "revoked",
        "opt_out",
        "opt-out",
        "optout",
        "unsubscribed",
        "baja",
        "withdrawn",
        "removed",
    }
)

CONSENT_DENIED_VALUES = frozenset(
    {
        "0",
        "false",
        "no",
        "denied",
        "unknown",
        "pending",
        "none",
        "unverified",
        "not_granted",
        "sin_confirmar",
        "pendiente",
    }
)

TRUTHY_FLAGS = frozenset({"1", "true", "yes", "si", "sí", "y", "on"})

HONORIFIC_PREFIXES = frozenset(
    {
        "lic",
        "ing",
        "arq",
        "dr",
        "dra",
        "sr",
        "sra",
        "srta",
        "mr",
        "mrs",
        "ms",
        "prof",
        "cp",
        "mba",
        "c.p",
    }
)

CITY_ALIASES: dict[str, str] = {
    "spgg": "san pedro garza garcia",
    "san pedro": "san pedro garza garcia",
    "san pedro garza garcia": "san pedro garza garcia",
    "san pedro g g": "san pedro garza garcia",
    "mty": "monterrey",
    "monterrey": "monterrey",
    "monterrey nl": "monterrey",
    "cdmx": "ciudad de mexico",
    "df": "ciudad de mexico",
    "sta catarina": "santa catarina",
    "gpe": "guadalupe",
    "san nicolas": "san nicolas de los garza",
    "woodlands": "the woodlands",
}

US_CITIES = frozenset(
    {
        "houston",
        "the woodlands",
        "katy",
        "sugar land",
        "austin",
        "dallas",
        "fort worth",
        "san antonio",
        "mcallen",
        "el paso",
        "miami",
        "new york",
        "los angeles",
        "chicago",
        "plano",
        "frisco",
    }
)

COUNTRY_ALIASES: dict[str, str] = {
    "mx": "MX",
    "mex": "MX",
    "mexico": "MX",
    "us": "US",
    "usa": "US",
    "eeuu": "US",
    "united states": "US",
    "united states of america": "US",
    "estados unidos": "US",
    "ca": "CA",
    "can": "CA",
    "canada": "CA",
    "es": "ES",
    "esp": "ES",
    "espana": "ES",
    "spain": "ES",
}

EMAIL_RE = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    r"(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)

# Column aliases matched case-insensitively across CRM SQLite or CSV inputs.
FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "id": ("id", "contact_id", "uuid"),
    "first_name": ("first_name", "fn", "given_name", "nombre", "first"),
    "last_name": ("last_name", "ln", "family_name", "apellidos", "apellido", "last"),
    "full_name": ("full_name", "name", "nombre_completo", "contacto"),
    "emails": ("emails", "primary_email", "email", "correo", "correos", "e_mail", "mail"),
    "phones": (
        "phones",
        "primary_phone",
        "phone",
        "telefono",
        "telefonos",
        "whatsapp",
        "mobile",
        "celular",
        "tel",
    ),
    "city": ("city", "ciudad", "municipio", "ct"),
    "zip": ("zip", "postal_code", "cp", "codigo_postal", "zip_code"),
    "country": ("country", "pais", "país", "country_code"),
    "is_synthetic": ("is_synthetic", "synthetic"),
    "marketing_consent": (
        "marketing_consent",
        "consent_marketing",
        "ads_consent",
        "consent",
        "consent_status",
        "consentimiento",
        "consentimiento_marketing",
    ),
    "do_not_contact": (
        "do_not_contact",
        "unsubscribed",
        "opt_out",
        "suppressed",
        "no_contactar",
        "baja",
    ),
}


def find_repo_root(start: Path | None = None) -> Path | None:
    """Walk upward from `start` to locate the enclosing git repository root."""
    cur = (start or Path(__file__)).resolve()
    if cur.is_file():
        cur = cur.parent
    for candidate in (cur, *cur.parents):
        if (candidate / ".git").exists():
            return candidate
    return None


def assert_outside_repo(target_path: Path, repo_root: Path | None = None) -> None:
    """Refuse to write contact/audience files inside the public git repository."""
    root = repo_root.resolve() if repo_root else find_repo_root()
    if root is None:
        return
    resolved = target_path.resolve()
    try:
        resolved.relative_to(root)
    except ValueError:
        return
    raise ValueError(
        f"PRIVACY GUARD: refusing to write contact/audience data inside git repository "
        f"({resolved} is inside {root}). Use private dir {DEFAULT_PRIVATE_ADS_DIR}."
    )


def ensure_private_dir(path: Path, repo_root: Path | None = None) -> Path:
    """Create a private directory with chmod 700, guaranteeing it is outside the repo."""
    assert_outside_repo(path, repo_root=repo_root)
    path.mkdir(parents=True, exist_ok=True)
    os.chmod(path, 0o700)
    return path


def strip_accents(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def normalize_email(raw: str) -> tuple[str, bool]:
    """Trim, lowercase, and strictly validate an email address."""
    cleaned = raw.strip().lower()
    if not cleaned:
        return "", False
    # Remove accidental mailto: prefix or angle brackets
    if cleaned.startswith("mailto:"):
        cleaned = cleaned[7:].strip()
    cleaned = cleaned.strip("<>\"'")
    if ".." in cleaned or len(cleaned) > 254:
        return "", False
    if not EMAIL_RE.match(cleaned):
        return "", False
    local, _, domain = cleaned.partition("@")
    if not local or len(local) > 64:
        return "", False
    tld = domain.rsplit(".", 1)[-1]
    if len(tld) < 2 or not tld.isalpha():
        return "", False
    return cleaned, True


def normalize_phone_e164(raw: str, default_country: str = "MX") -> tuple[str, bool]:
    """Normalize a phone string to E.164 (defaulting 10-digit MX numbers to +52)."""
    if not raw or not isinstance(raw, str):
        return "", False
    text = raw.strip()
    if not text:
        return "", False

    # Drop extension suffix (e.g. "ext 123", "x45")
    text = re.split(r"(?:ext\.?|extension|x)\s*\d+$", text, flags=re.IGNORECASE)[0].strip()

    # Reject strings containing unexpected letters (e.g. "pending", "N/A")
    if re.search(r"[a-zA-Z]", text):
        return "", False

    has_plus = text.startswith("+")
    if text.startswith("00"):
        has_plus = True
        text = text[2:]

    digits = re.sub(r"\D", "", text)
    if not digits:
        return "", False

    # Reject trivial dummy numbers (all same digit)
    if len(set(digits)) == 1:
        return "", False

    e164_digits = ""
    if has_plus:
        # Handle legacy Mexico mobile +52 1 XXXXXXXXXX -> +52 XXXXXXXXXX
        if digits.startswith("521") and len(digits) == 13:
            e164_digits = "52" + digits[3:]
        else:
            e164_digits = digits
    else:
        if default_country.upper() == "MX":
            if len(digits) == 10:
                e164_digits = "52" + digits
            elif len(digits) == 12 and digits.startswith("52"):
                e164_digits = digits
            elif len(digits) == 13 and digits.startswith("521"):
                e164_digits = "52" + digits[3:]
            elif len(digits) == 13 and digits[:3] in {"044", "045"}:
                e164_digits = "52" + digits[3:]
            elif len(digits) == 12 and digits.startswith("01"):
                e164_digits = "52" + digits[2:]
            elif len(digits) == 11 and digits.startswith("1") and digits[1] in "23456789":
                # US/Canada number entered with leading 1
                e164_digits = digits
            else:
                e164_digits = digits
        elif default_country.upper() == "US":
            if len(digits) == 10 and digits[0] in "23456789":
                e164_digits = "1" + digits
            elif len(digits) == 11 and digits.startswith("1"):
                e164_digits = digits
            else:
                e164_digits = digits
        else:
            e164_digits = digits

    # E.164 length bounds: 10..15 digits (MX is 12 digits, US is 11 digits)
    if not (10 <= len(e164_digits) <= 15):
        return "", False
    if e164_digits.startswith("52") and len(e164_digits) != 12:
        return "", False
    if e164_digits.startswith("1") and len(e164_digits) != 11:
        return "", False

    return f"+{e164_digits}", True


def phone_for_meta_hash(e164_phone: str) -> str:
    """Per Meta spec, phone numbers hashed with SHA-256 must be digits only with country code."""
    return re.sub(r"\D", "", e164_phone)


def normalize_name_part(raw: str) -> str:
    """Normalize fn/ln per Meta spec: trimmed, lowercase, ASCII letters only."""
    if not raw:
        return ""
    ascii_text = strip_accents(raw.strip().lower())
    cleaned = re.sub(r"[^a-z\s]", " ", ascii_text)
    return " ".join(cleaned.split())


def split_full_name(full_name: str) -> tuple[str, str]:
    """Split a full name into normalized (fn, ln), stripping common honorifics."""
    if not full_name:
        return "", ""
    tokens = [t.strip(".,;:") for t in strip_accents(full_name.strip().lower()).split()]
    while tokens and tokens[0] in HONORIFIC_PREFIXES:
        tokens.pop(0)
    cleaned_tokens = [re.sub(r"[^a-z]", "", t) for t in tokens]
    cleaned_tokens = [t for t in cleaned_tokens if t]
    if not cleaned_tokens:
        return "", ""
    if len(cleaned_tokens) == 1:
        return cleaned_tokens[0], ""
    return cleaned_tokens[0], " ".join(cleaned_tokens[1:])


def normalize_city(raw: str) -> str:
    if not raw:
        return ""
    ascii_text = strip_accents(raw.strip().lower())
    cleaned = re.sub(r"[^a-z\s]", " ", ascii_text)
    collapsed = " ".join(cleaned.split())
    return CITY_ALIASES.get(collapsed, collapsed)


def normalize_zip(raw: str, country: str = "MX") -> str:
    if not raw:
        return ""
    text = raw.strip().lower()
    digits = re.sub(r"\D", "", text)
    if country.upper() in {"MX", "US"}:
        if len(digits) >= 5:
            return digits[:5]
        return ""
    alnum = re.sub(r"[^a-z0-9]", "", text)
    return alnum[:10]


def normalize_country(raw: str, phone_e164: str = "", city_norm: str = "") -> str:
    if raw:
        key = " ".join(re.sub(r"[^a-z\s]", " ", strip_accents(raw.strip().lower())).split())
        if key in COUNTRY_ALIASES:
            return COUNTRY_ALIASES[key]
        if len(key) == 2 and key.isalpha():
            return key.upper()
    if phone_e164.startswith("+1") or city_norm in US_CITIES:
        return "US"
    return "MX"


def sha256_meta(value: str) -> str:
    """SHA-256 hex digest for Meta Customer List; empty values are never hashed."""
    if not value:
        return ""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def parse_multi_value(raw: Any) -> list[str]:
    """Parse JSON array, Python list, or delimiter-separated string into non-empty strings."""
    if raw is None:
        return []
    if isinstance(raw, (list, tuple, set)):
        out: list[str] = []
        for item in raw:
            out.extend(parse_multi_value(item))
        return out
    if isinstance(raw, dict):
        # Support objects like {"value": "...", "email": "...", "phone": "..."}
        for key in ("value", "email", "phone", "number", "address"):
            if key in raw and raw[key]:
                return [str(raw[key]).strip()]
        return []
    text = str(raw).strip()
    if not text:
        return []
    if text.startswith("[") and text.endswith("]"):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return parse_multi_value(parsed)
        except json.JSONDecodeError:
            pass
    parts = re.split(r"[;,\n|]+", text)
    return [p.strip() for p in parts if p.strip()]


def _get_field(row: dict[str, Any], logical_name: str) -> Any:
    lower_map = {k.strip().lower(): v for k, v in row.items() if isinstance(k, str)}
    for alias in FIELD_ALIASES[logical_name]:
        if alias in lower_map and lower_map[alias] is not None and str(lower_map[alias]).strip() != "":
            return lower_map[alias]
    return None


def _get_multi_fields(row: dict[str, Any], logical_name: str) -> list[str]:
    """Collect values across all matching aliases (e.g. both `emails` JSON and `primary_email`)."""
    lower_map = {k.strip().lower(): v for k, v in row.items() if isinstance(k, str)}
    values: list[str] = []
    for alias in FIELD_ALIASES[logical_name]:
        if alias in lower_map and lower_map[alias] is not None:
            for item in parse_multi_value(lower_map[alias]):
                if item not in values:
                    values.append(item)
    return values


def _is_synthetic_row(row: dict[str, Any]) -> bool:
    raw = _get_field(row, "is_synthetic")
    if raw is None:
        return False
    if isinstance(raw, bool):
        return raw
    return strip_accents(str(raw).strip().lower()) in TRUTHY_FLAGS


def evaluate_consent(row: dict[str, Any]) -> tuple[bool, str]:
    """Fail-closed consent gate per Meta Customer List Custom Audience Terms."""
    dnc = _get_field(row, "do_not_contact")
    if dnc is not None:
        dnc_norm = strip_accents(str(dnc).strip().lower())
        if dnc_norm in TRUTHY_FLAGS or dnc is True:
            return False, "do_not_contact"

    raw_consent = _get_field(row, "marketing_consent")
    if raw_consent is None:
        return False, "consent_missing"

    if isinstance(raw_consent, bool):
        return (True, "consented") if raw_consent else (False, "consent_not_granted")

    norm = strip_accents(str(raw_consent).strip().lower())
    if not norm:
        return False, "consent_missing"
    if norm in CONSENT_GRANTED_VALUES:
        return True, "consented"
    if norm in CONSENT_REVOKED_VALUES:
        return False, "consent_revoked"
    if norm in CONSENT_DENIED_VALUES:
        return False, "consent_not_granted"
    return False, "consent_unrecognized"


@dataclass
class PackagingResult:
    plain_rows: list[dict[str, str]] = field(default_factory=list)
    hashed_rows: list[dict[str, str]] = field(default_factory=list)
    report: dict[str, Any] = field(default_factory=dict)


def hash_meta_row(plain_row: dict[str, str]) -> dict[str, str]:
    """Hash one normalized Meta row using Meta's exact per-field pre-hash spec."""
    email_pre = plain_row["email"].strip().lower()
    phone_pre = phone_for_meta_hash(plain_row["phone"])
    fn_pre = re.sub(r"[^a-z]", "", plain_row["fn"].lower())
    ln_pre = re.sub(r"[^a-z]", "", plain_row["ln"].lower())
    city_pre = re.sub(r"[^a-z]", "", plain_row["city"].lower())
    zip_pre = re.sub(r"[^a-z0-9]", "", plain_row["zip"].lower())
    country_pre = plain_row["country"].strip().lower()

    return {
        "email": sha256_meta(email_pre),
        "phone": sha256_meta(phone_pre),
        "fn": sha256_meta(fn_pre),
        "ln": sha256_meta(ln_pre),
        "city": sha256_meta(city_pre),
        "zip": sha256_meta(zip_pre),
        "country": sha256_meta(country_pre),
    }


def package_contacts(
    rows: Iterable[dict[str, Any]],
    *,
    source_kind: str = "csv",
    version: str = "v1",
    include_synthetic: bool = False,
) -> PackagingResult:
    """Filter consented contacts, normalize per Meta spec, dedupe, and hash."""
    total_read = 0
    consented_candidates = 0
    invalid_emails = 0
    invalid_phones = 0
    duplicates_removed = 0

    exclusions: dict[str, int] = {
        "synthetic_contact": 0,
        "consent_missing": 0,
        "consent_not_granted": 0,
        "consent_revoked": 0,
        "consent_unrecognized": 0,
        "do_not_contact": 0,
        "no_valid_identifier": 0,
        "duplicate": 0,
    }

    coverage = {
        "both_email_and_phone": 0,
        "email_only": 0,
        "phone_only": 0,
    }
    country_counts: dict[str, int] = {}

    seen_emails: set[str] = set()
    seen_phones: set[str] = set()

    plain_rows: list[dict[str, str]] = []
    hashed_rows: list[dict[str, str]] = []

    for row in rows:
        total_read += 1

        if not include_synthetic and _is_synthetic_row(row):
            exclusions["synthetic_contact"] += 1
            continue

        allowed, reason = evaluate_consent(row)
        if not allowed:
            exclusions[reason] = exclusions.get(reason, 0) + 1
            continue

        consented_candidates += 1

        # Emails (merges `emails` JSON array + `primary_email` if present)
        raw_emails = _get_multi_fields(row, "emails")
        valid_emails: list[str] = []
        for candidate in raw_emails:
            norm_em, ok = normalize_email(candidate)
            if ok:
                if norm_em not in valid_emails:
                    valid_emails.append(norm_em)
            else:
                invalid_emails += 1

        # Country hint before phone normalization
        raw_country = str(_get_field(row, "country") or "")
        raw_city = str(_get_field(row, "city") or "")
        city_norm = normalize_city(raw_city)
        hint_country = normalize_country(raw_country, phone_e164="", city_norm=city_norm) if (raw_country or city_norm in US_CITIES) else "MX"

        # Phones (merges `phones` JSON array + `primary_phone` if present)
        raw_phones = _get_multi_fields(row, "phones")
        valid_phones: list[str] = []
        for candidate in raw_phones:
            norm_ph, ok = normalize_phone_e164(candidate, default_country=hint_country)
            if ok:
                if norm_ph not in valid_phones:
                    valid_phones.append(norm_ph)
            else:
                invalid_phones += 1

        if not valid_emails and not valid_phones:
            exclusions["no_valid_identifier"] += 1
            continue

        # Deduplicate across all valid emails/phones of this contact
        is_dup = any(e in seen_emails for e in valid_emails) or any(
            p in seen_phones for p in valid_phones
        )
        if is_dup:
            duplicates_removed += 1
            exclusions["duplicate"] += 1
            # Still register secondary identifiers so later rows match too
            seen_emails.update(valid_emails)
            seen_phones.update(valid_phones)
            continue

        seen_emails.update(valid_emails)
        seen_phones.update(valid_phones)

        primary_email = valid_emails[0] if valid_emails else ""
        primary_phone = valid_phones[0] if valid_phones else ""

        # Names
        raw_fn = str(_get_field(row, "first_name") or "")
        raw_ln = str(_get_field(row, "last_name") or "")
        raw_full = str(_get_field(row, "full_name") or "")
        fn = normalize_name_part(raw_fn)
        ln = normalize_name_part(raw_ln)
        if not fn and not ln and raw_full:
            fn, ln = split_full_name(raw_full)
        elif fn and not ln and raw_full:
            _, derived_ln = split_full_name(raw_full)
            ln = derived_ln

        country = normalize_country(raw_country, phone_e164=primary_phone, city_norm=city_norm)
        zip_code = normalize_zip(str(_get_field(row, "zip") or ""), country=country)

        plain_row = {
            "email": primary_email,
            "phone": primary_phone,
            "fn": fn,
            "ln": ln,
            "city": city_norm,
            "zip": zip_code,
            "country": country,
        }
        plain_rows.append(plain_row)
        hashed_rows.append(hash_meta_row(plain_row))

        if primary_email and primary_phone:
            coverage["both_email_and_phone"] += 1
        elif primary_email:
            coverage["email_only"] += 1
        else:
            coverage["phone_only"] += 1

        country_counts[country] = country_counts.get(country, 0) + 1

    included_count = len(plain_rows)
    excluded_total = total_read - included_count
    consent_excluded = (
        exclusions["consent_missing"]
        + exclusions["consent_not_granted"]
        + exclusions["consent_revoked"]
        + exclusions["consent_unrecognized"]
        + exclusions["do_not_contact"]
    )

    mx_count = country_counts.get("MX", 0)
    report: dict[str, Any] = {
        "schema_version": "1.0",
        "audience_version": version,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source_kind": source_kind,
        "meta_columns": list(META_COLUMNS),
        "hashing_spec": {
            "algorithm": "SHA-256 (lowercase hex UTF-8)",
            "phone_prehash": "digits only including country code (no +)",
            "country_prehash": "lowercase ISO 3166-1 alpha-2",
            "empty_fields": "left empty (never hashed)",
        },
        "counts": {
            "total_contacts_read": total_read,
            "consented_candidates": consented_candidates,
            "included_exported": included_count,
            "excluded_total": excluded_total,
            "excluded_consent_gate": consent_excluded,
            "duplicates_removed": duplicates_removed,
            "invalid_emails_dropped": invalid_emails,
            "invalid_phones_dropped": invalid_phones,
        },
        "exclusions_by_reason": exclusions,
        "identifier_coverage": coverage,
        "country_breakdown": dict(sorted(country_counts.items())),
        "meta_readiness": {
            "minimum_custom_audience_viable": included_count >= 100,
            "recommended_lookalike_seed_mx_1000": mx_count >= 1000,
            "mx_consented_contacts": mx_count,
            "housing_special_ad_category_required": True,
            "notes": [
                "Zero contacts without affirmative marketing consent were exported.",
                "Real-estate campaigns on Meta require the Housing Special Ad Category (Special Ad Audiences + 15-mile/25km min radius).",
                "Manual review by Alejandro and approval by Caty required before any upload to Meta Ads Manager.",
            ],
        },
    }

    return PackagingResult(plain_rows=plain_rows, hashed_rows=hashed_rows, report=report)


def read_contacts_csv(csv_path: Path) -> list[dict[str, Any]]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            return []
        return [dict(row) for row in reader]


def read_contacts_sqlite(sqlite_path: Path) -> list[dict[str, Any]]:
    if not sqlite_path.exists():
        raise FileNotFoundError(
            f"Canonical CRM SQLite database not found at {sqlite_path}. "
            f"Wait for the CRM import or pass --csv <path>."
        )
    uri = f"file:{sqlite_path.resolve()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA query_only = ON;")
        tables = {
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
            ).fetchall()
        }
        if "contacts" not in tables:
            raise ValueError(
                f"SQLite database {sqlite_path} has no 'contacts' table (found: {sorted(tables)})."
            )

        rows = [dict(r) for r in conn.execute("SELECT * FROM contacts").fetchall()]

        # Optional normalized child tables support (if CRM uses contact_emails / contact_phones)
        by_id: dict[str, dict[str, Any]] = {}
        for row in rows:
            cid = row.get("id") or row.get("contact_id")
            if cid is not None:
                by_id[str(cid)] = row

        if "contact_emails" in tables and by_id:
            cols = {r[1] for r in conn.execute("PRAGMA table_info(contact_emails)").fetchall()}
            val_col = next((c for c in ("email", "value", "address") if c in cols), None)
            if val_col and "contact_id" in cols:
                for er in conn.execute(f"SELECT contact_id, {val_col} FROM contact_emails").fetchall():
                    target = by_id.get(str(er["contact_id"]))
                    if target is not None and er[val_col]:
                        existing = parse_multi_value(target.get("emails") or target.get("email"))
                        existing.append(str(er[val_col]))
                        target["emails"] = existing

        if "contact_phones" in tables and by_id:
            cols = {r[1] for r in conn.execute("PRAGMA table_info(contact_phones)").fetchall()}
            val_col = next((c for c in ("phone", "e164", "value", "number") if c in cols), None)
            if val_col and "contact_id" in cols:
                for pr in conn.execute(f"SELECT contact_id, {val_col} FROM contact_phones").fetchall():
                    target = by_id.get(str(pr["contact_id"]))
                    if target is not None and pr[val_col]:
                        existing = parse_multi_value(target.get("phones") or target.get("phone"))
                        existing.append(str(pr[val_col]))
                        target["phones"] = existing

        return rows
    finally:
        conn.close()


def _write_csv_private(path: Path, rows: Sequence[dict[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(META_COLUMNS), extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
    os.chmod(path, 0o600)


def write_packaging_outputs(
    result: PackagingResult,
    out_dir: Path,
    *,
    repo_root: Path | None = None,
) -> dict[str, Path]:
    """Write plaintext CSV, SHA-256 CSV, and non-PII validation report to private dir."""
    ensure_private_dir(out_dir, repo_root=repo_root)
    plain_path = out_dir / "meta_custom_audience_plain.csv"
    hashed_path = out_dir / "meta_custom_audience_sha256.csv"
    report_path = out_dir / "validation_report.json"

    _write_csv_private(plain_path, result.plain_rows)
    _write_csv_private(hashed_path, result.hashed_rows)

    report_path.write_text(
        json.dumps(result.report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    os.chmod(report_path, 0o600)

    return {
        "plain_csv": plain_path,
        "sha256_csv": hashed_path,
        "report_json": report_path,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Package consented CRM contacts into Meta Custom Audience CSVs (plaintext + SHA-256)."
    )
    src_group = parser.add_mutually_exclusive_group()
    src_group.add_argument(
        "--sqlite",
        type=Path,
        default=None,
        help=f"Path to CRM SQLite DB (default: {DEFAULT_SQLITE_PATH})",
    )
    src_group.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="Fallback CSV input path when crm.sqlite is not yet populated.",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help=f"Private output directory (default: {DEFAULT_PRIVATE_ADS_DIR}/exports/<version>).",
    )
    parser.add_argument(
        "--version",
        default=datetime.now(timezone.utc).strftime("aud-%Y%m%d-%H%M"),
        help="Audience version tag (e.g. aud-20261222-v1).",
    )
    parser.add_argument(
        "--include-synthetic",
        action="store_true",
        help="Include rows flagged is_synthetic=1 (ONLY for offline test dry-runs; default excludes them).",
    )
    parser.add_argument(
        "--register-ledger",
        action="store_true",
        help="Register this audience version as 'borrador' in the private ads ledger.",
    )
    parser.add_argument(
        "--audience-name",
        default="Lista clientes con consentimiento (Meta Custom Audience)",
        help="Human-readable label when registering in the ledger.",
    )
    args = parser.parse_args(argv)

    if args.csv is not None:
        rows = read_contacts_csv(args.csv.expanduser())
        source_kind = "csv"
    else:
        sqlite_path = (args.sqlite or DEFAULT_SQLITE_PATH).expanduser()
        rows = read_contacts_sqlite(sqlite_path)
        source_kind = "sqlite"

    result = package_contacts(
        rows,
        source_kind=source_kind,
        version=args.version,
        include_synthetic=args.include_synthetic,
    )

    # Ensure root private dir exists with chmod 700 first
    base_private = DEFAULT_PRIVATE_ADS_DIR.expanduser()
    if args.out_dir is None:
        ensure_private_dir(base_private)
        ensure_private_dir(base_private / "exports")
        target_dir = base_private / "exports" / args.version
    else:
        target_dir = args.out_dir.expanduser()

    paths = write_packaging_outputs(result, target_dir)

    if args.register_ledger:
        from scripts.ads.ledger import DEFAULT_LEDGER_PATH, register_audience_from_report

        register_audience_from_report(
            ledger_path=DEFAULT_LEDGER_PATH,
            report=result.report,
            audience_id=args.version,
            title=args.audience_name,
        )

    # Print strictly non-PII summary to stdout
    summary = {
        "ok": True,
        "version": args.version,
        "counts": result.report["counts"],
        "exclusions_by_reason": result.report["exclusions_by_reason"],
        "identifier_coverage": result.report["identifier_coverage"],
        "country_breakdown": result.report["country_breakdown"],
        "meta_readiness": result.report["meta_readiness"],
        "outputs": {k: str(v) for k, v in paths.items()},
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
