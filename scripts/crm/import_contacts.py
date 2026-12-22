#!/usr/bin/env python3
"""Caty Erhard CRM Contact Importer & SQLite Initializer.

Reads CSV, XLSX, and VCF/vCard files from the private export folder
(/Users/atina/.hermes/profiles/caty/crm/contacts-export/ by default) and
upserts contacts into /Users/atina/.hermes/profiles/caty/crm/crm.sqlite while
preserving ALL original columns losslessly in `raw_json`.

Privacy:
- NEVER prints contact names, phones, emails, notes, or raw values.
- Ensures parent directories are chmod 700 and crm.sqlite is chmod 600.
- Zero third-party Python dependencies (pure Python 3 stdlib; uses openpyxl
  only if installed, otherwise falls back to built-in OOXML zip/XML reader).
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import os
import quopri
import re
import sqlite3
import sys
import unicodedata
import uuid
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

HOME = Path.home()
DEFAULT_CRM_DIR = HOME / ".hermes/profiles/caty/crm"
DEFAULT_DB_PATH = DEFAULT_CRM_DIR / "crm.sqlite"
DEFAULT_EXPORT_DIR = DEFAULT_CRM_DIR / "contacts-export"
ZONES_JSON_PATH = Path(__file__).resolve().parent / "san_pedro_zones.json"

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS contacts (
  id                  TEXT PRIMARY KEY,
  full_name           TEXT NOT NULL,
  first_name          TEXT,
  last_name           TEXT,
  phones              TEXT NOT NULL DEFAULT '[]',
  primary_phone       TEXT,
  emails              TEXT NOT NULL DEFAULT '[]',
  primary_email       TEXT,
  birthday            TEXT,
  address             TEXT,
  colony              TEXT,
  city                TEXT,
  state               TEXT,
  zip                 TEXT,
  country             TEXT DEFAULT 'MX',
  zone                INTEGER CHECK (zone IS NULL OR (zone BETWEEN 1 AND 15)),
  label               TEXT,
  tags                TEXT NOT NULL DEFAULT '[]',
  notes               TEXT,
  source              TEXT,
  last_contacted      TEXT,
  marketing_consent   TEXT NOT NULL DEFAULT 'unknown'
                      CHECK (marketing_consent IN ('granted', 'denied', 'revoked', 'unknown')),
  consent_source      TEXT,
  consent_updated_at  TEXT,
  do_not_contact      INTEGER NOT NULL DEFAULT 0 CHECK (do_not_contact IN (0, 1)),
  is_synthetic        INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic IN (0, 1)),
  dedupe_key          TEXT UNIQUE,
  raw_json            TEXT NOT NULL DEFAULT '{}',
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_primary_phone ON contacts(primary_phone);
CREATE INDEX IF NOT EXISTS idx_contacts_primary_email ON contacts(primary_email);
CREATE INDEX IF NOT EXISTS idx_contacts_zone          ON contacts(zone);
CREATE INDEX IF NOT EXISTS idx_contacts_consent       ON contacts(marketing_consent, do_not_contact, is_synthetic);

CREATE TABLE IF NOT EXISTS properties (
  id                   TEXT PRIMARY KEY,
  reference_id         TEXT,
  title                TEXT,
  address              TEXT,
  colony               TEXT,
  zone                 INTEGER CHECK (zone IS NULL OR (zone BETWEEN 1 AND 15)),
  property_type        TEXT CHECK (property_type IS NULL OR property_type IN ('casa', 'departamento', 'terreno', 'oficina', 'bodega')),
  operation            TEXT CHECK (operation IS NULL OR operation IN ('venta', 'renta')),
  price                REAL,
  currency             TEXT CHECK (currency IS NULL OR currency IN ('MXN', 'USD')),
  m2_terreno           REAL,
  m2_construccion      REAL,
  recamaras            INTEGER,
  banos                REAL,
  estacionamientos     INTEGER,
  age_years            INTEGER,
  maintenance_fee      REAL,
  maintenance_currency TEXT CHECK (maintenance_currency IS NULL OR maintenance_currency IN ('MXN', 'USD')),
  status               TEXT NOT NULL DEFAULT 'borrador'
                       CHECK (status IN ('borrador', 'disponible', 'en_negociacion', 'vendida', 'rentada', 'pausada')),
  owner_contact_id     TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  owner_name           TEXT,
  owner_phone          TEXT,
  price_history_json   TEXT NOT NULL DEFAULT '[]',
  listed_at            TEXT,
  closed_at            TEXT,
  description          TEXT,
  photo_links_json     TEXT NOT NULL DEFAULT '[]',
  notes                TEXT,
  activity_log_json    TEXT NOT NULL DEFAULT '[]',
  source_hashes_json   TEXT NOT NULL DEFAULT '[]',
  is_synthetic         INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic IN (0, 1)),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_properties_zone         ON properties(zone);
CREATE INDEX IF NOT EXISTS idx_properties_status       ON properties(status);
CREATE INDEX IF NOT EXISTS idx_properties_operation    ON properties(operation);
CREATE INDEX IF NOT EXISTS idx_properties_owner        ON properties(owner_contact_id);

CREATE TABLE IF NOT EXISTS crm_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS import_runs (
  id            TEXT PRIMARY KEY,
  started_at    TEXT NOT NULL,
  finished_at   TEXT NOT NULL,
  source_path   TEXT NOT NULL,
  file_format   TEXT NOT NULL,
  rows_read     INTEGER NOT NULL DEFAULT 0,
  rows_inserted INTEGER NOT NULL DEFAULT 0,
  rows_updated  INTEGER NOT NULL DEFAULT 0,
  rows_skipped  INTEGER NOT NULL DEFAULT 0,
  notes         TEXT
);
"""


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def strip_accents(text: str) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def norm_key(header: str) -> str:
    cleaned = strip_accents(header or "").lower().strip()
    cleaned = re.sub(r"[^a-z0-9]+", "_", cleaned).strip("_")
    return cleaned


def load_zone_keywords() -> List[Tuple[int, List[str]]]:
    if not ZONES_JSON_PATH.exists():
        return []
    data = json.loads(ZONES_JSON_PATH.read_text(encoding="utf-8"))
    out: List[Tuple[int, List[str]]] = []
    for entry in data:
        z = int(entry["zone"])
        kws = [strip_accents(k).lower().strip() for k in entry.get("keywords", []) if k.strip()]
        if kws:
            out.append((z, kws))
    return out


ZONE_KEYWORDS = load_zone_keywords()


def detect_zone(zone_raw: Optional[str], colony: Optional[str], address: Optional[str]) -> Optional[int]:
    if zone_raw:
        m = re.search(r"\b(?:zona|zone|z)?\s*(1[0-5]|[1-9])\b", strip_accents(str(zone_raw)).lower())
        if m:
            z = int(m.group(1))
            if 1 <= z <= 15:
                return z

    haystack = strip_accents(f"{colony or ''} {address or ''}").lower()
    if not haystack.strip():
        return None

    m = re.search(r"\bzona\s*(1[0-5]|[1-9])\b", haystack)
    if m:
        return int(m.group(1))

    # Match longer keywords first to avoid substring collisions
    best_match: Optional[Tuple[int, int]] = None
    for z, kws in ZONE_KEYWORDS:
        for kw in kws:
            if kw and kw in haystack:
                if best_match is None or len(kw) > best_match[1]:
                    best_match = (z, len(kw))
    return best_match[0] if best_match else None


def normalize_phone_e164(raw: str, default_country: str = "MX") -> Optional[str]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    # Strip trailing extension like "ext 102", "x45"
    s = re.split(r"(?:\bext\.?|\bx)\s*\d+\s*$", s, flags=re.IGNORECASE)[0].strip()
    has_plus = s.startswith("+")
    digits = re.sub(r"\D", "", s)
    if not digits or len(digits) < 7 or len(digits) > 16:
        return None

    # 00 international prefix
    if not has_plus and digits.startswith("00") and len(digits) >= 10:
        digits = digits[2:]
        has_plus = True

    if has_plus:
        # Mexico legacy +52 1 + 10 digits -> +52 + 10 digits
        if digits.startswith("521") and len(digits) == 13:
            return f"+52{digits[3:]}"
        if digits.startswith("52") and len(digits) == 12:
            return f"+{digits}"
        if digits.startswith("1") and len(digits) == 11:
            return f"+{digits}"
        if 8 <= len(digits) <= 15:
            return f"+{digits}"
        return None

    # No explicit leading '+': apply Mexico (+52) defaults
    if default_country == "MX":
        if digits.startswith("521") and len(digits) == 13:
            return f"+52{digits[3:]}"
        if digits.startswith("52") and len(digits) == 12:
            return f"+{digits}"
        # Legacy Mexican dialing prefixes 044, 045, 01 before 10-digit national number
        if (digits.startswith("044") or digits.startswith("045")) and len(digits) == 13:
            return f"+52{digits[3:]}"
        if digits.startswith("01") and len(digits) == 12:
            return f"+52{digits[2:]}"
        if len(digits) == 10:
            return f"+52{digits}"
        # US/Canada 11-digit starting with 1
        if digits.startswith("1") and len(digits) == 11:
            return f"+{digits}"
        # 8-digit legacy Monterrey landline (rare) -> keep only if 10+ digits; skip ambiguous short strings
        return None

    if len(digits) == 10 and default_country == "US":
        return f"+1{digits}"
    if 10 <= len(digits) <= 15:
        return f"+{digits}"
    return None


def extract_phones(values: Iterable[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for val in values:
        if not val:
            continue
        # Google Contacts uses ":::" as multi-value separator
        parts = re.split(r":::|[;,\n/|]+", str(val))
        for p in parts:
            norm = normalize_phone_e164(p)
            if norm and norm not in seen:
                seen.add(norm)
                out.append(norm)
    return out


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")


def extract_emails(values: Iterable[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for val in values:
        if not val:
            continue
        for match in EMAIL_RE.findall(str(val)):
            e = match.strip().lower()
            if e and e not in seen:
                seen.add(e)
                out.append(e)
    return out


def extract_tags(values: Iterable[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for val in values:
        if not val:
            continue
        parts = re.split(r":::|[;,\n|]+", str(val))
        for p in parts:
            t = p.strip()
            # Clean Google Contacts "* myContacts" prefix
            if t.startswith("* "):
                t = t[2:].strip()
            if not t or t.lower() in ("mycontacts", "starred"):
                continue
            key = strip_accents(t).lower()
            if key not in seen:
                seen.add(key)
                out.append(t)
    return out


def normalize_date_str(raw: Any, allow_month_day_only: bool = False) -> Optional[str]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    # Excel serial date number (e.g. 34512)
    if re.fullmatch(r"\d{4,5}(?:\.\d+)?", s):
        try:
            serial = float(s)
            if 1000 <= serial <= 80000:
                base = dt.date(1899, 12, 30)
                return (base + dt.timedelta(days=int(serial))).isoformat()
        except Exception:
            pass
    # vCard --MMDD or --MM-DD
    if allow_month_day_only:
        m = re.fullmatch(r"--(\d{2})-?(\d{2})", s)
        if m:
            return f"--{m.group(1)}-{m.group(2)}"
    # YYYYMMDD
    m = re.fullmatch(r"(\d{4})(\d{2})(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    # ISO YYYY-MM-DD (with optional time)
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{2}:\d{2}(?::\d{2})?Z?))?", s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            # Apple iCloud uses year 1604 as a sentinel for birthdays without a year
            if allow_month_day_only and y == 1604:
                return f"--{mo:02d}-{d:02d}"
            return f"{y:04d}-{mo:02d}-{d:02d}"
    # DD/MM/YYYY or DD-MM-YYYY (Mexican default)
    m = re.fullmatch(r"(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})", s)
    if m:
        a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if a > 12 and 1 <= b <= 12:
            d, mo = a, b
        elif b > 12 and 1 <= a <= 12:
            mo, d = a, b
        else:
            # Default to DD/MM/YYYY for es-MX
            d, mo = a, b
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{mo:02d}-{d:02d}"
    return s[:32]


def normalize_consent(raw: Any) -> str:
    if raw is None:
        return "unknown"
    v = strip_accents(str(raw)).strip().lower()
    if not v:
        return "unknown"
    if v in ("1", "true", "yes", "si", "granted", "consented", "opt_in", "opt-in", "autorizado", "approved"):
        return "granted"
    if v in ("revoked", "opt_out", "opt-out", "unsubscribed", "baja", "revocado"):
        return "revoked"
    if v in ("0", "false", "no", "denied", "denegado", "no_autorizado", "no autorizado"):
        return "denied"
    return "unknown"


def normalize_bool_flag(raw: Any) -> int:
    if raw is None:
        return 0
    v = strip_accents(str(raw)).strip().lower()
    return 1 if v in ("1", "true", "yes", "si", "y", "suppressed", "unsubscribed", "opt_out", "opt-out") else 0


def infer_country(raw_country: Optional[str], phones: List[str]) -> str:
    if raw_country:
        c = strip_accents(raw_country).strip().upper()
        if c in ("MX", "MEX", "MEXICO"):
            return "MX"
        if c in ("US", "USA", "UNITED STATES", "ESTADOS UNIDOS", "EEUU"):
            return "US"
        if len(c) == 2 and c.isalpha():
            return c
    if phones:
        if phones[0].startswith("+52"):
            return "MX"
        if phones[0].startswith("+1"):
            return "US"
    return "MX"


# ---------- File Readers (CSV, XLSX, VCF) ----------

def read_csv_rows(path: Path) -> List[Dict[str, str]]:
    raw_bytes = path.read_bytes()
    text = None
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw_bytes.decode("utf-8", errors="replace")

    sample = text[:8192]
    delimiter = ","
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        delimiter = dialect.delimiter
    except csv.Error:
        first_line = sample.splitlines()[0] if sample.splitlines() else ""
        if first_line.count(";") > first_line.count(","):
            delimiter = ";"
        elif first_line.count("\t") > first_line.count(","):
            delimiter = "\t"

    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    rows: List[Dict[str, str]] = []
    for row in reader:
        cleaned: Dict[str, str] = {}
        for k, v in row.items():
            if k is None:
                continue
            key = str(k).strip()
            if not key:
                continue
            if isinstance(v, list):
                cleaned[key] = " ".join(str(x).strip() for x in v if x)
            else:
                cleaned[key] = (v or "").strip()
        if any(cleaned.values()):
            rows.append(cleaned)
    return rows


def _col_letters_to_index(letters: str) -> int:
    idx = 0
    for ch in letters.upper():
        if "A" <= ch <= "Z":
            idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def read_xlsx_rows_stdlib(path: Path) -> List[Dict[str, str]]:
    """Pure Python stdlib XLSX reader (no openpyxl required)."""
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                    shared_strings.append("".join(parts))

        # Find first worksheet
        sheet_names = sorted(
            n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            return []

        ws_root = ET.fromstring(zf.read(sheet_names[0]))
        grid: List[List[str]] = []
        for row_el in ws_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            row_cells: Dict[int, str] = {}
            max_col = -1
            for c_el in row_el:
                if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                    continue
                ref = c_el.attrib.get("r", "")
                m = re.match(r"([A-Za-z]+)", ref)
                col_idx = _col_letters_to_index(m.group(1)) if m else (max_col + 1)
                max_col = max(max_col, col_idx)
                cell_type = c_el.attrib.get("t", "")
                val = ""
                if cell_type == "inlineStr":
                    parts = [t.text or "" for t in c_el.iter() if t.tag.endswith("}t") or t.tag == "t"]
                    val = "".join(parts)
                else:
                    v_el = None
                    for child in c_el:
                        if child.tag.endswith("}v") or child.tag == "v":
                            v_el = child
                            break
                    if v_el is not None and v_el.text is not None:
                        if cell_type == "s":
                            si_idx = int(v_el.text)
                            val = shared_strings[si_idx] if 0 <= si_idx < len(shared_strings) else ""
                        elif cell_type == "b":
                            val = "true" if v_el.text == "1" else "false"
                        else:
                            val = v_el.text
                row_cells[col_idx] = val.strip()
            if max_col >= 0:
                row_list = [row_cells.get(i, "") for i in range(max_col + 1)]
                if any(row_list):
                    grid.append(row_list)

    if len(grid) < 2:
        return []
    headers = [h.strip() or f"col_{i+1}" for i, h in enumerate(grid[0])]
    rows: List[Dict[str, str]] = []
    for r in grid[1:]:
        row_dict: Dict[str, str] = {}
        for i, h in enumerate(headers):
            row_dict[h] = r[i].strip() if i < len(r) else ""
        if any(row_dict.values()):
            rows.append(row_dict)
    return rows


def read_xlsx_rows(path: Path) -> List[Dict[str, str]]:
    try:
        import openpyxl  # type: ignore
    except ImportError:
        return read_xlsx_rows_stdlib(path)

    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb.active
        rows_iter = ws.iter_rows(values_only=True)
        try:
            header_raw = next(rows_iter)
        except StopIteration:
            return []
        headers = [str(h).strip() if h is not None and str(h).strip() else f"col_{i+1}" for i, h in enumerate(header_raw)]
        rows: List[Dict[str, str]] = []
        for vals in rows_iter:
            row_dict: Dict[str, str] = {}
            for i, h in enumerate(headers):
                v = vals[i] if i < len(vals) else None
                if isinstance(v, (dt.datetime, dt.date)):
                    row_dict[h] = v.date().isoformat() if isinstance(v, dt.datetime) else v.isoformat()
                elif v is None:
                    row_dict[h] = ""
                else:
                    row_dict[h] = str(v).strip()
            if any(row_dict.values()):
                rows.append(row_dict)
        return rows
    finally:
        wb.close()


def _unescape_vcard(val: str) -> str:
    return (
        val.replace("\\n", "\n")
        .replace("\\N", "\n")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
    )


BINARY_VCARD_PROPS = frozenset({"PHOTO", "LOGO", "KEY", "SOUND"})


def read_vcf_rows(path: Path) -> List[Dict[str, Any]]:
    raw_bytes = path.read_bytes()
    text = None
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw_bytes.decode("utf-8", errors="replace")

    # Unfold folded vCard lines while skipping continuation lines of binary properties (PHOTO/LOGO/KEY/SOUND)
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    unfolded: List[str] = []
    skipping_binary = False
    for line in lines:
        if line.startswith(" ") or line.startswith("\t"):
            if skipping_binary:
                continue
            if unfolded:
                unfolded[-1] += line[1:]
        elif not skipping_binary and unfolded and unfolded[-1].endswith("=") and "QUOTED-PRINTABLE" in unfolded[-1].upper():
            # Soft line break in vCard 2.1 QUOTED-PRINTABLE
            unfolded[-1] = unfolded[-1][:-1] + line
        else:
            skipping_binary = False
            if ":" in line:
                left_hdr = line.split(":", 1)[0]
                hdr_parts = left_hdr.split(";")
                pname = hdr_parts[0].strip().split(".")[-1].upper()
                hparams = [p.strip().upper() for p in hdr_parts[1:]]
                if pname in BINARY_VCARD_PROPS or any(p in ("ENCODING=B", "ENCODING=BASE64") for p in hparams):
                    skipping_binary = True
                    continue
            unfolded.append(line)

    cards: List[Dict[str, Any]] = []
    current: Optional[Dict[str, Any]] = None

    for line in unfolded:
        upper = line.strip().upper()
        if upper == "BEGIN:VCARD":
            current = {
                "_vcard_props": {},
                "phones": [],
                "emails": [],
                "tags": [],
                "notes_parts": [],
                "addresses": [],
                "marketing_consents": [],
                "dnc_flags": [],
            }
            continue
        if upper == "END:VCARD":
            if current is not None:
                cards.append(current)
                current = None
            continue
        if current is None or ":" not in line:
            continue

        left, val = line.split(":", 1)
        # Strip Apple/iCloud group prefix like "item1.TEL"
        prop_parts = left.split(";")
        prop_name_full = prop_parts[0].strip()
        prop_name = prop_name_full.split(".")[-1].upper()
        params = [p.strip().upper() for p in prop_parts[1:]]

        # Decode QUOTED-PRINTABLE if flagged
        is_qp = any("QUOTED-PRINTABLE" in p for p in params)
        if is_qp:
            charset = "utf-8"
            for p in params:
                if p.startswith("CHARSET="):
                    charset = p.split("=", 1)[1].strip()
            try:
                val = quopri.decodestring(val.encode("latin-1", errors="ignore")).decode(charset, errors="replace")
            except Exception:
                pass

        val_clean = _unescape_vcard(val).strip()
        if not val_clean:
            continue

        # Skip binary blobs completely (do not store photo/logo/key/sound data)
        is_binary_prop = (
            prop_name in BINARY_VCARD_PROPS
            or any(p in ("ENCODING=B", "ENCODING=BASE64") for p in params)
            or val_clean.lower().startswith("data:image/")
        )
        if is_binary_prop:
            continue

        # Record lossless raw property
        raw_key = left.strip()
        if raw_key in current["_vcard_props"]:
            prev = current["_vcard_props"][raw_key]
            if isinstance(prev, list):
                prev.append(val_clean)
            else:
                current["_vcard_props"][raw_key] = [prev, val_clean]
        else:
            current["_vcard_props"][raw_key] = val_clean

        if prop_name == "FN":
            current["full_name"] = val_clean
        elif prop_name == "N":
            # Family;Given;Additional;Prefix;Suffix
            n_parts = [p.strip() for p in val.split(";")]
            last_n = _unescape_vcard(n_parts[0]) if len(n_parts) > 0 else ""
            first_n = _unescape_vcard(n_parts[1]) if len(n_parts) > 1 else ""
            add_n = _unescape_vcard(n_parts[2]) if len(n_parts) > 2 else ""
            current["first_name"] = " ".join(x for x in (first_n, add_n) if x).strip() or current.get("first_name")
            current["last_name"] = last_n or current.get("last_name")
        elif prop_name == "TEL":
            current["phones"].append(val_clean)
        elif prop_name == "EMAIL":
            current["emails"].append(val_clean)
        elif prop_name == "BDAY":
            current["birthday"] = val_clean
        elif prop_name == "ADR":
            # PO;Ext;Street;City;Region;Postal;Country
            a_parts = [_unescape_vcard(p).strip() for p in val.split(";")]
            street = a_parts[2] if len(a_parts) > 2 else ""
            ext = a_parts[1] if len(a_parts) > 1 else ""
            city = a_parts[3] if len(a_parts) > 3 else ""
            region = a_parts[4] if len(a_parts) > 4 else ""
            postal = a_parts[5] if len(a_parts) > 5 else ""
            country = a_parts[6] if len(a_parts) > 6 else ""
            addr_full = ", ".join(x for x in (street, ext, city, region, postal, country) if x)
            if addr_full:
                current["addresses"].append(addr_full)
            if ext and not current.get("colony"):
                current["colony"] = ext
            if city and not current.get("city"):
                current["city"] = city
            if region and not current.get("state"):
                current["state"] = region
            if postal and not current.get("zip"):
                current["zip"] = postal
            if country and not current.get("country"):
                current["country"] = country
        elif prop_name == "CATEGORIES":
            current["tags"].append(val_clean)
        elif prop_name == "NOTE":
            current["notes_parts"].append(val_clean)
        elif prop_name == "ORG":
            if not current.get("label"):
                current["org"] = val_clean.replace(";", " ").strip()
        elif prop_name == "X-LABEL" or prop_name == "X-CONTACT-TYPE":
            current["label"] = val_clean
        elif prop_name == "X-MARKETING-CONSENT":
            current["marketing_consents"].append(val_clean)
        elif prop_name in ("X-DO-NOT-CONTACT", "X-UNSUBSCRIBED"):
            current["dnc_flags"].append(val_clean)
        elif prop_name == "X-ZONE":
            current["zone"] = val_clean
        elif prop_name == "X-COLONY":
            current["colony"] = val_clean

    return cards


# ---------- Row Mapping to Canonical Contact (ordered tuples for deterministic precedence) ----------

FULL_NAME_KEYS = ("full_name", "name", "nombre_completo", "nombre_y_apellido", "contacto", "display_name", "fn")
FIRST_NAME_KEYS = ("first_name", "given_name", "nombre", "nombres", "primer_nombre")
MIDDLE_NAME_KEYS = ("middle_name", "additional_name", "segundo_nombre")
LAST_NAME_KEYS = ("last_name", "family_name", "apellido", "apellidos")
BIRTHDAY_KEYS = ("birthday", "cumpleanos", "fecha_de_nacimiento", "fecha_nacimiento", "dob", "birth_date", "bday")
ADDRESS_KEYS = ("address", "direccion", "domicilio", "street", "calle", "address_1_formatted", "address_1_street")
COLONY_KEYS = ("colony", "colonia", "fraccionamiento", "neighborhood", "barrio", "sector")
CITY_KEYS = ("city", "ciudad", "municipio", "address_1_city")
STATE_KEYS = ("state", "estado", "region", "address_1_region")
ZIP_KEYS = ("zip", "postal_code", "cp", "codigo_postal", "zip_code", "address_1_postal_code")
COUNTRY_KEYS = ("country", "pais", "country_code", "address_1_country")
ZONE_KEYS = ("zone", "zona", "zona_spgg", "zona_san_pedro")
LABEL_KEYS = ("label", "type", "tipo", "categoria", "category", "tipo_contacto", "tipo_de_contacto", "relacion", "role", "rol")
TAGS_KEYS = ("tags", "etiquetas", "group_membership", "grupos", "groups", "labels", "categories")
NOTES_KEYS = ("notes", "notas", "comentarios", "observaciones", "description", "descripcion", "note")
SOURCE_KEYS = ("source", "fuente", "origen", "canal")
LAST_CONTACTED_KEYS = ("last_contacted", "last_contacted_at", "ultimo_contacto", "ultima_interaccion", "fecha_ultimo_contacto")
CONSENT_KEYS = ("marketing_consent", "consent_marketing", "ads_consent", "consent", "consentimiento", "consentimiento_marketing", "opt_in", "consent_status")
CONSENT_SOURCE_KEYS = ("consent_source", "marketing_consent_source", "fuente_consentimiento")
CONSENT_AT_KEYS = ("consent_updated_at", "marketing_consent_at", "consent_date", "fecha_consentimiento")
DNC_KEYS = ("do_not_contact", "no_contactar", "unsubscribed", "opt_out", "suppressed", "baja")
CREATED_KEYS = ("created_at", "fecha_creacion", "fecha_de_creacion", "created")
UPDATED_KEYS = ("updated_at", "fecha_actualizacion", "updated")

# Strict consent restriction precedence: most restrictive always wins
# revoked > denied > unknown > granted
def combine_consents(values: Iterable[str]) -> str:
    normalized = [normalize_consent(v) for v in values if v is not None and str(v).strip()]
    if not normalized:
        return "unknown"
    if "revoked" in normalized:
        return "revoked"
    if "denied" in normalized:
        return "denied"
    if "unknown" in normalized:
        return "unknown"
    return "granted"


def merge_stored_and_incoming_consent(existing_consent: Optional[str], incoming_consent: Optional[str]) -> str:
    """Strictly conservative merge on re-import:
    - revoked ALWAYS sticks
    - denied NEVER upgrades to granted automatically during import
    - unknown upgrades to granted/denied/revoked
    """
    ex = normalize_consent(existing_consent)
    inc = normalize_consent(incoming_consent)
    if ex == "revoked" or inc == "revoked":
        return "revoked"
    if ex == "denied" or inc == "denied":
        return "denied"
    if ex == "granted" or inc == "granted":
        return "granted"
    return "unknown"


def _is_phone_header(nk: str) -> bool:
    if nk in ("phone", "phones", "telefono", "telefonos", "celular", "movil", "mobile", "whatsapp", "tel", "tel_1", "tel_2"):
        return True
    if ("phone" in nk or "telefono" in nk or "celular" in nk or "movil" in nk or "whatsapp" in nk) and not nk.endswith("_type") and not nk.endswith("_label"):
        return True
    return False


def _is_email_header(nk: str) -> bool:
    if nk in ("email", "emails", "correo", "correos", "e_mail", "mail"):
        return True
    if ("email" in nk or "e_mail" in nk or "correo" in nk) and not nk.endswith("_type") and not nk.endswith("_label"):
        return True
    return False


def map_tabular_row(raw_row: Dict[str, str], source_name: str, now_iso: str, is_synthetic: int) -> Optional[Dict[str, Any]]:
    by_norm: Dict[str, str] = {}
    phone_vals: List[str] = []
    email_vals: List[str] = []
    tag_vals: List[str] = []
    note_vals: List[str] = []
    consent_vals: List[str] = []
    dnc_vals: List[str] = []

    for orig_k, val in raw_row.items():
        if not val:
            continue
        nk = norm_key(orig_k)
        if nk not in by_norm:
            by_norm[nk] = val
        if _is_phone_header(nk):
            phone_vals.append(val)
        if _is_email_header(nk):
            email_vals.append(val)
        if nk in TAGS_KEYS:
            tag_vals.append(val)
        if nk in NOTES_KEYS:
            note_vals.append(val)
        if nk in CONSENT_KEYS:
            consent_vals.append(val)
        if nk in DNC_KEYS:
            dnc_vals.append(val)

    def pick(keys: Tuple[str, ...]) -> Optional[str]:
        for k in keys:
            if k in by_norm and by_norm[k]:
                return by_norm[k]
        return None

    first_name = pick(FIRST_NAME_KEYS)
    middle_name = pick(MIDDLE_NAME_KEYS)
    last_name = pick(LAST_NAME_KEYS)
    full_name = pick(FULL_NAME_KEYS)

    if not full_name:
        parts = [p for p in (first_name, middle_name, last_name) if p]
        full_name = " ".join(parts).strip()
    elif not first_name and not last_name:
        tokens = full_name.split()
        if len(tokens) >= 2:
            first_name = tokens[0]
            last_name = " ".join(tokens[1:])
        elif len(tokens) == 1:
            first_name = tokens[0]

    phones = extract_phones(phone_vals)
    emails = extract_emails(email_vals)

    if not full_name:
        if emails:
            full_name = emails[0].split("@")[0]
        elif phones:
            full_name = phones[0]
        else:
            return None

    colony = pick(COLONY_KEYS)
    address = pick(ADDRESS_KEYS)
    city = pick(CITY_KEYS)
    state = pick(STATE_KEYS)
    postal = pick(ZIP_KEYS)
    country = infer_country(pick(COUNTRY_KEYS), phones)
    zone = detect_zone(pick(ZONE_KEYS), colony, address)
    birthday = normalize_date_str(pick(BIRTHDAY_KEYS), allow_month_day_only=True)
    label = pick(LABEL_KEYS)
    tags = extract_tags(tag_vals)
    if not label and tags:
        label = tags[0]
    notes = "\n".join(dict.fromkeys(note_vals)) if note_vals else None
    source = pick(SOURCE_KEYS) or source_name
    last_contacted = normalize_date_str(pick(LAST_CONTACTED_KEYS))
    marketing_consent = combine_consents(consent_vals)
    consent_source = pick(CONSENT_SOURCE_KEYS)
    consent_updated_at = normalize_date_str(pick(CONSENT_AT_KEYS))
    do_not_contact = 1 if any(normalize_bool_flag(v) == 1 for v in dnc_vals) else 0
    if marketing_consent == "revoked":
        do_not_contact = 1
    created_at = normalize_date_str(pick(CREATED_KEYS)) or now_iso
    updated_at = normalize_date_str(pick(UPDATED_KEYS)) or now_iso

    return build_canonical_contact(
        full_name=full_name,
        first_name=first_name,
        last_name=last_name,
        phones=phones,
        emails=emails,
        birthday=birthday,
        address=address,
        colony=colony,
        city=city,
        state=state,
        postal=postal,
        country=country,
        zone=zone,
        label=label,
        tags=tags,
        notes=notes,
        source=source,
        last_contacted=last_contacted,
        marketing_consent=marketing_consent,
        consent_source=consent_source,
        consent_updated_at=consent_updated_at,
        do_not_contact=do_not_contact,
        is_synthetic=is_synthetic,
        raw_obj=raw_row,
        created_at=created_at,
        updated_at=updated_at,
    )


def map_vcard_row(card: Dict[str, Any], source_name: str, now_iso: str, is_synthetic: int) -> Optional[Dict[str, Any]]:
    first_name = card.get("first_name")
    last_name = card.get("last_name")
    full_name = (
        card.get("full_name")
        or " ".join(x for x in (first_name, last_name) if x).strip()
        or card.get("org")
    )
    if full_name and not first_name and not last_name:
        tokens = full_name.split()
        if len(tokens) >= 2:
            first_name = tokens[0]
            last_name = " ".join(tokens[1:])
        elif len(tokens) == 1:
            first_name = tokens[0]

    phones = extract_phones(card.get("phones", []))
    emails = extract_emails(card.get("emails", []))
    if not full_name:
        if emails:
            full_name = emails[0].split("@")[0]
        elif phones:
            full_name = phones[0]
        else:
            return None

    address = card["addresses"][0] if card.get("addresses") else None
    colony = card.get("colony")
    zone = detect_zone(card.get("zone"), colony, address)
    tags = extract_tags(card.get("tags", []))
    label = card.get("label") or (tags[0] if tags else None)
    notes = "\n".join(card.get("notes_parts", [])) or None
    marketing_consent = combine_consents(card.get("marketing_consents", []))
    do_not_contact = 1 if (marketing_consent == "revoked" or any(normalize_bool_flag(v) == 1 for v in card.get("dnc_flags", []))) else 0
    country = infer_country(card.get("country"), phones)

    return build_canonical_contact(
        full_name=full_name,
        first_name=first_name,
        last_name=last_name,
        phones=phones,
        emails=emails,
        birthday=normalize_date_str(card.get("birthday"), allow_month_day_only=True),
        address=address,
        colony=colony,
        city=card.get("city"),
        state=card.get("state"),
        postal=card.get("zip"),
        country=country,
        zone=zone,
        label=label,
        tags=tags,
        notes=notes,
        source=source_name,
        last_contacted=None,
        marketing_consent=marketing_consent,
        consent_source=None,
        consent_updated_at=None,
        do_not_contact=do_not_contact,
        is_synthetic=is_synthetic,
        raw_obj=card.get("_vcard_props", {}),
        created_at=now_iso,
        updated_at=now_iso,
    )


def norm_person_name(name: Optional[str]) -> str:
    if not name:
        return ""
    return re.sub(r"\s+", " ", strip_accents(name).lower().strip())


def names_compatible(existing_name: Optional[str], incoming_name: Optional[str]) -> bool:
    """Require compatible person names before merging contacts on shared phone/email.
    Prevents family members or coworkers sharing a landline/email from collapsing into one row.
    """
    a = norm_person_name(existing_name)
    b = norm_person_name(incoming_name)
    if not a or not b:
        return False
    if a == b:
        return True
    # Allow merging if one name is only a phone/email placeholder
    if a.startswith("+") or "@" in a or b.startswith("+") or "@" in b:
        return True
    a_tokens = [t for t in re.split(r"[^a-z0-9]+", a) if t]
    b_tokens = [t for t in re.split(r"[^a-z0-9]+", b) if t]
    if not a_tokens or not b_tokens:
        return False
    # Exact first-token match AND subset of tokens (e.g. "María Garza" vs "María Ejemplo Garza")
    a_set, b_set = set(a_tokens), set(b_tokens)
    if a_tokens[0] == b_tokens[0] and (a_set.issubset(b_set) or b_set.issubset(a_set)):
        return True
    return False


def compute_dedupe_key(
    full_name: str,
    primary_phone: Optional[str],
    primary_email: Optional[str],
    raw_obj: Dict[str, Any],
    is_synthetic: int = 0,
) -> str:
    prefix = "syn:" if is_synthetic else ""
    norm_name = norm_person_name(full_name)
    if primary_phone:
        return f"{prefix}phone:{primary_phone}:name:{norm_name}"
    if primary_email:
        return f"{prefix}email:{primary_email}:name:{norm_name}"
    raw_hash = hashlib.sha256(json.dumps(raw_obj, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:12]
    return f"{prefix}name:{norm_name}:{raw_hash}"


def build_canonical_contact(
    *,
    full_name: str,
    first_name: Optional[str],
    last_name: Optional[str],
    phones: List[str],
    emails: List[str],
    birthday: Optional[str],
    address: Optional[str],
    colony: Optional[str],
    city: Optional[str],
    state: Optional[str],
    postal: Optional[str],
    country: str,
    zone: Optional[int],
    label: Optional[str],
    tags: List[str],
    notes: Optional[str],
    source: str,
    last_contacted: Optional[str],
    marketing_consent: str,
    consent_source: Optional[str],
    consent_updated_at: Optional[str],
    do_not_contact: int,
    is_synthetic: int,
    raw_obj: Dict[str, Any],
    created_at: str,
    updated_at: str,
) -> Dict[str, Any]:
    primary_phone = phones[0] if phones else None
    primary_email = emails[0] if emails else None
    dedupe_key = compute_dedupe_key(full_name, primary_phone, primary_email, raw_obj, is_synthetic=is_synthetic)
    stable_id = ("cnt_syn_" if is_synthetic else "cnt_") + hashlib.sha256(dedupe_key.encode("utf-8")).hexdigest()[:16]
    return {
        "id": stable_id,
        "full_name": full_name.strip(),
        "first_name": first_name.strip() if first_name else None,
        "last_name": last_name.strip() if last_name else None,
        "phones": phones,
        "primary_phone": primary_phone,
        "emails": emails,
        "primary_email": primary_email,
        "birthday": birthday,
        "address": address,
        "colony": colony,
        "city": city,
        "state": state,
        "zip": postal,
        "country": country,
        "zone": zone,
        "label": label,
        "tags": tags,
        "notes": notes,
        "source": source,
        "last_contacted": last_contacted,
        "marketing_consent": marketing_consent,
        "consent_source": consent_source,
        "consent_updated_at": consent_updated_at,
        "do_not_contact": do_not_contact,
        "is_synthetic": is_synthetic,
        "dedupe_key": dedupe_key,
        "raw_obj": raw_obj,
        "created_at": created_at,
        "updated_at": updated_at,
    }


def ensure_db(db_path: Path, export_dir: Optional[Path] = None) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(db_path.parent, 0o700)
    if export_dir is not None:
        export_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(export_dir, 0o700)

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA_SQL)
    # Safe additive migration for pre-existing DBs lacking properties.is_synthetic
    prop_cols = {row["name"] for row in conn.execute("PRAGMA table_info(properties)").fetchall()}
    if "is_synthetic" not in prop_cols:
        conn.execute(
            "ALTER TABLE properties ADD COLUMN is_synthetic INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic IN (0, 1))"
        )
    if "reference_id" in prop_cols:
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_properties_reference_id ON properties(reference_id)"
        )
    conn.execute(
        "INSERT OR REPLACE INTO crm_meta(key, value) VALUES ('schema_version', '1')"
    )
    conn.commit()
    try:
        os.chmod(db_path, 0o600)
    except OSError:
        pass
    return conn


def merge_list(existing: List[str], incoming: List[str]) -> List[str]:
    seen = set(existing)
    out = list(existing)
    for item in incoming:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def wrap_raw_source(source_name: str, raw_obj: Dict[str, Any]) -> Dict[str, Any]:
    return {"_sources": [{"source": source_name, "row": raw_obj}]}


def merge_lossless_raw(existing_raw_json: Optional[str], source_name: str, incoming_raw: Dict[str, Any]) -> Dict[str, Any]:
    """Preserve every source's original row losslessly without overwriting colliding keys."""
    existing_obj = json.loads(existing_raw_json or "{}")
    if isinstance(existing_obj, dict) and isinstance(existing_obj.get("_sources"), list):
        sources_list = list(existing_obj["_sources"])
    elif isinstance(existing_obj, dict) and existing_obj:
        sources_list = [{"source": "legacy", "row": existing_obj}]
    else:
        sources_list = []

    entry = {"source": source_name, "row": incoming_raw}
    # Idempotent: avoid duplicating an identical (source, row) snapshot on re-import
    if entry not in sources_list:
        sources_list.append(entry)
    return {"_sources": sources_list}


def upsert_contacts(conn: sqlite3.Connection, records: List[Dict[str, Any]], now_iso: str) -> Tuple[int, int]:
    inserted = 0
    updated = 0
    cur = conn.cursor()

    for rec in records:
        syn = rec["is_synthetic"]
        existing = cur.execute(
            "SELECT * FROM contacts WHERE dedupe_key = ? AND is_synthetic = ?",
            (rec["dedupe_key"], syn),
        ).fetchone()
        if existing is None and rec["primary_phone"]:
            candidates = cur.execute(
                "SELECT * FROM contacts WHERE primary_phone = ? AND is_synthetic = ?",
                (rec["primary_phone"], syn),
            ).fetchall()
            for cand in candidates:
                if names_compatible(cand["full_name"], rec["full_name"]):
                    existing = cand
                    break
        if existing is None and rec["primary_email"]:
            candidates = cur.execute(
                "SELECT * FROM contacts WHERE primary_email = ? AND is_synthetic = ?",
                (rec["primary_email"], syn),
            ).fetchall()
            for cand in candidates:
                if names_compatible(cand["full_name"], rec["full_name"]):
                    existing = cand
                    break

        if existing is None:
            raw_wrapped = wrap_raw_source(rec["source"] or "import", rec["raw_obj"])
            cur.execute(
                """
                INSERT INTO contacts (
                  id, full_name, first_name, last_name,
                  phones, primary_phone, emails, primary_email,
                  birthday, address, colony, city, state, zip, country, zone,
                  label, tags, notes, source, last_contacted,
                  marketing_consent, consent_source, consent_updated_at,
                  do_not_contact, is_synthetic, dedupe_key, raw_json,
                  created_at, updated_at
                ) VALUES (
                  ?, ?, ?, ?,
                  ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?, ?,
                  ?, ?, ?,
                  ?, ?, ?, ?,
                  ?, ?
                )
                """,
                (
                    rec["id"],
                    rec["full_name"],
                    rec["first_name"],
                    rec["last_name"],
                    json.dumps(rec["phones"], ensure_ascii=False),
                    rec["primary_phone"],
                    json.dumps(rec["emails"], ensure_ascii=False),
                    rec["primary_email"],
                    rec["birthday"],
                    rec["address"],
                    rec["colony"],
                    rec["city"],
                    rec["state"],
                    rec["zip"],
                    rec["country"],
                    rec["zone"],
                    rec["label"],
                    json.dumps(rec["tags"], ensure_ascii=False),
                    rec["notes"],
                    rec["source"],
                    rec["last_contacted"],
                    rec["marketing_consent"],
                    rec["consent_source"],
                    rec["consent_updated_at"],
                    rec["do_not_contact"],
                    rec["is_synthetic"],
                    rec["dedupe_key"],
                    json.dumps(raw_wrapped, ensure_ascii=False),
                    rec["created_at"],
                    rec["updated_at"],
                ),
            )
            inserted += 1
        else:
            merged_phones = merge_list(json.loads(existing["phones"] or "[]"), rec["phones"])
            merged_emails = merge_list(json.loads(existing["emails"] or "[]"), rec["emails"])
            merged_tags = merge_list(json.loads(existing["tags"] or "[]"), rec["tags"])
            merged_raw = merge_lossless_raw(existing["raw_json"], rec["source"] or "import", rec["raw_obj"])

            final_consent = merge_stored_and_incoming_consent(
                existing["marketing_consent"], rec["marketing_consent"]
            )
            final_dnc = 1 if (existing["do_not_contact"] == 1 or rec["do_not_contact"] == 1 or final_consent == "revoked") else 0

            # Preserve the richer (longer) full_name instead of blindly overwriting
            ex_name = (existing["full_name"] or "").strip()
            in_name = (rec["full_name"] or "").strip()
            final_full_name = in_name if len(in_name) > len(ex_name) else (ex_name or in_name)

            # Keep richer notes if both exist and differ
            ex_notes = (existing["notes"] or "").strip()
            in_notes = (rec["notes"] or "").strip()
            if ex_notes and in_notes and in_notes not in ex_notes:
                final_notes = f"{ex_notes}\n---\n{in_notes}"
            else:
                final_notes = in_notes or ex_notes or None

            cur.execute(
                """
                UPDATE contacts SET
                  full_name = ?,
                  first_name = ?,
                  last_name = ?,
                  phones = ?,
                  primary_phone = ?,
                  emails = ?,
                  primary_email = ?,
                  birthday = ?,
                  address = ?,
                  colony = ?,
                  city = ?,
                  state = ?,
                  zip = ?,
                  country = ?,
                  zone = ?,
                  label = ?,
                  tags = ?,
                  notes = ?,
                  source = ?,
                  last_contacted = ?,
                  marketing_consent = ?,
                  consent_source = ?,
                  consent_updated_at = ?,
                  do_not_contact = ?,
                  raw_json = ?,
                  updated_at = ?
                WHERE id = ? AND is_synthetic = ?
                """,
                (
                    final_full_name,
                    existing["first_name"] or rec["first_name"],
                    existing["last_name"] or rec["last_name"],
                    json.dumps(merged_phones, ensure_ascii=False),
                    merged_phones[0] if merged_phones else None,
                    json.dumps(merged_emails, ensure_ascii=False),
                    merged_emails[0] if merged_emails else None,
                    existing["birthday"] or rec["birthday"],
                    existing["address"] or rec["address"],
                    existing["colony"] or rec["colony"],
                    existing["city"] or rec["city"],
                    existing["state"] or rec["state"],
                    existing["zip"] or rec["zip"],
                    existing["country"] or rec["country"],
                    existing["zone"] if existing["zone"] is not None else rec["zone"],
                    existing["label"] or rec["label"],
                    json.dumps(merged_tags, ensure_ascii=False),
                    final_notes,
                    existing["source"] or rec["source"],
                    rec["last_contacted"] or existing["last_contacted"],
                    final_consent,
                    rec["consent_source"] or existing["consent_source"],
                    rec["consent_updated_at"] or existing["consent_updated_at"],
                    final_dnc,
                    json.dumps(merged_raw, ensure_ascii=False),
                    now_iso,
                    existing["id"],
                    syn,
                ),
            )
            updated += 1

    return inserted, updated


def discover_input_files(input_path: Path) -> List[Path]:
    supported = {".csv", ".xlsx", ".vcf", ".vcard"}
    if input_path.is_file():
        return [input_path] if input_path.suffix.lower() in supported else []
    if input_path.is_dir():
        return sorted(
            p for p in input_path.iterdir()
            if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in supported
        )
    return []


def import_file(
    conn: sqlite3.Connection,
    file_path: Path,
    *,
    source_override: Optional[str],
    dry_run: bool,
    is_synthetic: int,
) -> Dict[str, Any]:
    started_at = utc_now_iso()
    ext = file_path.suffix.lower()
    source_name = source_override or file_path.name
    records: List[Dict[str, Any]] = []
    skipped = 0

    if ext == ".csv":
        fmt = "csv"
        raw_rows = read_csv_rows(file_path)
        for row in raw_rows:
            mapped = map_tabular_row(row, source_name, started_at, is_synthetic)
            if mapped:
                records.append(mapped)
            else:
                skipped += 1
    elif ext == ".xlsx":
        fmt = "xlsx"
        raw_rows = read_xlsx_rows(file_path)
        for row in raw_rows:
            mapped = map_tabular_row(row, source_name, started_at, is_synthetic)
            if mapped:
                records.append(mapped)
            else:
                skipped += 1
    elif ext in (".vcf", ".vcard"):
        fmt = "vcf"
        cards = read_vcf_rows(file_path)
        for card in cards:
            mapped = map_vcard_row(card, source_name, started_at, is_synthetic)
            if mapped:
                records.append(mapped)
            else:
                skipped += 1
    else:
        raise ValueError(f"Unsupported format: {ext}")

    rows_read = len(records) + skipped
    inserted = 0
    updated = 0
    finished_at = utc_now_iso()

    if not dry_run:
        with conn:
            inserted, updated = upsert_contacts(conn, records, finished_at)
            conn.execute(
                """
                INSERT INTO import_runs (
                  id, started_at, finished_at, source_path, file_format,
                  rows_read, rows_inserted, rows_updated, rows_skipped, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"imp_{uuid.uuid4().hex[:12]}",
                    started_at,
                    finished_at,
                    file_path.name,
                    fmt,
                    rows_read,
                    inserted,
                    updated,
                    skipped,
                    "synthetic" if is_synthetic else None,
                ),
            )
            conn.execute("INSERT OR REPLACE INTO crm_meta(key, value) VALUES ('last_import_at', ?)", (finished_at,))
            conn.execute("INSERT OR REPLACE INTO crm_meta(key, value) VALUES ('last_import_source', ?)", (file_path.name,))

    return {
        "file": file_path.name,
        "format": fmt,
        "rows_read": rows_read,
        "rows_inserted": inserted,
        "rows_updated": updated,
        "rows_skipped": skipped,
        "dry_run": dry_run,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Initialize Caty CRM SQLite and import CSV/XLSX/VCF contacts.")
    ap.add_argument("--db", default=str(DEFAULT_DB_PATH), help="Path to SQLite DB (default: ~/.hermes/profiles/caty/crm/crm.sqlite)")
    ap.add_argument("--input", default=str(DEFAULT_EXPORT_DIR), help="Export file or folder (CSV/XLSX/VCF)")
    ap.add_argument("--source", default=None, help="Optional source tag override")
    ap.add_argument("--init-only", action="store_true", help="Only initialize folders and SQLite schema")
    ap.add_argument("--dry-run", action="store_true", help="Parse and count without writing to SQLite")
    ap.add_argument("--synthetic", action="store_true", help="Mark imported rows as is_synthetic=1 (tests only)")
    args = ap.parse_args()

    db_path = Path(args.db).expanduser().resolve()
    input_path = Path(args.input).expanduser().resolve()
    export_dir = input_path if (input_path.is_dir() or not input_path.suffix) else None

    conn = ensure_db(db_path, export_dir=export_dir)
    try:
        if args.init_only:
            c_count = conn.execute("SELECT COUNT(*) FROM contacts").fetchone()[0]
            p_count = conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0]
            print(json.dumps({
                "ok": True,
                "mode": "init-only",
                "db": str(db_path),
                "contacts_total": c_count,
                "properties_total": p_count,
            }))
            return 0

        files = discover_input_files(input_path)
        if not files:
            c_count = conn.execute("SELECT COUNT(*) FROM contacts").fetchone()[0]
            p_count = conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0]
            print(json.dumps({
                "ok": True,
                "files_processed": 0,
                "message": "No CSV/XLSX/VCF files found in export folder yet; schema is initialized and ready.",
                "export_dir": str(input_path),
                "contacts_total": c_count,
                "properties_total": p_count,
            }))
            return 0

        results = []
        for f in files:
            results.append(
                import_file(
                    conn,
                    f,
                    source_override=args.source,
                    dry_run=args.dry_run,
                    is_synthetic=1 if args.synthetic else 0,
                )
            )

        c_count = conn.execute("SELECT COUNT(*) FROM contacts").fetchone()[0]
        p_count = conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0]
        print(json.dumps({
            "ok": True,
            "files_processed": len(results),
            "results": results,
            "contacts_total": c_count,
            "properties_total": p_count,
        }))
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
