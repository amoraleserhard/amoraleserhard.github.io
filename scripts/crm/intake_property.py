#!/usr/bin/env python3
"""Caty Erhard CRM — Property Document Intake & Upsert Script.

Accepts a structured JSON file (--json-file) and/or raw Spanish text (--text-file)
extracted from a forwarded listing sheet, PDF, OCR, or WhatsApp message, matches it
to an existing property in crm.sqlite or creates a new one, optionally rebuilds the
encrypted vault (--rebuild-vault), and emits a single non-PII JSON summary line.

Invariants:
- NEVER invents or infers values missing from the document (missing => NULL).
- New status comes ONLY from the document; otherwise uses 'borrador' (draft, does not
  imply availability).
- NEVER creates a contact when matching owner; links owner_contact_id only on a
  confident match, otherwise stores owner_name (and optional owner_phone) text.
- NEVER prints PII or the vault passphrase to stdout/stderr.
- Pure Python 3 stdlib + sibling scripts/crm/import_contacts.py.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from import_contacts import (  # noqa: E402
    DEFAULT_DB_PATH,
    ZONES_JSON_PATH,
    ZONE_KEYWORDS,
    ensure_db,
    names_compatible,
    norm_person_name,
    normalize_phone_e164,
    strip_accents,
    utc_now_iso,
)

HOME = Path.home()
DEFAULT_PASSPHRASE_FILE = HOME / ".hermes/profiles/caty/workspace/.crm_passphrase"
DEFAULT_VAULT_OUT = REPO_ROOT / "public/data/crm-vault.enc"
VAULT_BUILDER = SCRIPT_DIR / "build_vault.mjs"

ALLOWED_PROPERTY_TYPES = ("casa", "departamento", "terreno", "oficina", "bodega")
ALLOWED_OPERATIONS = ("venta", "renta")
ALLOWED_CURRENCIES = ("MXN", "USD")
ALLOWED_STATUSES = ("borrador", "disponible", "en_negociacion", "vendida", "rentada", "pausada")
DRAFT_STATUS = "borrador"

PROPERTIES_V2_SQL = """
CREATE TABLE properties_v2 (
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
"""

PROPERTIES_INDEXES_SQL = """
CREATE INDEX IF NOT EXISTS idx_properties_zone         ON properties(zone);
CREATE INDEX IF NOT EXISTS idx_properties_status       ON properties(status);
CREATE INDEX IF NOT EXISTS idx_properties_operation    ON properties(operation);
CREATE INDEX IF NOT EXISTS idx_properties_owner        ON properties(owner_contact_id);
CREATE INDEX IF NOT EXISTS idx_properties_reference_id ON properties(reference_id);
"""

TRACKED_FIELDS = (
    "reference_id",
    "title",
    "address",
    "colony",
    "zone",
    "property_type",
    "operation",
    "price",
    "currency",
    "m2_terreno",
    "m2_construccion",
    "recamaras",
    "banos",
    "estacionamientos",
    "age_years",
    "maintenance_fee",
    "maintenance_currency",
    "description",
    "status",
    "owner_contact_id",
)

UPDATABLE_SCALAR_FIELDS = (
    "reference_id",
    "title",
    "address",
    "colony",
    "zone",
    "property_type",
    "operation",
    "price",
    "currency",
    "m2_terreno",
    "m2_construccion",
    "recamaras",
    "banos",
    "estacionamientos",
    "age_years",
    "maintenance_fee",
    "maintenance_currency",
    "status",
    "owner_contact_id",
    "owner_name",
    "owner_phone",
    "listed_at",
    "closed_at",
    "description",
    "notes",
)


# ---------- Schema Migration ----------

def ensure_properties_schema(conn: sqlite3.Connection) -> None:
    """Idempotently migrate pre-existing properties tables to support nullable fields,
    draft status 'borrador', reference_id, owner_name, owner_phone, and source_hashes_json.
    """
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'properties'"
    ).fetchone()
    if row is None:
        return
    ddl = row["sql"] or ""
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(properties)").fetchall()}
    needed_cols = {"reference_id", "owner_name", "owner_phone", "source_hashes_json", "is_synthetic"}
    has_borrador = "'borrador'" in ddl
    has_not_null_addr = bool(re.search(r"\baddress\s+TEXT\s+NOT\s+NULL\b", ddl, re.IGNORECASE))
    has_not_null_type = bool(re.search(r"\bproperty_type\s+TEXT\s+NOT\s+NULL\b", ddl, re.IGNORECASE))

    if needed_cols.issubset(cols) and has_borrador and not has_not_null_addr and not has_not_null_type:
        conn.executescript(PROPERTIES_INDEXES_SQL)
        return

    # Atomic table rebuild preserving all existing rows
    conn.commit()
    conn.execute("PRAGMA foreign_keys = OFF")
    try:
        conn.execute("BEGIN")
        conn.execute("DROP TABLE IF EXISTS properties_v2")
        conn.execute(PROPERTIES_V2_SQL)
        new_cols = [r["name"] for r in conn.execute("PRAGMA table_info(properties_v2)").fetchall()]
        common_cols = [c for c in new_cols if c in cols]
        cols_csv = ", ".join(common_cols)
        conn.execute(f"INSERT INTO properties_v2 ({cols_csv}) SELECT {cols_csv} FROM properties")
        conn.execute("DROP TABLE properties")
        conn.execute("ALTER TABLE properties_v2 RENAME TO properties")
        for stmt in PROPERTIES_INDEXES_SQL.strip().split(";"):
            s = stmt.strip()
            if s:
                conn.execute(s)
        conn.execute("INSERT OR REPLACE INTO crm_meta(key, value) VALUES ('schema_version', '2')")
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise
    finally:
        conn.execute("PRAGMA foreign_keys = ON")


# ---------- Normalization Helpers ----------

ADDRESS_ABBREV_MAP = (
    (r"\bavda\.?\b", "avenida"),
    (r"\bav\.?\b", "avenida"),
    (r"\bcalz\.?\b", "calzada"),
    (r"\bczda\.?\b", "calzada"),
    (r"\bcto\.?\b", "circuito"),
    (r"\bcirc\.?\b", "circuito"),
    (r"\bblvd\.?\b", "boulevard"),
    (r"\bbulevar\b", "boulevard"),
    (r"\bcol\.?\b", "colonia"),
    (r"\bfracc?\.?\b", "fraccionamiento"),
    (r"\bpriv\.?\b", "privada"),
    (r"\bprol\.?\b", "prolongacion"),
    (r"\bpte\.?\b", "poniente"),
    (r"\bote\.?\b", "oriente"),
    (r"\bnte\.?\b", "norte"),
    (r"\bsta\.?\b", "santa"),
    (r"\bsto\.?\b", "santo"),
    (r"\bsn\.?\b", "san"),
    (r"\bdr\.?\b", "doctor"),
    (r"\bing\.?\b", "ingeniero"),
    (r"\blic\.?\b", "licenciado"),
    (r"\bgral\.?\b", "general"),
    (r"\bdpto\.?\b", "int"),
    (r"\bdepto\.?\b", "int"),
    (r"\binterior\b", "int"),
    (r"\bapt\.?\b", "int"),
    (r"\bspgg\b", "san pedro garza garcia"),
)

TRAILING_GEO_SUFFIXES = (
    r"\bsan pedro garza garcia\b",
    r"\bsan pedro\b",
    r"\bnuevo leon\b",
    r"\bn\s*l\b",
    r"\bmexico\b",
    r"\bmx\b",
    r"\bc\s*p\s*\d{5}\b",
    r"\b66\d{3}\b",
)


def normalize_address(address: Optional[str], colony: Optional[str] = None) -> str:
    """Normalize Mexican Spanish street address for accent-, punctuation-, and
    abbreviation-tolerant matching.
    """
    if not address:
        return ""
    s = strip_accents(str(address)).lower().strip()
    if not s:
        return ""

    # Replace punctuation (keep alphanumerics and spaces)
    s = re.sub(r"[#°º.,;:/\\\-()\"']+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()

    for pattern, repl in ADDRESS_ABBREV_MAP:
        s = re.sub(pattern, repl, s)

    # Drop filler "numero" words before digits (e.g. "no 450" -> "450")
    s = re.sub(r"\b(?:no|num|numero|nro)\s+(?=\d)", "", s)

    # Strip trailing geographic boilerplate
    for pat in TRAILING_GEO_SUFFIXES:
        s = re.sub(pat, " ", s)

    # If colony is known separately, strip a trailing "colonia <colony>" or "<colony>"
    if colony:
        col_norm = strip_accents(str(colony)).lower().strip()
        col_norm = re.sub(r"[.,;:/\\\-()\"']+", " ", col_norm)
        for pattern, repl in ADDRESS_ABBREV_MAP:
            col_norm = re.sub(pattern, repl, col_norm)
        col_norm = re.sub(r"\b(?:colonia|fraccionamiento)\b", "", col_norm)
        col_norm = re.sub(r"\s+", " ", col_norm).strip()
        if col_norm:
            s = re.sub(rf"\b(?:colonia|fraccionamiento)?\s*{re.escape(col_norm)}\s*$", "", s)

    # Also remove standalone trailing "colonia" if stripped
    s = re.sub(r"\b(?:colonia|fraccionamiento)\s*$", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def address_has_street_number(norm_addr: str) -> bool:
    return bool(re.search(r"\b\d+[a-z]?\b", norm_addr))


def normalize_colony(colony: Optional[str]) -> str:
    if not colony:
        return ""
    s = strip_accents(str(colony)).lower().strip()
    s = re.sub(r"^(?:col\.?|colonia|fracc?\.?|fraccionamiento)\s+", "", s)
    s = re.sub(r"[.,;:/\\\-()\"']+", " ", s)
    for pattern, repl in ADDRESS_ABBREV_MAP:
        s = re.sub(pattern, repl, s)
    return re.sub(r"\s+", " ", s).strip()


def normalize_reference_id(ref: Optional[str]) -> Optional[str]:
    if ref is None:
        return None
    s = str(ref).strip()
    if not s:
        return None
    s = re.sub(r"^#\s*", "", s).strip()
    return s[:64] if s else None


def normalize_property_type(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = strip_accents(str(raw)).lower().strip()
    if not s:
        return None
    if s in ALLOWED_PROPERTY_TYPES:
        return s
    if re.search(r"\b(?:casa|residencia|townhouse|villa|quinta|chalet)\b", s):
        return "casa"
    if re.search(r"\b(?:departamento|depto|depa|penthouse|ph|loft|apartamento)\b", s):
        return "departamento"
    if re.search(r"\b(?:terreno|lote|predio)\b", s):
        return "terreno"
    if re.search(r"\b(?:oficina|oficinas|despacho)\b", s):
        return "oficina"
    if re.search(r"\b(?:bodega|nave\s+industrial|almacen)\b", s):
        return "bodega"
    return None


def normalize_operation(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = strip_accents(str(raw)).lower().strip()
    if not s:
        return None
    if s in ALLOWED_OPERATIONS:
        return s
    has_venta = bool(re.search(r"\b(?:venta|vende|compra|for\s+sale|sale)\b", s))
    has_renta = bool(re.search(r"\b(?:renta|arrendamiento|alquiler|for\s+rent|rent)\b", s))
    if has_venta and not has_renta:
        return "venta"
    if has_renta and not has_venta:
        return "renta"
    return None


def normalize_currency(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = strip_accents(str(raw)).lower().strip()
    if not s:
        return None
    if s in ("mxn", "mn", "m.n.", "m.n", "pesos", "peso", "mdp", "mxp", "mx$"):
        return "MXN"
    if s in ("usd", "us$", "usd$", "dolares", "dolar", "dlls", "dls", "u.s.d."):
        return "USD"
    if re.search(r"\b(?:usd|dolares|dolar|dlls|dls)\b|us\$", s):
        return "USD"
    if re.search(r"\b(?:mxn|m\.?\s*n\.?|pesos|mdp|mxp)\b|mx\$", s):
        return "MXN"
    return None


def normalize_status(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = strip_accents(str(raw)).lower().strip()
    if not s:
        return None
    if s in ALLOWED_STATUSES:
        return s
    if re.search(r"\b(?:disponible|activa|activo|en\s+mercado|available)\b", s):
        return "disponible"
    if re.search(r"\b(?:negociacion|apartada|apartado|en\s+proceso|oferta|in\s+negotiation)\b", s):
        return "en_negociacion"
    if re.search(r"\b(?:vendida|vendido|sold)\b", s):
        return "vendida"
    if re.search(r"\b(?:rentada|rentado|arrendada|rented)\b", s):
        return "rentada"
    if re.search(r"\b(?:pausada|pausado|suspendida|suspendido|retirada|retirado|paused)\b", s):
        return "pausada"
    if re.search(r"\b(?:borrador|por\s+verificar|draft|pendiente)\b", s):
        return "borrador"
    return None


def parse_number_token(raw: str) -> Optional[float]:
    """Parse numeric values with comma/decimal separators (es-MX / en-US)."""
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    s = re.sub(r"[^\d.,]", "", s)
    if not s:
        return None
    # Distinguish thousands comma from decimal comma
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            # 1.250.000,50 -> European style
            s = s.replace(".", "").replace(",", ".")
        else:
            # 1,250,000.50 -> MX/US style
            s = s.replace(",", "")
    elif "," in s:
        parts = s.split(",")
        if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3):
            s = s.replace(",", "")
        else:
            s = s.replace(",", ".")
    elif s.count(".") > 1:
        s = s.replace(".", "")
    try:
        val = float(s)
        return val if val >= 0 else None
    except ValueError:
        return None


def parse_price_and_currency(raw: str) -> Tuple[Optional[float], Optional[str]]:
    """Parse a price expression like '$24,500,000 MXN', '$24.5 MDP', 'USD $1.2M', '$45,000/mes'.
    Returns (price, currency) where currency is None unless explicitly stated.
    """
    if not raw:
        return None, None
    s = strip_accents(str(raw)).strip()
    if not s:
        return None, None

    currency = normalize_currency(s)

    # Check millions shorthand: "24.5 millones", "24.5M", "24.5 MDP", "1.25 M USD"
    # Guard against matching "m.n." (moneda nacional) or thousands-formatted numbers like "45,000 m.n."
    m_mil = re.search(
        r"(?:us\$|mx\$|\$|usd|mxn)?\s*(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)\s*(?:millones|millon|mdp|mm|m(?!\.?\s*n\b))\b",
        s,
        re.IGNORECASE,
    )
    if m_mil:
        num = parse_number_token(m_mil.group(1))
        if num is not None and num > 0:
            if re.search(r"\bmdp\b", s, re.IGNORECASE) and currency is None:
                currency = "MXN"
            return round(num * 1_000_000, 2), currency

    # Check thousands shorthand: "45k", "45 mil"
    m_k = re.search(
        r"(?:us\$|mx\$|\$|usd|mxn)?\s*(\d{1,4}(?:[.,]\d{1,2})?)(?!\d)\s*(?:mil|k)\b",
        s,
        re.IGNORECASE,
    )
    if m_k:
        num = parse_number_token(m_k.group(1))
        if num is not None and num > 0:
            return round(num * 1_000, 2), currency

    # Standard numeric amount
    m_std = re.search(
        r"(?:us\$|mx\$|\$)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)",
        s,
        re.IGNORECASE,
    )
    if m_std:
        num = parse_number_token(m_std.group(1))
        if num is not None and num > 0:
            return round(num, 2), currency

    return None, currency


def detect_zone_strict(zone_raw: Optional[Any], colony: Optional[str], address: Optional[str], extra_text: Optional[str] = None) -> Optional[int]:
    """Map zone to 1-15 using scripts/crm/san_pedro_zones.json with word boundaries."""
    if zone_raw is not None:
        if isinstance(zone_raw, int) and 1 <= zone_raw <= 15:
            return zone_raw
        m = re.search(r"\b(?:zona|zone|z)?\s*(1[0-5]|[1-9])\b", strip_accents(str(zone_raw)).lower())
        if m:
            z = int(m.group(1))
            if 1 <= z <= 15:
                return z

    # Search colony + address first, then extra_text
    for haystack_raw in (f"{colony or ''} {address or ''}", extra_text or ""):
        haystack = strip_accents(haystack_raw).lower().strip()
        if not haystack:
            continue
        m = re.search(r"\b(?:zona|zone)\s*(1[0-5]|[1-9])\b", haystack)
        if m:
            return int(m.group(1))

        best_match: Optional[Tuple[int, int]] = None
        for z, kws in ZONE_KEYWORDS:
            for kw in kws:
                if not kw:
                    continue
                if re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", haystack):
                    if best_match is None or len(kw) > best_match[1]:
                        best_match = (z, len(kw))
        if best_match:
            return best_match[0]

    return None


def detect_colony_from_zones(text: str) -> Optional[str]:
    """If a known San Pedro colony keyword appears in text and colony wasn't labeled,
    return the canonical display name matching the exact keyword found in the document.
    """
    if not ZONES_JSON_PATH.exists():
        return None
    norm_text = strip_accents(text).lower()
    data = json.loads(ZONES_JSON_PATH.read_text(encoding="utf-8"))
    best: Optional[Tuple[str, int]] = None
    for entry in data:
        for kw in entry.get("keywords", []):
            kw_norm = strip_accents(kw).lower().strip()
            if not kw_norm or len(kw_norm) < 4:
                continue
            # Skip street-only keywords (e.g. av del rosario, diego rivera, batallon de san patricio)
            if kw_norm.startswith(("av ", "avenida ", "antiguo camino ", "batallon ", "diego rivera")):
                continue
            if re.search(rf"(?<!\w){re.escape(kw_norm)}(?!\w)", norm_text):
                if best is None or len(kw_norm) > best[1]:
                    # Title-case nicely preserving Spanish accents for known colonies
                    nice = _canonical_colony_display(kw_norm)
                    best = (nice, len(kw_norm))
    return best[0] if best else None


COLONY_DISPLAY_MAP = {
    "valle oriente": "Valle Oriente",
    "arboleda": "Arboleda",
    "san agustin oriente": "San Agustín Oriente",
    "colorines": "Colorines",
    "valle del campestre": "Valle del Campestre",
    "campestre": "Campestre",
    "santa engracia": "Santa Engracia",
    "sta engracia": "Santa Engracia",
    "sta. engracia": "Santa Engracia",
    "centrito": "Centrito Valle",
    "centrito valle": "Centrito Valle",
    "fuentes del valle": "Fuentes del Valle",
    "del rosario": "Del Rosario",
    "mirasierra": "Mirasierra",
    "palo blanco": "Palo Blanco",
    "conquistadores": "Conquistadores",
    "la cima": "La Cima",
    "santa barbara": "Santa Bárbara",
    "sta barbara": "Santa Bárbara",
    "sta. barbara": "Santa Bárbara",
}


def _canonical_colony_display(kw_norm: str) -> str:
    return COLONY_DISPLAY_MAP.get(kw_norm, kw_norm.title())


# ---------- Spanish Free-Text Parser ----------

def _year_to_age_years(year_val: int, ref_year: int) -> Optional[int]:
    if 1900 <= year_val <= ref_year + 2:
        return max(0, ref_year - year_val)
    return None


def _split_owner_name_phone(raw: str) -> Tuple[Optional[str], Optional[str]]:
    if not raw or not str(raw).strip():
        return None, None
    s = str(raw).strip()
    phone: Optional[str] = None
    # Look for a phone-like sequence of 10+ digits (with optional +52, spaces, parens, hyphens)
    phone_m = re.search(
        r"(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{2,3}\)?[\s.\-]?)?\d{3,4}[\s.\-]?\d{4}",
        s,
    )
    if phone_m:
        cand = normalize_phone_e164(phone_m.group(0))
        if cand:
            phone = cand
            s = (s[: phone_m.start()] + " " + s[phone_m.end() :]).strip()
    # Clean leftover separators and labels
    s = re.sub(r"\b(?:tel\.?|cel\.?|celular|telefono|teléfono|whatsapp|wa)\s*:?", "", s, flags=re.IGNORECASE)
    s = re.sub(r"^[\s\-·,:/|()]+|[\s\-·,:/|()]+$", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return (s if s else None), phone


def parse_spanish_property_text(text: str, *, reference_year: Optional[int] = None) -> Dict[str, Any]:
    """Best-effort Spanish real-estate document parser (PDF/OCR/WhatsApp/ficha).
    Never invents or infers values not present in the text.
    """
    ref_year = reference_year or dt.date.today().year
    out: Dict[str, Any] = {}
    if not text or not text.strip():
        return out

    cleaned_text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln.strip() for ln in cleaned_text.split("\n")]
    non_empty_lines = [ln for ln in lines if ln]

    consumed_line_idxs = set()

    # Pass 1: Explicit labeled key: value lines
    label_patterns: List[Tuple[str, str]] = [
        ("reference_id", r"^(?:referencia|ref\.?|id(?:\s+propiedad)?|clave|folio|codigo|código|mls)\s*[:#\-]\s*(.+)$"),
        ("title", r"^(?:titulo|título|nombre(?:\s+de\s+propiedad)?|proyecto|torre)\s*[:\-]\s*(.+)$"),
        ("address", r"^(?:direccion|dirección|domicilio|calle)\s*[:\-]\s*(.+)$"),
        ("location_generic", r"^(?:ubicacion|ubicación)\s*[:\-]\s*(.+)$"),
        ("colony", r"^(?:colonia|col\.?|fraccionamiento|fracc?\.?|sector)\s*[:\-]\s*(.+)$"),
        ("zone", r"^(?:zona|zone)\s*[:\-]\s*(.+)$"),
        ("property_type", r"^(?:tipo(?:\s+de\s+propiedad|\s+de\s+inmueble)?|inmueble)\s*[:\-]\s*(.+)$"),
        ("operation", r"^(?:operacion|operación|modalidad)\s*[:\-]\s*(.+)$"),
        ("price", r"^(?:precio(?:\s+de\s+(?:venta|renta))?|valor|renta\s+mensual)\s*[:\-]\s*(.+)$"),
        ("currency", r"^(?:moneda|divisa)\s*[:\-]\s*(.+)$"),
        ("m2_terreno", r"^(?:(?:m2|m²|metros|superficie|area|área)\s*(?:de\s*)?)?terreno\s*[:\-]\s*(.+)$"),
        ("m2_construccion", r"^(?:(?:m2|m²|metros|superficie|area|área)\s*(?:de\s*)?)?(?:construccion|construcción|construidos)\s*[:\-]\s*(.+)$"),
        ("recamaras", r"^(?:recamaras|recámaras|rec\.?|habitaciones|cuartos)\s*[:\-]\s*(.+)$"),
        ("banos", r"^(?:banos|baños)\s*[:\-]\s*(.+)$"),
        ("estacionamientos", r"^(?:estacionamientos?|cocheras?|cajones(?:\s+de\s+estacionamiento)?|garage)\s*[:\-]\s*(.+)$"),
        ("maintenance", r"^(?:(?:cuota\s+de\s+)?mantenimiento|mtto\.?|hoa)\s*[:\-]\s*(.+)$"),
        ("year_or_age", r"^(?:ano|año|anio|año\s+de\s+construccion|año\s+de\s+construcción|antiguedad|antigüedad|edad)\s*[:\-]\s*(.+)$"),
        ("status", r"^(?:estado|estatus|status|disponibilidad)\s*[:\-]\s*(.+)$"),
        ("owner", r"^(?:propietario|propietaria|dueno|dueño|duena|dueña|owner|contacto\s+propietario)\s*[:\-]\s*(.+)$"),
        ("owner_phone", r"^(?:tel(?:efono|éfono)?\s*(?:del?\s*)?propietario|cel(?:ular)?\s*(?:del?\s*)?propietario|whatsapp\s*(?:del?\s*)?propietario)\s*[:\-]\s*(.+)$"),
        ("generic_phone", r"^(?:tel\.?|teléfono|telefono|cel\.?|celular|whatsapp)\s*[:\-]\s*(.+)$"),
        ("description", r"^(?:descripcion|descripción|detalles|caracteristicas|características|comentarios)\s*[:\-]\s*(.*)$"),
    ]

    desc_parts: List[str] = []
    capturing_desc = False

    for idx, line in enumerate(non_empty_lines):
        # Strip leading bullet markers like "- ", "• ", "* "
        clean_ln = re.sub(r"^[\-\*•▪▫◆▸➤]+\s*", "", line).strip()
        matched_label = None
        matched_val = None
        for key, pat in label_patterns:
            m = re.match(pat, clean_ln, re.IGNORECASE)
            if m:
                matched_label = key
                matched_val = m.group(1).strip()
                break

        if matched_label:
            capturing_desc = matched_label == "description"
            consumed_line_idxs.add(idx)

            if matched_label == "reference_id" and not out.get("reference_id"):
                out["reference_id"] = normalize_reference_id(matched_val)
            elif matched_label == "title" and not out.get("title") and matched_val:
                out["title"] = matched_val
            elif matched_label == "address" and not out.get("address") and matched_val:
                out["address"] = matched_val
            elif matched_label == "location_generic" and matched_val:
                # Decide if it's a street address or just a colony/zone
                if re.search(r"\b(?:av\.?|avenida|calz\.?|calzada|calle|cto\.?|circuito|blvd\.?|priv\.?|paseo|prol\.?)\b|\d+", matched_val, re.IGNORECASE):
                    if not out.get("address"):
                        out["address"] = matched_val
                else:
                    if not out.get("colony"):
                        out["colony"] = matched_val
            elif matched_label == "colony" and not out.get("colony") and matched_val:
                out["colony"] = matched_val
            elif matched_label == "zone" and out.get("zone") is None and matched_val:
                out["zone"] = detect_zone_strict(matched_val, None, None)
            elif matched_label == "property_type" and not out.get("property_type") and matched_val:
                out["property_type"] = normalize_property_type(matched_val)
            elif matched_label == "operation" and not out.get("operation") and matched_val:
                out["operation"] = normalize_operation(matched_val)
            elif matched_label == "price" and out.get("price") is None and matched_val:
                p_val, p_cur = parse_price_and_currency(matched_val)
                if p_val is not None:
                    out["price"] = p_val
                if p_cur and not out.get("currency"):
                    out["currency"] = p_cur
                if re.search(r"\brenta\b", clean_ln, re.IGNORECASE) and not out.get("operation"):
                    out["operation"] = "renta"
                elif re.search(r"\bventa\b", clean_ln, re.IGNORECASE) and not out.get("operation"):
                    out["operation"] = "venta"
            elif matched_label == "currency" and not out.get("currency") and matched_val:
                out["currency"] = normalize_currency(matched_val)
            elif matched_label == "m2_terreno" and out.get("m2_terreno") is None and matched_val:
                m_num = re.search(r"(\d[\d,.]*)", matched_val)
                if m_num:
                    out["m2_terreno"] = parse_number_token(m_num.group(1))
            elif matched_label == "m2_construccion" and out.get("m2_construccion") is None and matched_val:
                m_num = re.search(r"(\d[\d,.]*)", matched_val)
                if m_num:
                    out["m2_construccion"] = parse_number_token(m_num.group(1))
            elif matched_label == "recamaras" and out.get("recamaras") is None and matched_val:
                m_num = re.search(r"(\d+)", matched_val)
                if m_num:
                    out["recamaras"] = int(m_num.group(1))
            elif matched_label == "banos" and out.get("banos") is None and matched_val:
                b_val = _parse_banos_expr(matched_val)
                if b_val is not None:
                    out["banos"] = b_val
            elif matched_label == "estacionamientos" and out.get("estacionamientos") is None and matched_val:
                m_num = re.search(r"(\d+)", matched_val)
                if m_num:
                    out["estacionamientos"] = int(m_num.group(1))
            elif matched_label == "maintenance" and out.get("maintenance_fee") is None and matched_val:
                mf_val, mf_cur = parse_price_and_currency(matched_val)
                if mf_val is not None:
                    out["maintenance_fee"] = mf_val
                if mf_cur:
                    out["maintenance_currency"] = mf_cur
            elif matched_label == "year_or_age" and out.get("age_years") is None and matched_val:
                age_val = _parse_age_or_year(matched_val, ref_year)
                if age_val is not None:
                    out["age_years"] = age_val
            elif matched_label == "status" and not out.get("status") and matched_val:
                out["status"] = normalize_status(matched_val)
            elif matched_label == "owner" and matched_val:
                o_name, o_phone = _split_owner_name_phone(matched_val)
                if o_name and not out.get("owner_name"):
                    out["owner_name"] = o_name
                if o_phone and not out.get("owner_phone"):
                    out["owner_phone"] = o_phone
            elif matched_label == "owner_phone" and not out.get("owner_phone") and matched_val:
                o_phone = normalize_phone_e164(matched_val)
                if o_phone:
                    out["owner_phone"] = o_phone
            elif matched_label == "generic_phone" and out.get("owner_name") and not out.get("owner_phone") and matched_val:
                o_phone = normalize_phone_e164(matched_val)
                if o_phone:
                    out["owner_phone"] = o_phone
            elif matched_label == "description":
                if matched_val:
                    desc_parts.append(matched_val)
            continue

        if capturing_desc:
            desc_parts.append(clean_ln)
            consumed_line_idxs.add(idx)

    # Pass 2: Inline/prose extraction for any fields still missing
    # Remove maintenance lines from price search text so maintenance fee is never mistaken for price
    non_maint_lines = [
        ln for ln in non_empty_lines
        if not re.search(r"\b(?:mantenimiento|mtto\.?|hoa)\b", strip_accents(ln), re.IGNORECASE)
    ]
    full_norm_for_prose = "\n".join(non_empty_lines)
    no_maint_text = "\n".join(non_maint_lines)

    if not out.get("reference_id"):
        m = re.search(r"\b(?:ref\.?|referencia|clave|folio|mls)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9_\-]{1,31})\b", full_norm_for_prose, re.IGNORECASE)
        if m:
            out["reference_id"] = normalize_reference_id(m.group(1))

    if not out.get("property_type"):
        # Check unambiguous property type words
        for ptype, pat in (
            ("departamento", r"\b(?:departamento|depto\.?|depa|penthouse|apartamento|loft)\b"),
            ("casa", r"\b(?:casa|residencia|townhouse|quinta|villa)\b"),
            ("terreno", r"\b(?:terreno\s+en\s+(?:venta|renta)|lote\s+(?:residencial|comercial|en\s+(?:venta|renta)))\b"),
            ("oficina", r"\b(?:oficina|oficinas|despacho)\b"),
            ("bodega", r"\b(?:bodega|nave\s+industrial)\b"),
        ):
            if re.search(pat, strip_accents(full_norm_for_prose), re.IGNORECASE):
                out["property_type"] = ptype
                break

    if not out.get("operation"):
        norm_full = strip_accents(full_norm_for_prose).lower()
        has_v = bool(re.search(r"\b(?:en\s+venta|se\s+vende|precio\s+de\s+venta|venta)\b", norm_full))
        has_r = bool(re.search(r"\b(?:en\s+renta|se\s+renta|precio\s+de\s+renta|renta\s+mensual|alquiler|arrendamiento)\b", norm_full))
        if has_v and not has_r:
            out["operation"] = "venta"
        elif has_r and not has_v:
            out["operation"] = "renta"

    if out.get("price") is None:
        # Look for currency-anchored price expressions outside maintenance lines
        m_price = re.search(
            r"(?:(?:us\$|mx\$|\$)\s*\d[\d,.]*(?:\s*(?:millones|millon|mdp|mm|mil|m|k))?(?:\s*(?:mxn|usd|m\.?\s*n\.?|pesos|dolares|dlls|dls))?|\d+(?:[.,]\d+)?\s*(?:millones\s+de\s+(?:pesos|dolares)|mdp)(?:\s*(?:mxn|usd))?)",
            strip_accents(no_maint_text),
            re.IGNORECASE,
        )
        if m_price:
            p_val, p_cur = parse_price_and_currency(m_price.group(0))
            if p_val is not None:
                out["price"] = p_val
                if p_cur and not out.get("currency"):
                    out["currency"] = p_cur

    if out.get("maintenance_fee") is None:
        m_maint = re.search(
            r"(?:mantenimiento|mtto\.?|hoa)\s*(?:de|:)?\s*((?:us\$|mx\$|\$)?\s*\d[\d,.]*(?:\s*(?:mil|k))?(?:\s*(?:mxn|usd|m\.?\s*n\.?|pesos|dolares))?)",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_maint:
            mf_val, mf_cur = parse_price_and_currency(m_maint.group(1))
            if mf_val is not None:
                out["maintenance_fee"] = mf_val
            if mf_cur:
                out["maintenance_currency"] = mf_cur

    if out.get("m2_terreno") is None:
        m_t = re.search(
            r"(?:(?:terreno|lote)\s*(?:de|:)?\s*(\d[\d,.]*)\s*(?:m2|m²|mts2?|metros)|(\d[\d,.]*)\s*(?:m2|m²|mts2?)\s*(?:de\s+)?(?:terreno|t\b))",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_t:
            out["m2_terreno"] = parse_number_token(m_t.group(1) or m_t.group(2))

    if out.get("m2_construccion") is None:
        m_c = re.search(
            r"(?:(?:construccion|construidos|area\s+construida)\s*(?:de|:)?\s*(\d[\d,.]*)\s*(?:m2|m²|mts2?|metros)|(\d[\d,.]*)\s*(?:m2|m²|mts2?)\s*(?:de\s+)?(?:construccion|construidos|c\b))",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_c:
            out["m2_construccion"] = parse_number_token(m_c.group(1) or m_c.group(2))

    if out.get("recamaras") is None:
        m_rec = re.search(
            r"\b(\d{1,2})\s*(?:recamaras|rec\.?|habitaciones|cuartos)\b",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_rec:
            out["recamaras"] = int(m_rec.group(1))

    if out.get("banos") is None:
        b_val = _parse_banos_from_prose(full_norm_for_prose)
        if b_val is not None:
            out["banos"] = b_val

    if out.get("estacionamientos") is None:
        m_est = re.search(
            r"(?:\b(\d{1,2})\s*(?:estacionamientos?|cajones(?:\s+de\s+estacionamiento)?|cocheras?|autos|carros)\b|(?:cochera|garage|estacionamiento)\s+(?:para\s+)?(\d{1,2})\s*(?:autos|carros|vehiculos)?)",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_est:
            num_str = m_est.group(1) or m_est.group(2)
            if num_str:
                out["estacionamientos"] = int(num_str)

    if out.get("age_years") is None:
        m_age = re.search(
            r"(?:antiguedad\s*(?:de|:)?\s*(\d{1,3})\s*anos|(\d{1,3})\s*anos\s+de\s+antiguedad|(?:construida|construido|ano\s+de\s+construccion)\s*(?:en|:)?\s*((?:19|20)\d{2})\b)",
            strip_accents(full_norm_for_prose),
            re.IGNORECASE,
        )
        if m_age:
            if m_age.group(1) or m_age.group(2):
                out["age_years"] = int(m_age.group(1) or m_age.group(2))
            elif m_age.group(3):
                out["age_years"] = _year_to_age_years(int(m_age.group(3)), ref_year)

    if not out.get("address"):
        for idx, ln in enumerate(non_empty_lines):
            if idx in consumed_line_idxs:
                continue
            clean_ln = re.sub(r"^[\-\*•]+\s*", "", ln).strip()
            if re.match(
                r"^(?:av\.?|avenida|calz\.?|calzada|calle|cto\.?|circuito|blvd\.?|boulevard|priv\.?|privada|paseo|prol\.?|prolongacion)\s+[A-Za-zÁÉÍÓÚáéíóúÑñ]",
                clean_ln,
                re.IGNORECASE,
            ):
                out["address"] = clean_ln
                consumed_line_idxs.add(idx)
                break

    if not out.get("colony"):
        m_col = re.search(
            r"\b(?:col\.?|colonia|fracc?\.?|fraccionamiento)\s+([A-Za-zÁÉÍÓÚáéíóúÑñ0-9\s.]{3,45}?)(?=[,\n·|;]|$)",
            full_norm_for_prose,
            re.IGNORECASE,
        )
        if m_col:
            out["colony"] = m_col.group(1).strip().rstrip(".")
        else:
            detected_col = detect_colony_from_zones(full_norm_for_prose)
            if detected_col:
                out["colony"] = detected_col

    if out.get("zone") is None:
        out["zone"] = detect_zone_strict(None, out.get("colony"), out.get("address"), full_norm_for_prose)

    # Description fallback: labeled description block if found
    if desc_parts:
        out["description"] = "\n".join(desc_parts).strip()

    # Remove keys with None or empty string
    return {k: v for k, v in out.items() if v is not None and v != ""}


def _parse_banos_expr(val: str) -> Optional[float]:
    s = strip_accents(val).lower().strip()
    if not s:
        return None
    # e.g. "4 completos y 1 medio" or "4 baños completos y 2 medios"
    m_comp = re.search(r"(\d+)\s*(?:banos?\s*)?completos?\s*(?:y|\+|,)?\s*(\d+)\s*medios?", s)
    if m_comp:
        return float(int(m_comp.group(1)) + 0.5 * int(m_comp.group(2)))
    # e.g. "4 y medio" or "4 1/2"
    m_half = re.search(r"(\d+)\s*(?:banos?\s*)?(?:y\s+medio|1/2|½)", s)
    if m_half:
        return float(int(m_half.group(1)) + 0.5)
    m_num = re.search(r"(\d+(?:[.,]\d+)?)", s)
    if m_num:
        return parse_number_token(m_num.group(1))
    return None


def _parse_banos_from_prose(text: str) -> Optional[float]:
    s = strip_accents(text).lower()
    m_comp = re.search(r"\b(\d{1,2})\s*banos?\s+completos?\s*(?:y|\+|,)?\s*(\d{1,2})\s*medios?\s*banos?\b", s)
    if m_comp:
        return float(int(m_comp.group(1)) + 0.5 * int(m_comp.group(2)))
    m_half = re.search(r"\b(\d{1,2})\s*(?:y\s+medio|1/2|½)\s*banos?\b|\b(\d{1,2})\s*banos?\s+y\s+medio\b", s)
    if m_half:
        n = int(m_half.group(1) or m_half.group(2))
        return float(n + 0.5)
    m_std = re.search(r"\b(\d{1,2}(?:[.,]5)?)\s*banos?\b", s)
    if m_std:
        return parse_number_token(m_std.group(1))
    return None


def _parse_age_or_year(val: str, ref_year: int) -> Optional[int]:
    s = strip_accents(val).lower().strip()
    if not s:
        return None
    if re.search(r"\b(?:nueva|nuevo|estrenar|a\s+estrenar|preventa)\b", s):
        return 0
    m_yr = re.search(r"\b((?:19|20)\d{2})\b", s)
    if m_yr:
        return _year_to_age_years(int(m_yr.group(1)), ref_year)
    m_num = re.search(r"\b(\d{1,3})\b", s)
    if m_num:
        n = int(m_num.group(1))
        if 0 <= n <= 150:
            return n
    return None


# ---------- Structured JSON Normalization ----------

def _first_present(d: Dict[str, Any], keys: Tuple[str, ...]) -> Any:
    for k in keys:
        if k in d and d[k] is not None and str(d[k]).strip() != "":
            return d[k]
    return None


def normalize_structured_json(payload: Dict[str, Any], *, reference_year: Optional[int] = None) -> Dict[str, Any]:
    """Normalize an assistant-provided JSON dict into canonical property fields.
    If free text is also present inside the JSON (text/raw_text/free_text/texto),
    runs the Spanish parser first and lets explicit JSON fields take precedence.
    """
    ref_year = reference_year or dt.date.today().year
    out: Dict[str, Any] = {}

    free_text = _first_present(payload, ("raw_text", "text", "free_text", "texto"))
    if isinstance(free_text, str) and free_text.strip():
        out.update(parse_spanish_property_text(free_text, reference_year=ref_year))

    ref_val = _first_present(payload, ("reference_id", "referenceId", "referencia", "ref", "external_id", "clave", "folio"))
    if ref_val is not None:
        out["reference_id"] = normalize_reference_id(str(ref_val))

    explicit_id = _first_present(payload, ("property_id", "propertyId", "id"))
    if explicit_id is not None:
        out["_explicit_id"] = str(explicit_id).strip()

    title_val = _first_present(payload, ("title", "titulo", "título", "nombre"))
    if title_val is not None:
        out["title"] = str(title_val).strip()

    addr_val = _first_present(payload, ("address", "direccion", "dirección", "domicilio", "calle"))
    if addr_val is not None:
        out["address"] = str(addr_val).strip()

    col_val = _first_present(payload, ("colony", "colonia", "fraccionamiento", "neighborhood", "sector"))
    if col_val is not None:
        out["colony"] = str(col_val).strip()

    zone_val = _first_present(payload, ("zone", "zona"))
    if zone_val is not None:
        z = detect_zone_strict(zone_val, None, None)
        if z is not None:
            out["zone"] = z

    ptype_val = _first_present(payload, ("property_type", "propertyType", "type", "tipo", "tipo_propiedad"))
    if ptype_val is not None:
        pt = normalize_property_type(ptype_val)
        if pt:
            out["property_type"] = pt

    op_val = _first_present(payload, ("operation", "operacion", "operación"))
    if op_val is not None:
        op = normalize_operation(op_val)
        if op:
            out["operation"] = op

    price_val = _first_present(payload, ("price", "precio"))
    if price_val is not None:
        if isinstance(price_val, (int, float)) and not isinstance(price_val, bool):
            if price_val >= 0:
                out["price"] = float(price_val)
        else:
            pv, pc = parse_price_and_currency(str(price_val))
            if pv is not None:
                out["price"] = pv
            if pc and not out.get("currency"):
                out["currency"] = pc

    cur_val = _first_present(payload, ("currency", "moneda"))
    if cur_val is not None:
        c = normalize_currency(cur_val)
        if c:
            out["currency"] = c

    for field, aliases in (
        ("m2_terreno", ("m2_terreno", "m2Terreno", "terreno", "terreno_m2", "lot_m2", "superficie_terreno")),
        ("m2_construccion", ("m2_construccion", "m2Construccion", "construccion", "construcción", "construccion_m2", "build_m2", "superficie_construccion")),
        ("banos", ("banos", "baños", "bathrooms")),
    ):
        v = _first_present(payload, aliases)
        if v is not None:
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                out[field] = float(v)
            elif field == "banos":
                bv = _parse_banos_expr(str(v))
                if bv is not None:
                    out[field] = bv
            else:
                nv = parse_number_token(str(v))
                if nv is not None:
                    out[field] = nv

    for field, aliases in (
        ("recamaras", ("recamaras", "recámaras", "bedrooms", "habitaciones")),
        ("estacionamientos", ("estacionamientos", "parking", "cocheras", "cajones")),
    ):
        v = _first_present(payload, aliases)
        if v is not None:
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                out[field] = int(round(float(v)))
            else:
                nv = parse_number_token(str(v))
                if nv is not None:
                    out[field] = int(round(nv))

    age_val = _first_present(payload, ("age_years", "ageYears", "antiguedad", "antigüedad"))
    if age_val is not None:
        if isinstance(age_val, (int, float)) and not isinstance(age_val, bool):
            out["age_years"] = max(0, int(round(float(age_val))))
        else:
            parsed_age = _parse_age_or_year(str(age_val), ref_year)
            if parsed_age is not None:
                out["age_years"] = parsed_age
    else:
        yr_val = _first_present(payload, ("year", "anio", "año", "built_year", "anio_construccion", "año_construccion"))
        if yr_val is not None:
            parsed_age = _parse_age_or_year(str(yr_val), ref_year)
            if parsed_age is not None:
                out["age_years"] = parsed_age

    maint_val = _first_present(payload, ("maintenance_fee", "maintenanceFee", "mantenimiento", "cuota_mantenimiento"))
    if maint_val is not None:
        if isinstance(maint_val, (int, float)) and not isinstance(maint_val, bool):
            out["maintenance_fee"] = float(maint_val)
        else:
            mv, mc = parse_price_and_currency(str(maint_val))
            if mv is not None:
                out["maintenance_fee"] = mv
            if mc and not out.get("maintenance_currency"):
                out["maintenance_currency"] = mc

    mcur_val = _first_present(payload, ("maintenance_currency", "maintenanceCurrency", "moneda_mantenimiento"))
    if mcur_val is not None:
        mc = normalize_currency(mcur_val)
        if mc:
            out["maintenance_currency"] = mc

    status_val = _first_present(payload, ("status", "estado", "estatus"))
    if status_val is not None:
        st = normalize_status(status_val)
        if st:
            out["status"] = st

    desc_val = _first_present(payload, ("description", "descripcion", "descripción"))
    if desc_val is not None:
        out["description"] = str(desc_val).strip()

    notes_val = _first_present(payload, ("notes", "notas"))
    if notes_val is not None:
        out["notes"] = str(notes_val).strip()

    listed_val = _first_present(payload, ("listed_at", "listedAt", "fecha_alta"))
    if listed_val is not None:
        out["listed_at"] = str(listed_val).strip()

    closed_val = _first_present(payload, ("closed_at", "closedAt", "fecha_cierre"))
    if closed_val is not None:
        out["closed_at"] = str(closed_val).strip()

    # Owner handling: dict or flat keys
    owner_obj = _first_present(payload, ("owner", "propietario"))
    if isinstance(owner_obj, dict):
        oname = _first_present(owner_obj, ("name", "nombre", "full_name", "fullName"))
        ophone = _first_present(owner_obj, ("phone", "telefono", "teléfono", "celular", "tel"))
        if oname is not None:
            out["owner_name"] = str(oname).strip()
        if ophone is not None:
            norm_p = normalize_phone_e164(str(ophone))
            if norm_p:
                out["owner_phone"] = norm_p
    elif isinstance(owner_obj, str):
        oname, ophone = _split_owner_name_phone(owner_obj)
        if oname:
            out["owner_name"] = oname
        if ophone:
            out["owner_phone"] = ophone

    flat_oname = _first_present(payload, ("owner_name", "ownerName", "propietario_nombre", "nombre_propietario"))
    if flat_oname is not None:
        oname, ophone = _split_owner_name_phone(str(flat_oname))
        if oname:
            out["owner_name"] = oname
        if ophone and not out.get("owner_phone"):
            out["owner_phone"] = ophone

    flat_ophone = _first_present(payload, ("owner_phone", "ownerPhone", "propietario_telefono", "telefono_propietario"))
    if flat_ophone is not None:
        norm_p = normalize_phone_e164(str(flat_ophone))
        if norm_p:
            out["owner_phone"] = norm_p

    photo_links = _first_present(payload, ("photo_links", "photoLinks", "fotos"))
    if isinstance(photo_links, list) and photo_links:
        cleaned_photos = []
        for item in photo_links:
            if isinstance(item, str) and item.strip().startswith(("http://", "https://")):
                cleaned_photos.append({"url": item.strip()})
            elif isinstance(item, dict) and isinstance(item.get("url"), str) and item["url"].strip().startswith(("http://", "https://")):
                entry = {"url": item["url"].strip()}
                if item.get("caption"):
                    entry["caption"] = str(item["caption"]).strip()
                cleaned_photos.append(entry)
        if cleaned_photos:
            out["photo_links"] = cleaned_photos

    # Auto-map zone from colony/address if zone not explicitly given
    if out.get("zone") is None:
        z = detect_zone_strict(None, out.get("colony"), out.get("address"))
        if z is not None:
            out["zone"] = z

    return {k: v for k, v in out.items() if v is not None and v != ""}


# ---------- Owner Contact Matching (Never Creates Contact) ----------

def match_owner_contact(
    conn: sqlite3.Connection,
    owner_name: Optional[str],
    owner_phone: Optional[str],
    *,
    is_synthetic: int,
) -> Optional[str]:
    """Confidently match an existing contact by phone (and compatible name if provided)
    or exact multi-token full_name. Never creates a contact.
    """
    if owner_phone:
        # Check primary_phone and phones JSON list
        rows = conn.execute(
            """
            SELECT id, full_name, primary_phone, phones
            FROM contacts
            WHERE is_synthetic = ?
              AND (primary_phone = ? OR phones LIKE ?)
            """,
            (is_synthetic, owner_phone, f"%{owner_phone}%"),
        ).fetchall()

        exact_phone_matches = []
        for r in rows:
            phones_list = json.loads(r["phones"] or "[]")
            if r["primary_phone"] == owner_phone or owner_phone in phones_list:
                exact_phone_matches.append(r)

        if len(exact_phone_matches) == 1:
            cand = exact_phone_matches[0]
            if not owner_name or names_compatible(cand["full_name"], owner_name):
                return cand["id"]
            return None

        if len(exact_phone_matches) > 1 and owner_name:
            compat = [r for r in exact_phone_matches if names_compatible(r["full_name"], owner_name)]
            if len(compat) == 1:
                return compat[0]["id"]
        return None

    if owner_name:
        target = norm_person_name(owner_name)
        tokens = [t for t in re.split(r"[^a-z0-9]+", target) if t]
        # Require at least 2 tokens (e.g. first + last name) for name-only linking
        if len(tokens) < 2:
            return None
        rows = conn.execute(
            "SELECT id, full_name FROM contacts WHERE is_synthetic = ?",
            (is_synthetic,),
        ).fetchall()
        exact = [r for r in rows if norm_person_name(r["full_name"]) == target]
        if len(exact) == 1:
            return exact[0]["id"]

    return None


# ---------- Property Matching & Upsert ----------

def _get_contact_phones(conn: sqlite3.Connection, contact_id: str) -> List[str]:
    row = conn.execute(
        "SELECT primary_phone, phones FROM contacts WHERE id = ?",
        (contact_id,),
    ).fetchone()
    if not row:
        return []
    out = []
    if row["primary_phone"]:
        out.append(row["primary_phone"])
    for p in json.loads(row["phones"] or "[]"):
        if p and p not in out:
            out.append(p)
    return out


def find_matching_property(
    conn: sqlite3.Connection,
    incoming: Dict[str, Any],
    *,
    is_synthetic: int,
) -> Tuple[Optional[sqlite3.Row], Optional[str]]:
    """Match an existing property by:
    1. explicit id / reference_id
    2. normalized address (accent/punctuation/abbreviation tolerant)
    3. exact phone of a linked owner when address is absent or ambiguous
    Returns (row, matched_by) or (None, None).
    """
    prop_cols = {r["name"] for r in conn.execute("PRAGMA table_info(properties)").fetchall()}
    has_ref = "reference_id" in prop_cols
    has_syn = "is_synthetic" in prop_cols
    has_owner_phone = "owner_phone" in prop_cols

    where_syn = "WHERE is_synthetic = ?" if has_syn else ""
    params_syn = (is_synthetic,) if has_syn else ()
    all_props = conn.execute(f"SELECT * FROM properties {where_syn}", params_syn).fetchall()

    # 1. Explicit ID or reference_id
    explicit_id = incoming.get("_explicit_id")
    if explicit_id:
        for p in all_props:
            if p["id"] == explicit_id:
                return p, "id"

    inc_ref = incoming.get("reference_id")
    if inc_ref and has_ref:
        inc_ref_norm = strip_accents(inc_ref).lower().strip()
        for p in all_props:
            ex_ref = p["reference_id"]
            if ex_ref and strip_accents(ex_ref).lower().strip() == inc_ref_norm:
                return p, "reference_id"
        # Also allow reference_id to match primary key id
        for p in all_props:
            if p["id"].lower() == inc_ref_norm:
                return p, "reference_id"

    # 2. Normalized address
    inc_addr = incoming.get("address")
    inc_col = incoming.get("colony")
    inc_addr_norm = normalize_address(inc_addr, inc_col)
    inc_col_norm = normalize_colony(inc_col)

    addr_candidates: List[sqlite3.Row] = []
    if inc_addr_norm:
        for p in all_props:
            ex_col = p["colony"]
            ex_addr_norm = normalize_address(p["address"], ex_col or inc_col)
            if not ex_addr_norm:
                continue
            # Also normalize incoming address with the candidate's known colony in case
            # the incoming document embedded the colony inside the address string.
            inc_norm_for_cand = normalize_address(inc_addr, inc_col or ex_col)
            if ex_addr_norm == inc_addr_norm or (inc_norm_for_cand and ex_addr_norm == inc_norm_for_cand):
                ex_col_norm = normalize_colony(ex_col)
                # Reject only if BOTH have explicit, conflicting colonies
                if inc_col_norm and ex_col_norm and inc_col_norm != ex_col_norm and inc_col_norm not in ex_col_norm and ex_col_norm not in inc_col_norm:
                    continue
                addr_candidates.append(p)

        if len(addr_candidates) == 1:
            return addr_candidates[0], "address"

    # 3. Exact phone of a linked owner (or stored owner_phone) when address is missing or ambiguous
    address_is_ambiguous = (
        not inc_addr_norm
        or not address_has_street_number(inc_addr_norm)
        or len(addr_candidates) > 1
    )
    inc_owner_phone = incoming.get("owner_phone")
    inc_owner_cid = incoming.get("owner_contact_id")
    owner_phones_to_check = set()
    if inc_owner_phone:
        owner_phones_to_check.add(inc_owner_phone)
    if inc_owner_cid:
        owner_phones_to_check.update(_get_contact_phones(conn, inc_owner_cid))

    if address_is_ambiguous and owner_phones_to_check:
        pool = addr_candidates if len(addr_candidates) > 1 else all_props
        phone_matches: List[sqlite3.Row] = []
        for p in pool:
            prop_phones = set()
            if p["owner_contact_id"]:
                prop_phones.update(_get_contact_phones(conn, p["owner_contact_id"]))
            if has_owner_phone and p["owner_phone"]:
                prop_phones.add(p["owner_phone"])
            if owner_phones_to_check.intersection(prop_phones):
                phone_matches.append(p)

        if len(phone_matches) == 1:
            return phone_matches[0], "owner_phone"

        # Disambiguate multiple properties of the same owner by colony / type / operation
        if len(phone_matches) > 1:
            narrowed = phone_matches
            if inc_col_norm:
                c_narrow = [p for p in narrowed if normalize_colony(p["colony"]) == inc_col_norm]
                if c_narrow:
                    narrowed = c_narrow
            if incoming.get("property_type"):
                t_narrow = [p for p in narrowed if p["property_type"] == incoming["property_type"]]
                if t_narrow:
                    narrowed = t_narrow
            if incoming.get("operation"):
                o_narrow = [p for p in narrowed if p["operation"] == incoming["operation"]]
                if o_narrow:
                    narrowed = o_narrow
            if len(narrowed) == 1:
                return narrowed[0], "owner_phone"

    return None, None


def compute_document_fingerprint(incoming: Dict[str, Any], raw_text: Optional[str]) -> str:
    canonical = {
        k: v
        for k, v in sorted(incoming.items())
        if not k.startswith("_") and v is not None and v != ""
    }
    norm_txt = re.sub(r"\s+", " ", (raw_text or "").strip())
    blob = json.dumps({"fields": canonical, "text": norm_txt}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:24]


def _values_equal(a: Any, b: Any) -> bool:
    if a is None and b is None:
        return True
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(float(a) - float(b)) < 1e-6
    return a == b


def summarize_fields(record: Dict[str, Any]) -> Tuple[List[str], List[str]]:
    filled: List[str] = []
    missing: List[str] = []
    for f in TRACKED_FIELDS:
        val = record.get(f)
        if f == "status":
            if val and val != DRAFT_STATUS:
                filled.append(f)
            else:
                missing.append(f)
        elif val is not None and val != "":
            filled.append(f)
        else:
            missing.append(f)
    if record.get("owner_name") and not record.get("owner_contact_id"):
        filled.append("owner_name")
    return filled, missing


def intake_property(
    conn: sqlite3.Connection,
    incoming: Dict[str, Any],
    *,
    raw_text: Optional[str] = None,
    source: str = "Telegram",
    today_iso: Optional[str] = None,
    now_iso: Optional[str] = None,
    dry_run: bool = False,
    is_synthetic: int = 0,
) -> Dict[str, Any]:
    """Match and upsert one property into SQLite."""
    now_iso = now_iso or utc_now_iso()
    today = today_iso or now_iso[:10]

    # Work on a copy so we don't mutate caller dict
    data = dict(incoming)

    # Link owner contact confidently (never creates a contact)
    if not data.get("owner_contact_id") and (data.get("owner_name") or data.get("owner_phone")):
        matched_cid = match_owner_contact(
            conn,
            data.get("owner_name"),
            data.get("owner_phone"),
            is_synthetic=is_synthetic,
        )
        if matched_cid:
            data["owner_contact_id"] = matched_cid

    # Auto-detect zone if colony/address present and zone absent
    if data.get("zone") is None:
        z = detect_zone_strict(None, data.get("colony"), data.get("address"))
        if z is not None:
            data["zone"] = z

    doc_hash = compute_document_fingerprint(data, raw_text)
    existing, matched_by = find_matching_property(conn, data, is_synthetic=is_synthetic)

    if existing is None:
        # CREATE new property
        prop_id = (
            data.get("_explicit_id")
            or (("prop_syn_" if is_synthetic else "prop_") + uuid.uuid4().hex[:12])
        )
        status = data.get("status") or DRAFT_STATUS
        price_history: List[Dict[str, Any]] = []
        if data.get("price") is not None:
            entry: Dict[str, Any] = {
                "date": today,
                "price": data["price"],
                "note": f"Precio inicial ({source})",
            }
            if data.get("currency"):
                entry["currency"] = data["currency"]
            price_history.append(entry)

        activity_log = [
            {
                "date": today,
                "type": "documento_recibido",
                "summary": f"Documento recibido ({source}) · {today}",
                "actor": "Telegram",
            }
        ]
        photo_links = data.get("photo_links", [])
        source_hashes = [doc_hash]

        record_dict = {
            "id": prop_id,
            "reference_id": data.get("reference_id"),
            "title": data.get("title"),
            "address": data.get("address"),
            "colony": data.get("colony"),
            "zone": data.get("zone"),
            "property_type": data.get("property_type"),
            "operation": data.get("operation"),
            "price": data.get("price"),
            "currency": data.get("currency"),
            "m2_terreno": data.get("m2_terreno"),
            "m2_construccion": data.get("m2_construccion"),
            "recamaras": data.get("recamaras"),
            "banos": data.get("banos"),
            "estacionamientos": data.get("estacionamientos"),
            "age_years": data.get("age_years"),
            "maintenance_fee": data.get("maintenance_fee"),
            "maintenance_currency": data.get("maintenance_currency"),
            "status": status,
            "owner_contact_id": data.get("owner_contact_id"),
            "owner_name": data.get("owner_name"),
            "owner_phone": data.get("owner_phone"),
            "listed_at": data.get("listed_at") or today,
            "closed_at": data.get("closed_at"),
            "description": data.get("description"),
            "notes": data.get("notes"),
        }

        if not dry_run:
            with conn:
                conn.execute(
                    """
                    INSERT INTO properties (
                      id, reference_id, title, address, colony, zone,
                      property_type, operation, price, currency,
                      m2_terreno, m2_construccion, recamaras, banos, estacionamientos,
                      age_years, maintenance_fee, maintenance_currency,
                      status, owner_contact_id, owner_name, owner_phone,
                      price_history_json, listed_at, closed_at, description,
                      photo_links_json, notes, activity_log_json, source_hashes_json,
                      is_synthetic, created_at, updated_at
                    ) VALUES (
                      ?, ?, ?, ?, ?, ?,
                      ?, ?, ?, ?,
                      ?, ?, ?, ?, ?,
                      ?, ?, ?,
                      ?, ?, ?, ?,
                      ?, ?, ?, ?,
                      ?, ?, ?, ?,
                      ?, ?, ?
                    )
                    """,
                    (
                        record_dict["id"],
                        record_dict["reference_id"],
                        record_dict["title"],
                        record_dict["address"],
                        record_dict["colony"],
                        record_dict["zone"],
                        record_dict["property_type"],
                        record_dict["operation"],
                        record_dict["price"],
                        record_dict["currency"],
                        record_dict["m2_terreno"],
                        record_dict["m2_construccion"],
                        record_dict["recamaras"],
                        record_dict["banos"],
                        record_dict["estacionamientos"],
                        record_dict["age_years"],
                        record_dict["maintenance_fee"],
                        record_dict["maintenance_currency"],
                        record_dict["status"],
                        record_dict["owner_contact_id"],
                        record_dict["owner_name"],
                        record_dict["owner_phone"],
                        json.dumps(price_history, ensure_ascii=False),
                        record_dict["listed_at"],
                        record_dict["closed_at"],
                        record_dict["description"],
                        json.dumps(photo_links, ensure_ascii=False),
                        record_dict["notes"],
                        json.dumps(activity_log, ensure_ascii=False),
                        json.dumps(source_hashes, ensure_ascii=False),
                        is_synthetic,
                        now_iso,
                        now_iso,
                    ),
                )

        filled, missing = summarize_fields(record_dict)
        return {
            "ok": True,
            "property_id": prop_id,
            "action": "created",
            "matched_by": None,
            "fields_filled": filled,
            "fields_missing": missing,
            "price_changed": False,
        }

    # MATCHED EXISTING PROPERTY — inspect diffs and duplicate fingerprint
    existing_dict = dict(existing)
    existing_hashes = json.loads(existing_dict.get("source_hashes_json") or "[]")
    if doc_hash in existing_hashes:
        filled, missing = summarize_fields(existing_dict)
        return {
            "ok": True,
            "property_id": existing_dict["id"],
            "action": "unchanged",
            "matched_by": matched_by,
            "fields_filled": filled,
            "fields_missing": missing,
            "price_changed": False,
        }

    # Merge only incoming non-null fields
    updated_record = dict(existing_dict)
    changed_fields: List[str] = []
    for f in UPDATABLE_SCALAR_FIELDS:
        if f in data and data[f] is not None and data[f] != "":
            old_val = existing_dict.get(f)
            new_val = data[f]
            if not _values_equal(old_val, new_val):
                updated_record[f] = new_val
                changed_fields.append(f)

    # Re-evaluate zone if colony or address was newly added and zone is still NULL
    if updated_record.get("zone") is None:
        z = detect_zone_strict(None, updated_record.get("colony"), updated_record.get("address"))
        if z is not None:
            updated_record["zone"] = z
            changed_fields.append("zone")

    # Merge photo_links additively
    existing_photos = json.loads(existing_dict.get("photo_links_json") or "[]")
    existing_photo_urls = {p.get("url") for p in existing_photos if isinstance(p, dict)}
    new_photos = list(existing_photos)
    photos_changed = False
    for ph in data.get("photo_links", []):
        if isinstance(ph, dict) and ph.get("url") and ph["url"] not in existing_photo_urls:
            new_photos.append(ph)
            existing_photo_urls.add(ph["url"])
            photos_changed = True

    # Detect price change
    old_price = existing_dict.get("price")
    old_cur = existing_dict.get("currency")
    new_price = updated_record.get("price")
    new_cur = updated_record.get("currency")
    price_changed = (
        ("price" in changed_fields)
        or ("currency" in changed_fields and new_price is not None)
    )

    if not changed_fields and not photos_changed:
        # Identical values already stored (e.g. reformatted duplicate document) -> no-op
        filled, missing = summarize_fields(existing_dict)
        return {
            "ok": True,
            "property_id": existing_dict["id"],
            "action": "unchanged",
            "matched_by": matched_by,
            "fields_filled": filled,
            "fields_missing": missing,
            "price_changed": False,
        }

    # Update price history when price changed
    price_history = json.loads(existing_dict.get("price_history_json") or "[]")
    if price_changed and new_price is not None:
        if old_price is not None and len(price_history) == 0:
            seed_entry: Dict[str, Any] = {
                "date": (existing_dict.get("listed_at") or existing_dict.get("created_at") or today)[:10],
                "price": old_price,
                "note": "Precio anterior",
            }
            if old_cur:
                seed_entry["currency"] = old_cur
            price_history.append(seed_entry)
        new_entry: Dict[str, Any] = {
            "date": today,
            "price": new_price,
            "note": f"Actualizado ({source})",
        }
        if new_cur:
            new_entry["currency"] = new_cur
        price_history.append(new_entry)

    # Append activity log entry
    activity_log = json.loads(existing_dict.get("activity_log_json") or "[]")
    activity_log.append(
        {
            "date": today,
            "type": "documento_recibido",
            "summary": f"Documento recibido ({source}) · {today}",
            "actor": "Telegram",
        }
    )

    updated_hashes = list(existing_hashes)
    updated_hashes.append(doc_hash)

    if not dry_run:
        with conn:
            conn.execute(
                """
                UPDATE properties SET
                  reference_id = ?,
                  title = ?,
                  address = ?,
                  colony = ?,
                  zone = ?,
                  property_type = ?,
                  operation = ?,
                  price = ?,
                  currency = ?,
                  m2_terreno = ?,
                  m2_construccion = ?,
                  recamaras = ?,
                  banos = ?,
                  estacionamientos = ?,
                  age_years = ?,
                  maintenance_fee = ?,
                  maintenance_currency = ?,
                  status = ?,
                  owner_contact_id = ?,
                  owner_name = ?,
                  owner_phone = ?,
                  price_history_json = ?,
                  listed_at = ?,
                  closed_at = ?,
                  description = ?,
                  photo_links_json = ?,
                  notes = ?,
                  activity_log_json = ?,
                  source_hashes_json = ?,
                  updated_at = ?
                WHERE id = ?
                """,
                (
                    updated_record.get("reference_id"),
                    updated_record.get("title"),
                    updated_record.get("address"),
                    updated_record.get("colony"),
                    updated_record.get("zone"),
                    updated_record.get("property_type"),
                    updated_record.get("operation"),
                    updated_record.get("price"),
                    updated_record.get("currency"),
                    updated_record.get("m2_terreno"),
                    updated_record.get("m2_construccion"),
                    updated_record.get("recamaras"),
                    updated_record.get("banos"),
                    updated_record.get("estacionamientos"),
                    updated_record.get("age_years"),
                    updated_record.get("maintenance_fee"),
                    updated_record.get("maintenance_currency"),
                    updated_record.get("status") or DRAFT_STATUS,
                    updated_record.get("owner_contact_id"),
                    updated_record.get("owner_name"),
                    updated_record.get("owner_phone"),
                    json.dumps(price_history, ensure_ascii=False),
                    updated_record.get("listed_at"),
                    updated_record.get("closed_at"),
                    updated_record.get("description"),
                    json.dumps(new_photos, ensure_ascii=False),
                    updated_record.get("notes"),
                    json.dumps(activity_log, ensure_ascii=False),
                    json.dumps(updated_hashes, ensure_ascii=False),
                    now_iso,
                    existing_dict["id"],
                ),
            )

    filled, missing = summarize_fields(updated_record)
    return {
        "ok": True,
        "property_id": existing_dict["id"],
        "action": "updated",
        "matched_by": matched_by,
        "fields_filled": filled,
        "fields_missing": missing,
        "price_changed": price_changed,
    }


def rebuild_vault(
    *,
    db_path: Path,
    passphrase_file: Path,
    vault_out: Path,
    include_synthetic: bool = False,
) -> None:
    if not passphrase_file.exists():
        raise RuntimeError(f"Passphrase file not found at {passphrase_file}")
    cmd = [
        "node",
        str(VAULT_BUILDER),
        "--db",
        str(db_path),
        "--passphrase-file",
        str(passphrase_file),
        "--out",
        str(vault_out),
        "--verify-decrypt",
    ]
    if include_synthetic:
        cmd.append("--include-synthetic")
    res = subprocess.run(cmd, text=True, capture_output=True)
    if res.returncode != 0:
        # Never echo passphrase; only report safe error reason
        err_msg = (res.stderr or res.stdout or "vault build failed").strip().splitlines()[-1]
        raise RuntimeError(f"build_vault.mjs failed (exit {res.returncode}): {err_msg}")


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(
        description="Ingest a property document (JSON and/or raw Spanish text) into Caty's CRM SQLite."
    )
    ap.add_argument("--json-file", default=None, help="Path to structured JSON dict from assistant")
    ap.add_argument("--text-file", default=None, help="Path to raw Spanish text (PDF/OCR/WhatsApp)")
    ap.add_argument("--db", default=str(DEFAULT_DB_PATH), help="Path to SQLite DB")
    ap.add_argument("--source", default=None, help="Source label for activity log (e.g. Telegram, PDF filename)")
    ap.add_argument("--date", default=None, help="Optional YYYY-MM-DD date override")
    ap.add_argument("--rebuild-vault", action="store_true", help="Rebuild encrypted crm-vault.enc after write")
    ap.add_argument("--passphrase-file", default=str(DEFAULT_PASSPHRASE_FILE), help="Path to vault passphrase file")
    ap.add_argument("--vault-out", default=str(DEFAULT_VAULT_OUT), help="Output path for encrypted vault")
    ap.add_argument("--dry-run", action="store_true", help="Parse and match without writing to DB or rebuilding vault")
    ap.add_argument("--synthetic", action="store_true", help="Mark record as is_synthetic=1 (tests only)")
    args = ap.parse_args(argv)

    if not args.json_file and not args.text_file:
        print(json.dumps({"ok": False, "error": "Provide at least one of --json-file or --text-file"}))
        return 2

    ref_year: Optional[int] = None
    if args.date:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.date):
            print(json.dumps({"ok": False, "error": "Invalid --date format; expected YYYY-MM-DD"}))
            return 2
        ref_year = int(args.date[:4])

    raw_text: Optional[str] = None
    merged_fields: Dict[str, Any] = {}
    default_source = "Telegram"

    try:
        if args.text_file:
            tp = Path(args.text_file).expanduser().resolve()
            if not tp.is_file():
                raise FileNotFoundError(f"Text file not found: {tp}")
            raw_text = tp.read_text(encoding="utf-8")
            merged_fields.update(parse_spanish_property_text(raw_text, reference_year=ref_year))
            default_source = tp.name

        if args.json_file:
            jp = Path(args.json_file).expanduser().resolve()
            if not jp.is_file():
                raise FileNotFoundError(f"JSON file not found: {jp}")
            parsed_json = json.loads(jp.read_text(encoding="utf-8"))
            if not isinstance(parsed_json, dict):
                raise ValueError("JSON file must contain a top-level object")
            if isinstance(parsed_json.get("source"), str) and parsed_json["source"].strip():
                default_source = parsed_json["source"].strip()
            elif not args.text_file:
                default_source = jp.name
            json_fields = normalize_structured_json(parsed_json, reference_year=ref_year)
            # Explicit JSON fields override text-parsed fields
            merged_fields.update(json_fields)
            if raw_text is None:
                ft = _first_present(parsed_json, ("raw_text", "text", "free_text", "texto"))
                if isinstance(ft, str):
                    raw_text = ft

        # Must extract at least one meaningful property field
        meaningful_keys = {k for k in merged_fields if not k.startswith("_")}
        if not meaningful_keys:
            raise ValueError("No recognizable property fields found in input document")

        source_label = args.source or default_source
        db_path = Path(args.db).expanduser().resolve()

        if args.dry_run:
            if db_path.exists():
                conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
                conn.row_factory = sqlite3.Row
            else:
                from import_contacts import SCHEMA_SQL
                conn = sqlite3.connect(":memory:")
                conn.row_factory = sqlite3.Row
                conn.executescript(SCHEMA_SQL)
        else:
            conn = ensure_db(db_path)
            ensure_properties_schema(conn)

        try:
            result = intake_property(
                conn,
                merged_fields,
                raw_text=raw_text,
                source=source_label,
                today_iso=args.date,
                dry_run=args.dry_run,
                is_synthetic=1 if args.synthetic else 0,
            )
        finally:
            conn.close()

        if args.rebuild_vault and not args.dry_run:
            rebuild_vault(
                db_path=db_path,
                passphrase_file=Path(args.passphrase_file).expanduser().resolve(),
                vault_out=Path(args.vault_out).expanduser().resolve(),
                include_synthetic=bool(args.synthetic),
            )

        print(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
