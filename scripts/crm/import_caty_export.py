#!/usr/bin/env python3
"""Import Caty's own contact export (CSV from her email) into the CRM with smart dedupe.

Unlike the generic importer, this one:
- matches by ANY phone / ANY email against existing contacts (not only primary),
- falls back to exact normalized full-name match for rows that have no phone/email,
- skips ambiguous name-only matches (same name already used by several contacts),
- enriches existing contacts (phones, emails, label, tags, notes, last_contacted)
  instead of duplicating them,
- never prints names, phones or emails.

Usage:
  python3 scripts/crm/import_caty_export.py --files a.csv [b.csv] [--apply]
"""
from __future__ import annotations

import argparse
import collections
import csv
import json
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_contacts as ic  # noqa: E402

DEFAULT_DB = Path.home() / ".hermes/profiles/caty/crm/crm.sqlite"
SOURCE_NAME = "Caty Erhard email 2026-12-22"
SOURCE_TAG = "Caty DB"


def norm_name_tokens(name: Optional[str]) -> str:
    txt = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z ]", " ", txt).split())


def split_multi(value: Optional[str]) -> List[str]:
    if not value:
        return []
    return [p.strip() for p in re.split(r"[;,\n]+", value) if p.strip()]


def read_rows(files: List[Path]) -> List[Dict[str, str]]:
    rows: List[Dict[str, str]] = []
    seen: Set[tuple] = set()
    for f in files:
        with open(f, encoding="utf-8-sig", newline="") as fh:
            for r in csv.DictReader(fh):
                key = (
                    norm_name_tokens(r.get("Nombre")),
                    tuple(ic.normalize_phone_e164(p) for p in split_multi(r.get("Teléfono") or r.get("Otros teléfonos")) if ic.normalize_phone_e164(p)),
                    tuple(sorted(e.lower() for e in split_multi(r.get("Email") or r.get("Otros emails")) if "@" in e)),
                )
                if key in seen:
                    continue
                seen.add(key)
                rows.append(r)
    return rows


def build_notes(r: Dict[str, str]) -> Optional[str]:
    parts: List[str] = []
    if r.get("Interés o propiedad"):
        parts.append(f"Interés: {r['Interés o propiedad'].strip()}")
    if r.get("Empresa"):
        parts.append(f"Empresa: {r['Empresa'].strip()}")
    if r.get("Asesora"):
        parts.append(f"Asesora: {r['Asesora'].strip()}")
    if r.get("Fuentes"):
        parts.append(f"Fuentes: {r['Fuentes'].strip()}")
    if r.get("Notas"):
        parts.append(r["Notas"].strip())
    if r.get("Por revisar"):
        parts.append(f"Por revisar: {r['Por revisar'].strip()}")
    return "\n".join(dict.fromkeys(p for p in parts if p)) or None


def merge_notes(existing: Optional[str], incoming: Optional[str]) -> Optional[str]:
    if not incoming:
        return existing
    if not existing:
        return incoming
    have = [line.strip() for line in existing.splitlines()]
    add = [line for line in incoming.splitlines() if line.strip() and line.strip() not in have]
    return "\n".join(have + add) if add else existing


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--files", nargs="+", required=True)
    ap.add_argument("--db", default=str(DEFAULT_DB))
    ap.add_argument("--apply", action="store_true", help="Write to the database (default is a dry run)")
    args = ap.parse_args()

    rows = read_rows([Path(f).expanduser() for f in args.files])
    now = ic.utc_now_iso()
    conn = sqlite3.connect(str(Path(args.db).expanduser()))
    conn.row_factory = sqlite3.Row

    cols = {r[1] for r in conn.execute("PRAGMA table_info(contacts)")}
    contacts = list(conn.execute("SELECT * FROM contacts WHERE is_synthetic = 0"))

    phone_idx: Dict[str, Set[str]] = collections.defaultdict(set)
    email_idx: Dict[str, Set[str]] = collections.defaultdict(set)
    name_idx: Dict[str, Set[str]] = collections.defaultdict(set)
    by_id: Dict[str, sqlite3.Row] = {}
    existing_name_counts: Dict[str, int] = collections.Counter()

    def add_to_index(cid: str, name: Optional[str], phones: List[str], emails: List[str]) -> None:
        for p in phones:
            if p:
                phone_idx[p].add(cid)
        for e in emails:
            if e:
                email_idx[e.lower()].add(cid)
        nk = norm_name_tokens(name)
        if nk:
            name_idx[nk].add(cid)

    for c in contacts:
        by_id[c["id"]] = c
        phones = json.loads(c["phones"] or "[]")
        emails = json.loads(c["emails"] or "[]")
        add_to_index(c["id"], c["full_name"], phones, emails)
        nk = norm_name_tokens(c["full_name"])
        if nk:
            existing_name_counts[nk] += 1

    stats = collections.Counter()
    inserts: List[Dict[str, Any]] = []
    updates: List[Dict[str, Any]] = []

    def pick_candidate(cands: Set[str], name: str) -> Optional[str]:
        if len(cands) == 1:
            return next(iter(cands))
        compat = [cid for cid in cands if ic.names_compatible(by_id[cid]["full_name"], name)]
        if len(compat) == 1:
            return compat[0]
        pool = compat or sorted(cands)
        nk = set(norm_name_tokens(name).split())
        best = None
        best_score = (-1, -1)
        for cid in sorted(pool):
            score = len(nk & set(norm_name_tokens(by_id[cid]["full_name"]).split()))
            cand = by_id[cid]
            has_ph = 1 if (cand["primary_phone"] or cand["phones"] not in (None, "[]")) else 0
            if (score, has_ph) > best_score:
                best, best_score = cid, (score, has_ph)
        return best

    for r in rows:
        name = (r.get("Nombre") or "").strip()
        if not name:
            stats["skipped_no_name"] += 1
            continue
        phones: List[str] = []
        for p in split_multi(r.get("Teléfono")) + split_multi(r.get("Otros teléfonos")):
            n = ic.normalize_phone_e164(p)
            if n and n not in phones:
                phones.append(n)
        emails: List[str] = []
        for e in split_multi(r.get("Email")) + split_multi(r.get("Otros emails")):
            e = e.strip().lower()
            if "@" in e and e not in emails:
                emails.append(e)

        label = (r.get("Tipo") or "").strip() or None
        notes = build_notes(r)
        tags = [t for t in [SOURCE_TAG, label] if t]
        last_contacted = ic.normalize_date_str(r.get("Última fecha")) or None

        cands: Set[str] = set()
        for p in phones:
            cands |= phone_idx.get(p, set())
        for e in emails:
            cands |= email_idx.get(e, set())

        target: Optional[str] = None
        how = None
        if cands:
            target = pick_candidate(cands, name)
            how = "phone_or_email"
        elif phones or emails:
            how = "new"
        else:
            same = name_idx.get(norm_name_tokens(name), set())
            # name-only rows: only trust an existing contact if that name is unique in the DB
            if len(same) == 1 and existing_name_counts[norm_name_tokens(name)] == 1:
                target = next(iter(same))
                how = "name"
            elif len(same) > 1:
                stats["skipped_ambiguous_name"] += 1
                continue
            else:
                how = "new"

        if target:
            c = by_id[target]
            cur_phones = json.loads(c["phones"] or "[]")
            cur_emails = json.loads(c["emails"] or "[]")
            new_phones = ic.merge_list(cur_phones, phones)
            new_emails = ic.merge_list(cur_emails, emails)
            new_tags = ic.merge_list(json.loads(c["tags"] or "[]"), tags)
            new_notes = merge_notes(c["notes"], notes)
            new_label = c["label"] or label
            new_last = c["last_contacted"] or last_contacted
            raw_merged = ic.merge_lossless_raw(c["raw_json"], SOURCE_NAME, r)
            changed = (
                new_phones != cur_phones or new_emails != cur_emails
                or new_tags != json.loads(c["tags"] or "[]")
                or new_notes != c["notes"] or new_label != c["label"]
                or new_last != c["last_contacted"]
            )
            if changed:
                updates.append({
                    "id": target,
                    "phones": json.dumps(new_phones, ensure_ascii=False),
                    "primary_phone": c["primary_phone"] or (new_phones[0] if new_phones else None),
                    "emails": json.dumps(new_emails, ensure_ascii=False),
                    "primary_email": c["primary_email"] or (new_emails[0] if new_emails else None),
                    "tags": json.dumps(new_tags, ensure_ascii=False),
                    "notes": new_notes,
                    "label": new_label,
                    "last_contacted": new_last,
                    "raw_json": json.dumps(raw_merged, ensure_ascii=False),
                    "updated_at": now,
                })
                stats[f"updated_by_{how}"] += 1
            else:
                stats["unchanged"] += 1
            continue

        # create new
        rec = ic.build_canonical_contact(
            full_name=name,
            first_name=None,
            last_name=None,
            phones=phones,
            emails=emails,
            birthday=None,
            address=None,
            colony=None,
            city=None,
            state=None,
            postal=None,
            country="MX",
            zone=None,
            label=label,
            tags=tags,
            notes=notes,
            source=SOURCE_NAME,
            last_contacted=last_contacted,
            marketing_consent="unknown",
            consent_source=None,
            consent_updated_at=None,
            do_not_contact=0,
            is_synthetic=0,
            raw_obj=r,
            created_at=now,
            updated_at=now,
        )
        inserts.append(rec)
        # avoid UNIQUE(dedupe_key) collisions inside this batch
        cid = rec["id"]
        if cid in by_id:
            stats["skipped_duplicate_key"] += 1
            inserts.pop()
            continue
        by_id[cid] = {
            "id": cid, "full_name": rec["full_name"], "phones": json.dumps(rec["phones"]),
            "primary_phone": rec["primary_phone"], "emails": json.dumps(rec["emails"]),
            "primary_email": rec["primary_email"], "label": rec["label"],
            "tags": json.dumps(rec["tags"]), "notes": rec["notes"], "last_contacted": rec["last_contacted"],
            "raw_json": json.dumps(ic.wrap_raw_source(SOURCE_NAME, rec["raw_obj"])), "source": rec["source"],
        }  # type: ignore[assignment]
        for p in phones:
            phone_idx[p].add(cid)
        for e in emails:
            email_idx[e].add(cid)
        nk = norm_name_tokens(rec["full_name"])
        if nk:
            name_idx[nk].add(cid)
        stats["inserted"] += 1

    summary = {
        "rows_read": len(rows),
        "inserted": stats["inserted"],
        "updated": sum(v for k, v in stats.items() if k.startswith("updated_by_")),
        "updated_by_phone_or_email": stats["updated_by_phone_or_email"],
        "updated_by_name": stats["updated_by_name"],
        "unchanged": stats["unchanged"],
        "skipped_ambiguous_name": stats["skipped_ambiguous_name"],
        "skipped_no_name": stats["skipped_no_name"],
        "skipped_duplicate_key": stats["skipped_duplicate_key"],
        "dry_run": not args.apply,
    }
    print(json.dumps(summary, ensure_ascii=False))

    if args.apply:
        cur = conn.cursor()
        for u in updates:
            cur.execute(
                "UPDATE contacts SET phones=?, primary_phone=?, emails=?, primary_email=?, tags=?, notes=?, "
                "label=?, last_contacted=?, raw_json=?, updated_at=? WHERE id=?",
                (u["phones"], u["primary_phone"], u["emails"], u["primary_email"], u["tags"], u["notes"],
                 u["label"], u["last_contacted"], u["raw_json"], u["updated_at"], u["id"]),
            )
        for rec in inserts:
            raw_wrapped = ic.wrap_raw_source(SOURCE_NAME, rec["raw_obj"])
            cur.execute(
                """INSERT INTO contacts (
                  id, full_name, first_name, last_name,
                  phones, primary_phone, emails, primary_email,
                  birthday, address, colony, city, state, zip, country, zone,
                  label, tags, notes, source, last_contacted,
                  marketing_consent, consent_source, consent_updated_at,
                  do_not_contact, is_synthetic, dedupe_key, raw_json,
                  created_at, updated_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    rec["id"], rec["full_name"], rec["first_name"], rec["last_name"],
                    json.dumps(rec["phones"], ensure_ascii=False), rec["primary_phone"],
                    json.dumps(rec["emails"], ensure_ascii=False), rec["primary_email"],
                    rec["birthday"], rec["address"], rec["colony"], rec["city"], rec["state"], rec["zip"],
                    rec["country"], rec["zone"], rec["label"], json.dumps(rec["tags"], ensure_ascii=False),
                    rec["notes"], rec["source"], rec["last_contacted"], rec["marketing_consent"],
                    rec["consent_source"], rec["consent_updated_at"], rec["do_not_contact"],
                    rec["is_synthetic"], rec["dedupe_key"], json.dumps(raw_wrapped, ensure_ascii=False),
                    rec["created_at"], rec["updated_at"],
                ),
            )
        conn.commit()
        total = conn.execute("SELECT COUNT(*) FROM contacts").fetchone()[0]
        print(json.dumps({"applied": True, "contacts_total": total}))
    conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
