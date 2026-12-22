#!/usr/bin/env python3
"""Private Ads Ledger, One-at-a-Time Approval Queue & Non-PII Dashboard Summary Exporter.

Stores the authoritative versioned ledger outside the public repo at:
  /Users/atina/.hermes/profiles/caty/crm/ads/ledger.json  (dir chmod 700, file chmod 600)

And exports a strictly sanitized, zero-PII aggregate summary JSON for the
read-only dashboard panel ("Anuncios") at:
  public/data/ads-summary.json

Hard rules:
  - Status lifecycle: borrador -> aprobado -> publicado -> resultados
  - Cannot transition to 'aprobado' without approved_by_caty=True.
  - Cannot transition to 'publicado' without BOTH reviewed_by_alejandro=True AND approved_by_caty=True.
  - Zero auto-spend, zero auto-publish, zero Telegram auto-send, zero PII in repo.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from scripts.ads.meta_audience import DEFAULT_PRIVATE_ADS_DIR, ensure_private_dir

DEFAULT_LEDGER_PATH = DEFAULT_PRIVATE_ADS_DIR / "ledger.json"

VALID_STATUSES: tuple[str, ...] = ("borrador", "aprobado", "publicado", "resultados")

# Brand-banned clichés (per Caty Erhard voice guidelines)
FORBIDDEN_BRAND_WORDS: tuple[str, ...] = (
    "luxury",
    "exclusivo",
    "exclusiva",
    "exclusivos",
    "exclusivas",
    "lujo",
    "lujoso",
    "lujosa",
    "elite",
    "élite",
    "vip",
    "garantizado",
    "garantizada",
)

# Regexes used to guarantee zero PII leaks into public/data/ads-summary.json
PII_EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
ISO_TIMESTAMP_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?\b")
PII_PHONE_CANDIDATE_RE = re.compile(r"(?:\+?\d[\d\s\-()]{8,}\d)")
PII_HOME_PATH_RE = re.compile(r"/(?:Users|home)/[a-zA-Z0-9._-]+")
FORBIDDEN_PUBLIC_KEYS = frozenset(
    {
        "email",
        "emails",
        "phone",
        "phones",
        "first_name",
        "last_name",
        "full_name",
        "contacts",
        "raw_csv",
        "plain_csv",
        "sha256_csv",
        "sqlite_path",
    }
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _contains_phone_number(text: str) -> bool:
    """Detect phone-like digit sequences (>= 10 digits) while ignoring ISO dates/timestamps."""
    scrubbed = ISO_TIMESTAMP_RE.sub(" ", text)
    for match in PII_PHONE_CANDIDATE_RE.finditer(scrubbed):
        digits = re.sub(r"\D", "", match.group(0))
        if 10 <= len(digits) <= 15:
            return True
    return False


def check_ad_copy_compliance(text: str) -> list[str]:
    """Check ad copy against Caty's brand voice and zero-PII rules."""
    issues: list[str] = []
    lowered = text.lower()
    for word in FORBIDDEN_BRAND_WORDS:
        if re.search(rf"\b{re.escape(word)}\b", lowered):
            issues.append(f"forbidden_brand_word:{word}")
    if PII_EMAIL_RE.search(text):
        issues.append("contains_email_address")
    if _contains_phone_number(text):
        issues.append("contains_phone_number")
    return issues


def assert_no_pii_in_public_payload(payload: dict[str, Any]) -> None:
    """Recursively verify that a public dashboard JSON payload contains ZERO PII or private paths."""

    def _walk_keys(obj: Any, path: str = "$") -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                if str(k).lower() in FORBIDDEN_PUBLIC_KEYS:
                    raise ValueError(f"PII GUARD: forbidden key '{k}' found at {path}.{k}")
                _walk_keys(v, f"{path}.{k}")
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                _walk_keys(item, f"{path}[{idx}]")

    _walk_keys(payload)
    serialized = json.dumps(payload, ensure_ascii=False)
    if PII_EMAIL_RE.search(serialized):
        raise ValueError("PII GUARD: email pattern detected in public summary payload.")
    if _contains_phone_number(serialized):
        raise ValueError("PII GUARD: phone number pattern detected in public summary payload.")
    if PII_HOME_PATH_RE.search(serialized):
        raise ValueError("PII GUARD: local filesystem user path detected in public summary payload.")


def default_seed_creatives() -> list[dict[str, Any]]:
    """Initial 8 ad copy drafts (4 angles x ES/EN) in Caty Erhard's authentic voice.

    Zero invented listings, prices, or claims. Zero forbidden buzzwords.
    All start at status='borrador' awaiting Alejandro review -> Caty Telegram approval.
    """
    now = utc_now_iso()
    return [
        {
            "id": "ad-01-costo-vida-es",
            "version": "v1",
            "kind": "creative",
            "angle": "costo_de_vida_san_pedro",
            "angle_label": {
                "es": "Costo de vida en San Pedro",
                "en": "Cost of Living in San Pedro",
            },
            "language": "es",
            "title": {
                "es": "Costo de vida real en San Pedro antes de firmar",
                "en": "Real San Pedro Cost of Living Before Signing",
            },
            "funnel_stage": "cold",
            "destination": "WhatsApp / Formulario Meta",
            "hooks": [
                "Si estás planeando mudarte a San Pedro Garza García, haz tus cuentas completas antes de firmar.",
                "La renta en San Pedro es solo la primera parte del presupuesto mensual.",
                "Nacida y criada en San Pedro: esto es lo que conviene revisar antes de elegir colonia.",
            ],
            "primary_text": (
                "Muchas familias llegan a San Pedro mirando solo la renta o el precio de compra, "
                "pero el día a día cambia mucho según la zona, la orientación de la casa, los traslados "
                "y los servicios en verano.\n\n"
                "Soy Caty Erhard, asesora inmobiliaria certificada con casi tres décadas acompañando "
                "a familias en San Pedro Garza García. Dividí el municipio en 15 zonas propias para "
                "ayudarte a ubicar qué zona encaja con tu presupuesto y tu rutina real.\n\n"
                "Escríbeme por WhatsApp si estás evaluando mudarte y te comparto mi guía y mi mapa 3D "
                "para empezar con claridad. Vendo propiedades. Asesoro personas."
            ),
            "headline": "Guía real para mudarte a San Pedro",
            "cta": "Enviar mensaje por WhatsApp",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "Borrador v1 alineado al Guion 01. Sin precios ni propiedades inventadas.",
            "metrics": None,
        },
        {
            "id": "ad-01-costo-vida-en",
            "version": "v1",
            "kind": "creative",
            "angle": "costo_de_vida_san_pedro",
            "angle_label": {
                "es": "Costo de vida en San Pedro",
                "en": "Cost of Living in San Pedro",
            },
            "language": "en",
            "title": {
                "es": "Costo de vida en San Pedro (variante EN · Houston/Texas)",
                "en": "San Pedro Cost of Living (EN · Houston/Texas Relocators)",
            },
            "funnel_stage": "cold",
            "destination": "Meta Instant Lead Form / WhatsApp",
            "hooks": [
                "Relocating to San Pedro Garza García? Look at the full monthly picture before you sign.",
                "Rent is only half the story when moving your family to San Pedro.",
            ],
            "primary_text": (
                "Moving to San Pedro Garza García from Texas or abroad brings practical questions "
                "portals rarely answer: which neighborhood fits your daily commute, how summer utilities "
                "behave, and what local landlords ask for on a lease.\n\n"
                "I am Caty Erhard, a fourth-generation certified real estate advisor born and raised in "
                "San Pedro, with nearly three decades guiding families who relocate, buy, or invest here. "
                "Message me for my plain-language neighborhood guide and interactive 3D map of San Pedro."
            ),
            "headline": "Relocating to San Pedro? Local Guide",
            "cta": "Send WhatsApp Message",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "EN variant for Houston/Texas relocation & cross-border buyers. Housing-policy compliant.",
            "metrics": None,
        },
        {
            "id": "ad-02-san-pedro-vs-mty-es",
            "version": "v1",
            "kind": "creative",
            "angle": "san_pedro_vs_monterrey",
            "angle_label": {
                "es": "Vivir en San Pedro vs. Monterrey",
                "en": "Living in San Pedro vs. Monterrey",
            },
            "language": "es",
            "title": {
                "es": "San Pedro o Monterrey: cómo elegir zona sin arrepentirte",
                "en": "San Pedro vs. Monterrey: Choosing the Right Area",
            },
            "funnel_stage": "cold",
            "destination": "WhatsApp / Formulario Meta",
            "hooks": [
                "¿Vivir en San Pedro o en Monterrey? La respuesta depende de tu rutina diaria, no del código postal.",
                "Antes de elegir colonia en el área metropolitana, compara tráfico, parques y presupuesto real.",
            ],
            "primary_text": (
                "Cada semana platico con familias que dudan entre vivir en San Pedro Garza García o en "
                "otras zonas de Monterrey como Carretera Nacional, Valle Poniente o Cumbres. "
                "No existe una sola zona perfecta para todos: importa dónde trabajas, los colegios, "
                "el tiempo en tráfico y cómo te gusta vivir el fin de semana.\n\n"
                "Con casi tres décadas asesorando en San Pedro y mi mapa interactivo de 15 zonas y 38 calles, "
                "te ayudo a comparar con los pies en la tierra. Mándame mensaje y platiquemos tu caso con calma."
            ),
            "headline": "San Pedro vs. Monterrey: decide con claridad",
            "cta": "Enviar mensaje por WhatsApp",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "Alineado a los guiones de Ventajas/Desventajas y Ubícate en Monterrey.",
            "metrics": None,
        },
        {
            "id": "ad-02-san-pedro-vs-mty-en",
            "version": "v1",
            "kind": "creative",
            "angle": "san_pedro_vs_monterrey",
            "angle_label": {
                "es": "Vivir en San Pedro vs. Monterrey",
                "en": "Living in San Pedro vs. Monterrey",
            },
            "language": "en",
            "title": {
                "es": "San Pedro vs. Monterrey (variante EN)",
                "en": "San Pedro vs. Monterrey (EN Variant)",
            },
            "funnel_stage": "cold",
            "destination": "Meta Instant Lead Form",
            "hooks": [
                "San Pedro or Monterrey? Here is how local families weigh commute, parks, and budget.",
                "Do not pick a Monterrey neighborhood from a map pin alone.",
            ],
            "primary_text": (
                "Choosing between San Pedro Garza García and surrounding Monterrey neighborhoods comes down "
                "to daily commute, parks, schools, and how your family lives day to day.\n\n"
                "As a lifelong San Pedro resident and certified advisor with nearly three decades in the "
                "local market, I walk you through my own 15-zone San Pedro map so you compare real options "
                "calmly before committing. Request a brief orientation call or message me on WhatsApp."
            ),
            "headline": "Compare San Pedro & Monterrey Locally",
            "cta": "Learn More",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "EN comparison draft for Texas/expat relocators.",
            "metrics": None,
        },
        {
            "id": "ad-03-asesoria-patrimonial-es",
            "version": "v1",
            "kind": "creative",
            "angle": "propiedades_seleccionadas",
            "angle_label": {
                "es": "Propiedades seleccionadas y asesoría directa",
                "en": "Curated Properties & Direct Advisory",
            },
            "language": "es",
            "title": {
                "es": "Asesoría directa para comprar o vender en San Pedro",
                "en": "Direct Advisory to Buy or Sell in San Pedro",
            },
            "funnel_stage": "warm",
            "destination": "WhatsApp",
            "hooks": [
                "Las mejores decisiones inmobiliarias en San Pedro rara vez empiezan en un portal masivo.",
                "Si vas a comprar o vender casa o departamento en San Pedro, hazlo con alguien que conoce cada calle.",
            ],
            "primary_text": (
                "En San Pedro Garza García, dos casas a tres cuadras de distancia pueden comportarse muy "
                "distinto en plusvalía, orientación y demanda real. Por eso mi trabajo no es solo mostrar "
                "propiedades, sino acompañarte con criterio local en cada paso.\n\n"
                "Soy Caty Erhard, cuarta generación en bienes raíces, certificada CONOCER/AMPI EC0110.02, "
                "con casi tres décadas trabajando en San Pedro. Si estás pensando en comprar, vender o "
                "evaluar tu propiedad con discreción y datos claros, escríbeme directo por WhatsApp.\n\n"
                "Vendo propiedades. Asesoro personas."
            ),
            "headline": "Compra o vende en San Pedro con criterio local",
            "cta": "Enviar mensaje por WhatsApp",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "Cubre el ángulo de propiedades de alto nivel sin usar palabras prohibidas de marca.",
            "metrics": None,
        },
        {
            "id": "ad-03-asesoria-patrimonial-en",
            "version": "v1",
            "kind": "creative",
            "angle": "propiedades_seleccionadas",
            "angle_label": {
                "es": "Propiedades seleccionadas y asesoría directa",
                "en": "Curated Properties & Direct Advisory",
            },
            "language": "en",
            "title": {
                "es": "Asesoría directa en San Pedro (variante EN)",
                "en": "Direct San Pedro Real Estate Advisory (EN)",
            },
            "funnel_stage": "warm",
            "destination": "WhatsApp / Meta Instant Lead Form",
            "hooks": [
                "Buying or selling a home in San Pedro Garza García? Local block-by-block knowledge matters.",
                "Real estate in San Pedro moves through trusted relationships as much as public portals.",
            ],
            "primary_text": (
                "In San Pedro Garza García, street orientation, zoning, and neighborhood dynamics can shift "
                "within a few blocks. Whether you are purchasing a residence, relocating from Texas, or "
                "planning to sell a family property, you deserve clear, unhurried guidance.\n\n"
                "I am Caty Erhard — fourth-generation real estate advisor, certified under CONOCER/AMPI "
                "EC0110.02, with nearly three decades focused on San Pedro. Send a message to talk through "
                "your timeline confidentially."
            ),
            "headline": "Trusted Local Advisor in San Pedro",
            "cta": "Send WhatsApp Message",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "EN warm/retargeting variant; zero banned words, zero invented listings.",
            "metrics": None,
        },
        {
            "id": "ad-04-mercado-2027-es",
            "version": "v1",
            "kind": "creative",
            "angle": "mercado_2027",
            "angle_label": {
                "es": "Mercado inmobiliario 2027",
                "en": "2027 Real Estate Market",
            },
            "language": "es",
            "title": {
                "es": "Planeando comprar, rentar o vender en San Pedro en 2027",
                "en": "Planning to Buy, Rent, or Sell in San Pedro in 2027",
            },
            "funnel_stage": "retargeting",
            "destination": "WhatsApp / Formulario Meta",
            "hooks": [
                "¿Estás planeando cambiar de casa o invertir en San Pedro en 2027? Empieza con el mapa claro.",
                "Antes de tomar decisiones en el mercado de San Pedro 2027, ubica bien tus opciones por zona.",
            ],
            "primary_text": (
                "Planear con meses de anticipación te da margen para comparar zonas con calma, revisar "
                "requisitos locales y no decidir con prisa.\n\n"
                "Preparé un mapa 3D interactivo de mis 15 zonas y 38 calles principales de San Pedro Garza "
                "García, junto con guías prácticas rumbo a 2027. Si estás pensando en comprar, vender o "
                "rentar el próximo año, mándame mensaje por WhatsApp y revisamos tu plan paso a paso."
            ),
            "headline": "Planea tu paso en San Pedro para 2027",
            "cta": "Enviar mensaje por WhatsApp",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "Ideal para retargeting de visitantes del mapa 3D y espectadores de YouTube/Reels.",
            "metrics": None,
        },
        {
            "id": "ad-04-mercado-2027-en",
            "version": "v1",
            "kind": "creative",
            "angle": "mercado_2027",
            "angle_label": {
                "es": "Mercado inmobiliario 2027",
                "en": "2027 Real Estate Market",
            },
            "language": "en",
            "title": {
                "es": "Mercado San Pedro 2027 (variante EN)",
                "en": "Planning Ahead for San Pedro in 2027 (EN)",
            },
            "funnel_stage": "retargeting",
            "destination": "Meta Instant Lead Form / WhatsApp",
            "hooks": [
                "Planning a move or property decision in San Pedro Garza García for 2027?",
                "Start exploring San Pedro's 15 neighborhoods in 3D before your 2027 move.",
            ],
            "primary_text": (
                "Planning ahead for 2027 gives you time to understand San Pedro's distinct neighborhoods, "
                "local lease requirements, and realistic budgets without rushing.\n\n"
                "Explore my interactive 3D map of San Pedro Garza García and reach out whenever you want "
                "a candid local perspective on buying, renting, or selling in 2027."
            ),
            "headline": "Your 2027 San Pedro Property Plan",
            "cta": "Learn More",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "notes": "EN retargeting draft for site & video viewers.",
            "metrics": None,
        },
    ]


def default_seed_audiences() -> list[dict[str, Any]]:
    now = utc_now_iso()
    return [
        {
            "id": "aud-crm-consented-pending",
            "version": "v0-pending-export",
            "kind": "audience",
            "title": {
                "es": "Lista propia de clientes con consentimiento (Meta Custom Audience)",
                "en": "Consented Client List (Meta Custom Audience)",
            },
            "audience_type": "custom_list",
            "source_kind": "pending_crm_export",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "counts": {
                "total_contacts_read": 0,
                "included_exported": 0,
                "excluded_consent_gate": 0,
                "duplicates_removed": 0,
            },
            "notes": (
                "Pendiente de cargar exportación CRM (~10,000 contactos) y verificar columna "
                "marketing_consent antes de generar CSV privado."
            ),
            "metrics": None,
        },
        {
            "id": "aud-lal-mx-1-3-plan",
            "version": "v0-spec",
            "kind": "audience",
            "title": {
                "es": "Audiencias similares MX 1%, 2%, 3% (Special Ad Audience · Vivienda)",
                "en": "MX 1%, 2%, 3% Lookalike / Housing Special Ad Audiences",
            },
            "audience_type": "lookalike_special_ad",
            "source_kind": "derived_from_custom_list",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "counts": {
                "total_contacts_read": 0,
                "included_exported": 0,
                "excluded_consent_gate": 0,
                "duplicates_removed": 0,
            },
            "notes": "Se crea manualmente en Meta Ads Manager a partir de la lista semilla con consentimiento (>= 1,000 MX recomendado).",
            "metrics": None,
        },
        {
            "id": "aud-retargeting-web-video-plan",
            "version": "v0-spec",
            "kind": "audience",
            "title": {
                "es": "Retargeting: visitantes web + espectadores de video (30/90 días)",
                "en": "Retargeting: Site Visitors + Video Viewers (30/90 days)",
            },
            "audience_type": "retargeting",
            "source_kind": "meta_pixel_and_video_engagement",
            "status": "borrador",
            "reviewed_by_alejandro": False,
            "reviewed_at": None,
            "approved_by_caty": False,
            "approved_at": None,
            "created_at": now,
            "updated_at": now,
            "counts": {
                "total_contacts_read": 0,
                "included_exported": 0,
                "excluded_consent_gate": 0,
                "duplicates_removed": 0,
            },
            "notes": "Requiere Meta Pixel en catyerhard.com / mapa 3D y retargeting de Reels/videos IG+FB (50%+ / ThruPlay).",
            "metrics": None,
        },
    ]


def load_ledger(ledger_path: Path = DEFAULT_LEDGER_PATH) -> dict[str, Any]:
    if not ledger_path.exists():
        raise FileNotFoundError(f"Ledger not found at {ledger_path}. Run `ledger.py init` first.")
    return json.loads(ledger_path.read_text(encoding="utf-8"))


def save_ledger(ledger: dict[str, Any], ledger_path: Path = DEFAULT_LEDGER_PATH) -> Path:
    ensure_private_dir(ledger_path.parent)
    ledger["updated_at"] = utc_now_iso()
    ledger_path.write_text(json.dumps(ledger, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(ledger_path, 0o600)
    return ledger_path


def init_ledger(ledger_path: Path = DEFAULT_LEDGER_PATH, force: bool = False) -> dict[str, Any]:
    if ledger_path.exists() and not force:
        return load_ledger(ledger_path)

    creatives = default_seed_creatives()
    for c in creatives:
        for field_text in (c["primary_text"], c["headline"], *c["hooks"]):
            issues = check_ad_copy_compliance(field_text)
            if issues:
                raise ValueError(f"Seed creative {c['id']} failed compliance check: {issues}")

    now = utc_now_iso()
    ledger: dict[str, Any] = {
        "schema_version": "1.0",
        "owner": "Caty Erhard (reviewed by Alejandro)",
        "policy": {
            "auto_spend": False,
            "auto_publish": False,
            "housing_special_ad_category": True,
            "consent_required": True,
            "approval_mode": "one_at_a_time_telegram",
        },
        "created_at": now,
        "updated_at": now,
        "audiences": default_seed_audiences(),
        "creatives": creatives,
    }
    save_ledger(ledger, ledger_path)
    return ledger


def register_audience_from_report(
    *,
    ledger_path: Path,
    report: dict[str, Any],
    audience_id: str,
    title: str,
) -> dict[str, Any]:
    ledger = init_ledger(ledger_path, force=False)
    now = utc_now_iso()
    entry = {
        "id": audience_id,
        "version": report.get("audience_version", audience_id),
        "kind": "audience",
        "title": {"es": title, "en": title},
        "audience_type": "custom_list",
        "source_kind": report.get("source_kind", "unknown"),
        "status": "borrador",
        "reviewed_by_alejandro": False,
        "reviewed_at": None,
        "approved_by_caty": False,
        "approved_at": None,
        "created_at": now,
        "updated_at": now,
        "counts": {
            "total_contacts_read": int(report["counts"]["total_contacts_read"]),
            "included_exported": int(report["counts"]["included_exported"]),
            "excluded_consent_gate": int(report["counts"]["excluded_consent_gate"]),
            "duplicates_removed": int(report["counts"]["duplicates_removed"]),
        },
        "meta_readiness": report.get("meta_readiness", {}),
        "notes": "Generado localmente con filtro estricto de consentimiento. Pendiente de revisión humana.",
        "metrics": None,
    }
    audiences = [a for a in ledger["audiences"] if a["id"] != audience_id]
    audiences.insert(0, entry)
    ledger["audiences"] = audiences
    save_ledger(ledger, ledger_path)
    return entry


def update_item_status(
    *,
    ledger_path: Path,
    item_id: str,
    new_status: str,
    alejandro_reviewed: bool | None = None,
    caty_approved: bool | None = None,
    note: str | None = None,
    metrics: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if new_status not in VALID_STATUSES:
        raise ValueError(f"Invalid status '{new_status}'. Allowed: {VALID_STATUSES}")

    ledger = load_ledger(ledger_path)
    target: dict[str, Any] | None = None
    for bucket in ("audiences", "creatives"):
        for item in ledger[bucket]:
            if item["id"] == item_id:
                target = item
                break
    if target is None:
        raise KeyError(f"Item '{item_id}' not found in ledger.")

    now = utc_now_iso()
    if alejandro_reviewed is True:
        target["reviewed_by_alejandro"] = True
        target["reviewed_at"] = now
    elif alejandro_reviewed is False:
        target["reviewed_by_alejandro"] = False
        target["reviewed_at"] = None

    if caty_approved is True:
        target["approved_by_caty"] = True
        target["approved_at"] = now
    elif caty_approved is False:
        target["approved_by_caty"] = False
        target["approved_at"] = None

    # Enforce human approval gates before advancing status
    if new_status == "aprobado" and not target.get("approved_by_caty"):
        raise ValueError(
            f"Cannot mark '{item_id}' as 'aprobado' without Caty's explicit approval (--caty-approved)."
        )
    if new_status in {"publicado", "resultados"}:
        if not (target.get("reviewed_by_alejandro") and target.get("approved_by_caty")):
            raise ValueError(
                f"Cannot mark '{item_id}' as '{new_status}' unless BOTH Alejandro reviewed "
                f"and Caty approved it first."
            )

    target["status"] = new_status
    target["updated_at"] = now
    if note:
        target["notes"] = note
    if metrics is not None:
        target["metrics"] = metrics

    save_ledger(ledger, ledger_path)
    return target


def _is_actionable_for_approval(item: dict[str, Any]) -> bool:
    """Exclude v0 planning placeholders until a real export/draft exists."""
    version = str(item.get("version") or "")
    return not version.startswith("v0-")


def next_approval_item(
    ledger: dict[str, Any],
    *,
    stage: str = "caty",
) -> dict[str, Any] | None:
    """Return ONLY the single next actionable item awaiting review/approval (one-at-a-time queue)."""
    all_items = [
        item
        for item in (*ledger.get("creatives", []), *ledger.get("audiences", []))
        if _is_actionable_for_approval(item)
    ]
    if stage == "alejandro":
        for item in all_items:
            if item.get("status") == "borrador" and not item.get("reviewed_by_alejandro"):
                return item
        return None

    # stage == "caty": prefer items already reviewed by Alejandro, else first actionable borrador
    for item in all_items:
        if (
            item.get("status") == "borrador"
            and item.get("reviewed_by_alejandro")
            and not item.get("approved_by_caty")
        ):
            return item
    for item in all_items:
        if item.get("status") == "borrador" and not item.get("approved_by_caty"):
            return item
    return None


def format_telegram_approval_draft(item: dict[str, Any]) -> str:
    """Draft a short, warm Spanish Telegram message for Caty to approve ONE item at a time."""
    title = item["title"]["es"] if isinstance(item.get("title"), dict) else str(item.get("title", ""))
    if item.get("kind") == "creative":
        hook = (item.get("hooks") or [""])[0]
        return (
            f"Hola Caty, te comparto 1 borrador de anuncio para tu visto bueno "
            f"(no se publica ni se gasta nada hasta que tú nos digas):\n\n"
            f"• Tema: {title}\n"
            f"• Frase inicial: «{hook}»\n"
            f"• Texto:\n{item.get('primary_text', '')}\n\n"
            f"¿Te suena bien así en tu voz, o le cambiamos algo?"
        )
    return (
        f"Hola Caty, tenemos lista para tu visto bueno 1 audiencia de anuncios "
        f"(solo contactos con permiso confirmado; nada se sube ni se gasta sin tu aprobación):\n\n"
        f"• Audiencia: {title}\n"
        f"• Estado: {item.get('status')}\n\n"
        f"¿Nos das luz verde para avanzar con este paso?"
    )


def build_public_summary(ledger: dict[str, Any]) -> dict[str, Any]:
    """Build a strictly non-PII aggregate summary JSON for the read-only dashboard panel."""
    audiences = ledger.get("audiences", [])
    creatives = ledger.get("creatives", [])

    def _status_counts(items: Sequence[dict[str, Any]]) -> dict[str, int]:
        counts = {s: 0 for s in VALID_STATUSES}
        for it in items:
            st = it.get("status", "borrador")
            if st in counts:
                counts[st] += 1
        return counts

    # Find latest packaged custom audience counts (aggregate integers only)
    latest_custom = next(
        (a for a in audiences if a.get("audience_type") == "custom_list"),
        None,
    )
    custom_counts = (latest_custom or {}).get("counts") or {
        "total_contacts_read": 0,
        "included_exported": 0,
        "excluded_consent_gate": 0,
        "duplicates_removed": 0,
    }

    public_audiences = [
        {
            "id": a["id"],
            "version": a["version"],
            "title": a["title"],
            "audienceType": a.get("audience_type", "custom_list"),
            "status": a["status"],
            "reviewedByAlejandro": bool(a.get("reviewed_by_alejandro")),
            "approvedByCaty": bool(a.get("approved_by_caty")),
            "includedCount": int((a.get("counts") or {}).get("included_exported", 0)),
            "excludedConsentCount": int((a.get("counts") or {}).get("excluded_consent_gate", 0)),
            "updatedAt": a.get("updated_at", ""),
        }
        for a in audiences
    ]

    public_creatives = [
        {
            "id": c["id"],
            "version": c["version"],
            "angle": c["angle"],
            "angleLabel": c["angle_label"],
            "language": c["language"],
            "title": c["title"],
            "funnelStage": c.get("funnel_stage", "cold"),
            "destination": c.get("destination", "WhatsApp"),
            "headline": c.get("headline", ""),
            "hookPreview": (c.get("hooks") or [""])[0],
            "cta": c.get("cta", ""),
            "status": c["status"],
            "reviewedByAlejandro": bool(c.get("reviewed_by_alejandro")),
            "approvedByCaty": bool(c.get("approved_by_caty")),
            "updatedAt": c.get("updated_at", ""),
        }
        for c in creatives
    ]

    next_item = next_approval_item(ledger, stage="caty")

    summary: dict[str, Any] = {
        "schemaVersion": "1.0",
        "updatedAt": ledger.get("updated_at", utc_now_iso()),
        "guardrails": {
            "autoSpend": False,
            "autoPublish": False,
            "consentRequired": True,
            "housingSpecialAdCategory": True,
            "approvalMode": "one_at_a_time_telegram",
            "piiIncluded": False,
        },
        "campaignPhase": {
            "current": "phase_0_foundation",
            "label": {
                "es": "Fase 0 · Preparación y revisión (sin gasto activo)",
                "en": "Phase 0 · Foundation & Review (zero active spend)",
            },
            "testBudgetLadder": {
                "es": "Prueba inicial sugerida: $300–$500 MXN/día (14 días, con tope fijo)",
                "en": "Suggested first test: $300–$500 MXN/day (14 days, hard cap)",
            },
            "geoTargets": {
                "es": "San Pedro Garza García + área metropolitana de Monterrey (radio mín. 25 km) · Variante Houston/Texas",
                "en": "San Pedro Garza García + Monterrey metro (min 15-mi/25km radius) · Houston/Texas variant",
            },
            "objectives": {
                "es": "Prospectos vía clic a WhatsApp y Formulario de Meta",
                "en": "Leads via Click-to-WhatsApp and Meta Instant Lead Form",
            },
        },
        "totals": {
            "audiences": _status_counts(audiences),
            "creatives": _status_counts(creatives),
            "customAudienceCounts": {
                "totalContactsRead": int(custom_counts.get("total_contacts_read", 0)),
                "consentedIncluded": int(custom_counts.get("included_exported", 0)),
                "excludedByConsent": int(custom_counts.get("excluded_consent_gate", 0)),
                "duplicatesRemoved": int(custom_counts.get("duplicates_removed", 0)),
            },
        },
        "nextForApproval": (
            {
                "id": next_item["id"],
                "kind": next_item["kind"],
                "title": next_item["title"],
                "status": next_item["status"],
            }
            if next_item
            else None
        ),
        "audiences": public_audiences,
        "creatives": public_creatives,
    }

    assert_no_pii_in_public_payload(summary)
    return summary


def export_public_summary(
    *,
    ledger_path: Path = DEFAULT_LEDGER_PATH,
    out_path: Path,
) -> dict[str, Any]:
    ledger = load_ledger(ledger_path)
    summary = build_public_summary(ledger)
    assert_no_pii_in_public_payload(summary)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Manage Caty's private Meta Ads ledger and public non-PII summary.")
    parser.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER_PATH, help="Private ledger JSON path.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_init = sub.add_parser("init", help="Initialize private ads dir (chmod 700) and seed draft ledger.")
    p_init.add_argument("--force", action="store_true", help="Overwrite existing ledger.")

    p_reg = sub.add_parser("register-audience", help="Register a packaged audience report in the private ledger.")
    p_reg.add_argument("--report", type=Path, required=True)
    p_reg.add_argument("--id", required=True)
    p_reg.add_argument("--title", default="Lista clientes con consentimiento (Meta Custom Audience)")

    p_upd = sub.add_parser("update-status", help="Transition an item status with human approval guards.")
    p_upd.add_argument("--id", required=True)
    p_upd.add_argument("--status", choices=VALID_STATUSES, required=True)
    p_upd.add_argument("--alejandro-reviewed", action="store_true", default=None)
    p_upd.add_argument("--caty-approved", action="store_true", default=None)
    p_upd.add_argument("--note", default=None)

    p_next = sub.add_parser("next-approval", help="Show the single next item awaiting review/approval.")
    p_next.add_argument("--for", dest="stage", choices=("alejandro", "caty"), default="caty")

    p_exp = sub.add_parser("export-public-summary", help="Export sanitized non-PII summary JSON for the dashboard.")
    p_exp.add_argument("--out", type=Path, required=True)

    args = parser.parse_args(argv)
    ledger_path = args.ledger.expanduser()

    if args.cmd == "init":
        ledger = init_ledger(ledger_path, force=args.force)
        print(
            json.dumps(
                {
                    "ok": True,
                    "ledger": str(ledger_path),
                    "audiences": len(ledger["audiences"]),
                    "creatives": len(ledger["creatives"]),
                },
                ensure_ascii=False,
            )
        )
        return 0

    if args.cmd == "register-audience":
        report = json.loads(args.report.expanduser().read_text(encoding="utf-8"))
        entry = register_audience_from_report(
            ledger_path=ledger_path,
            report=report,
            audience_id=args.id,
            title=args.title,
        )
        print(json.dumps({"ok": True, "entry": entry}, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "update-status":
        updated = update_item_status(
            ledger_path=ledger_path,
            item_id=args.id,
            new_status=args.status,
            alejandro_reviewed=args.alejandro_reviewed,
            caty_approved=args.caty_approved,
            note=args.note,
        )
        print(json.dumps({"ok": True, "item": updated}, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "next-approval":
        ledger = load_ledger(ledger_path)
        item = next_approval_item(ledger, stage=args.stage)
        if item is None:
            print(json.dumps({"ok": True, "next": None}, ensure_ascii=False))
        else:
            print(
                json.dumps(
                    {
                        "ok": True,
                        "stage": args.stage,
                        "next": {
                            "id": item["id"],
                            "kind": item["kind"],
                            "status": item["status"],
                            "title": item["title"],
                        },
                        "telegram_draft_es": format_telegram_approval_draft(item),
                    },
                    ensure_ascii=False,
                    indent=2,
                )
            )
        return 0

    if args.cmd == "export-public-summary":
        summary = export_public_summary(ledger_path=ledger_path, out_path=args.out.expanduser())
        print(
            json.dumps(
                {
                    "ok": True,
                    "out": str(args.out),
                    "creatives": len(summary["creatives"]),
                    "audiences": len(summary["audiences"]),
                    "pii_included": summary["guardrails"]["piiIncluded"],
                },
                ensure_ascii=False,
            )
        )
        return 0

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
