"""Synthetic fixture test suite for Caty's Meta Paid-Ads foundation.

All test contacts are 100% synthetic (RFC 2606 @example.com / 555 test phones)
and all file outputs are written to tempfile.TemporaryDirectory() outside the repo.
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path

from scripts.ads.ledger import (
    assert_no_pii_in_public_payload,
    build_public_summary,
    check_ad_copy_compliance,
    default_seed_creatives,
    export_public_summary,
    format_telegram_approval_draft,
    init_ledger,
    next_approval_item,
    register_audience_from_report,
    update_item_status,
)
from scripts.ads.meta_audience import (
    META_COLUMNS,
    assert_outside_repo,
    evaluate_consent,
    find_repo_root,
    normalize_city,
    normalize_country,
    normalize_email,
    normalize_phone_e164,
    package_contacts,
    phone_for_meta_hash,
    read_contacts_csv,
    read_contacts_sqlite,
    split_full_name,
    write_packaging_outputs,
)


def _synthetic_contacts() -> list[dict[str, object]]:
    """Synthetic fixture covering consent states, MX/US phones, dupes, and edge cases."""
    return [
        # 1. Valid MX consented (legacy +52 1 mobile format + accented name + SPGG shorthand)
        {
            "id": "syn-001",
            "full_name": "Lic. Sofía Martínez Garza",
            "emails": '["  SOFIA.Marti@example.com  "]',
            "phones": '["+52 1 (81) 5550-0101"]',
            "city": "SPGG",
            "zip": "66220",
            "country": "México",
            "marketing_consent": "granted",
            "do_not_contact": 0,
        },
        # 2. Valid MX consented (10-digit local phone, split fn/ln, email + invalid second email)
        {
            "id": "syn-002",
            "first_name": "José Luis",
            "last_name": "Trevino-López",
            "emails": "not-an-email; jose.trevino@example.org",
            "phones": "8155500102",
            "city": "Monterrey",
            "zip": "64000",
            "country": "",
            "marketing_consent": "true",
            "do_not_contact": False,
        },
        # 3. Valid US/Texas consented (Houston buyer, +1 phone, ZIP+4)
        {
            "id": "syn-003",
            "full_name": "Daniela Carter",
            "emails": "daniela.carter@example.net",
            "phones": "+1 (713) 555-0144",
            "city": "Houston",
            "zip": "77056-1234",
            "country": "",
            "marketing_consent": "si",
            "do_not_contact": 0,
        },
        # 4. Duplicate of syn-001 by email (should be deduped)
        {
            "id": "syn-004",
            "full_name": "Sofia Martinez",
            "emails": "sofia.marti@example.com",
            "phones": "044 81 5550 0199",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": "1",
            "do_not_contact": 0,
        },
        # 5. Duplicate of syn-002 by phone (legacy 044 format -> same +528155500102)
        {
            "id": "syn-005",
            "full_name": "Jose L Trevino",
            "emails": "",
            "phones": "044 81 5550 0102",
            "city": "MTY",
            "zip": "64000",
            "country": "MX",
            "marketing_consent": "opt_in",
            "do_not_contact": 0,
        },
        # 6. Consented phone-only contact (no email, valid phone)
        {
            "id": "syn-006",
            "full_name": "Arq. Roberto Sada",
            "emails": "",
            "phones": "52 81 5550 0106",
            "city": "San Pedro Garza García",
            "zip": "66260",
            "country": "MX",
            "marketing_consent": "autorizado",
            "do_not_contact": 0,
        },
        # 7. EXCLUDED: consent missing / null
        {
            "id": "syn-007",
            "full_name": "Sin Permiso Uno",
            "emails": "no-consent-null@example.com",
            "phones": "+528155500107",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": None,
            "do_not_contact": 0,
        },
        # 8. EXCLUDED: consent explicitly false
        {
            "id": "syn-008",
            "full_name": "Sin Permiso Dos",
            "emails": "no-consent-false@example.com",
            "phones": "+528155500108",
            "city": "Monterrey",
            "zip": "64000",
            "country": "MX",
            "marketing_consent": "false",
            "do_not_contact": 0,
        },
        # 9. EXCLUDED: consent revoked
        {
            "id": "syn-009",
            "full_name": "Baja Voluntaria",
            "emails": "revoked@example.com",
            "phones": "+528155500109",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": "revoked",
            "do_not_contact": 0,
        },
        # 10. EXCLUDED: do_not_contact overrides granted consent
        {
            "id": "syn-010",
            "full_name": "No Molestar",
            "emails": "dnc@example.com",
            "phones": "+528155500110",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": "granted",
            "do_not_contact": 1,
        },
        # 11. EXCLUDED: consented but both email and phone are invalid
        {
            "id": "syn-011",
            "full_name": "Datos Incompletos",
            "emails": "bad@@example",
            "phones": "12345",
            "city": "Monterrey",
            "zip": "64000",
            "country": "MX",
            "marketing_consent": "yes",
            "do_not_contact": 0,
        },
        # 12. EXCLUDED: unrecognized consent token (fail-closed)
        {
            "id": "syn-012",
            "full_name": "Estado Desconocido",
            "emails": "maybe@example.com",
            "phones": "+528155500112",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": "maybe_later",
            "do_not_contact": 0,
        },
        # 13. EXCLUDED BY DEFAULT: CRM synthetic test flag (is_synthetic=1)
        {
            "id": "syn-013",
            "full_name": "Contacto Sintetico CRM",
            "emails": "[]",
            "primary_email": "synthetic.only@example.com",
            "phones": "[]",
            "primary_phone": "+528155500113",
            "city": "San Pedro",
            "zip": "66220",
            "country": "MX",
            "marketing_consent": "granted",
            "do_not_contact": 0,
            "is_synthetic": 1,
        },
    ]


class TestNormalization(unittest.TestCase):
    def test_email_normalization_and_validation(self) -> None:
        self.assertEqual(normalize_email("  Alice.Test@Example.COM "), ("alice.test@example.com", True))
        self.assertEqual(normalize_email("mailto:bob@example.mx"), ("bob@example.mx", True))
        self.assertEqual(normalize_email("bad..dots@example.com"), ("", False))
        self.assertEqual(normalize_email("not-an-email"), ("", False))
        self.assertEqual(normalize_email("missing@tld"), ("", False))

    def test_phone_e164_mx_and_us(self) -> None:
        self.assertEqual(normalize_phone_e164("81 5550 0101"), ("+528155500101", True))
        self.assertEqual(normalize_phone_e164("+52 1 (81) 5550-0101"), ("+528155500101", True))
        self.assertEqual(normalize_phone_e164("044 81 5550 0101"), ("+528155500101", True))
        self.assertEqual(normalize_phone_e164("045-81-5550-0101"), ("+528155500101", True))
        self.assertEqual(normalize_phone_e164("528155500101"), ("+528155500101", True))
        self.assertEqual(normalize_phone_e164("+1 (713) 555-0144"), ("+17135550144", True))
        self.assertEqual(normalize_phone_e164("0000000000"), ("", False))
        self.assertEqual(normalize_phone_e164("abc1234567"), ("", False))
        self.assertEqual(normalize_phone_e164("12345"), ("", False))
        self.assertEqual(phone_for_meta_hash("+528155500101"), "528155500101")

    def test_name_city_country(self) -> None:
        self.assertEqual(split_full_name("Lic. Sofía Martínez Garza"), ("sofia", "martinez garza"))
        self.assertEqual(split_full_name("Ing. Carlos"), ("carlos", ""))
        self.assertEqual(normalize_city("SPGG"), "san pedro garza garcia")
        self.assertEqual(normalize_city("MTY"), "monterrey")
        self.assertEqual(normalize_country("", "+17135550144", "houston"), "US")
        self.assertEqual(normalize_country("", "+528155500101", "san pedro garza garcia"), "MX")

    def test_consent_gate_fail_closed(self) -> None:
        self.assertEqual(evaluate_consent({"marketing_consent": "granted"}), (True, "consented"))
        self.assertEqual(evaluate_consent({"marketing_consent": "sí"}), (True, "consented"))
        self.assertEqual(evaluate_consent({"marketing_consent": None}), (False, "consent_missing"))
        self.assertEqual(evaluate_consent({"marketing_consent": "false"}), (False, "consent_not_granted"))
        self.assertEqual(evaluate_consent({"marketing_consent": "revoked"}), (False, "consent_revoked"))
        self.assertEqual(
            evaluate_consent({"marketing_consent": "granted", "do_not_contact": "true"}),
            (False, "do_not_contact"),
        )
        self.assertEqual(
            evaluate_consent({"marketing_consent": "maybe"}),
            (False, "consent_unrecognized"),
        )


class TestAudiencePackaging(unittest.TestCase):
    def test_package_contacts_consent_dedupe_and_sha256(self) -> None:
        result = package_contacts(_synthetic_contacts(), source_kind="synthetic", version="test-v1")

        # 4 unique valid consented contacts: syn-001, syn-002, syn-003, syn-006
        self.assertEqual(len(result.plain_rows), 4)
        self.assertEqual(len(result.hashed_rows), 4)

        counts = result.report["counts"]
        self.assertEqual(counts["total_contacts_read"], 13)
        self.assertEqual(counts["included_exported"], 4)
        self.assertEqual(counts["excluded_total"], 9)
        self.assertEqual(counts["excluded_consent_gate"], 5)
        self.assertEqual(counts["duplicates_removed"], 2)
        self.assertEqual(counts["invalid_emails_dropped"], 2)
        self.assertEqual(counts["invalid_phones_dropped"], 1)

        excl = result.report["exclusions_by_reason"]
        self.assertEqual(excl["synthetic_contact"], 1)
        self.assertEqual(excl["consent_missing"], 1)
        self.assertEqual(excl["consent_not_granted"], 1)
        self.assertEqual(excl["consent_revoked"], 1)
        self.assertEqual(excl["do_not_contact"], 1)
        self.assertEqual(excl["consent_unrecognized"], 1)
        self.assertEqual(excl["no_valid_identifier"], 1)
        self.assertEqual(excl["duplicate"], 2)

        # Verify include_synthetic=True includes syn-013 via primary_email/primary_phone fallback
        with_syn = package_contacts(
            _synthetic_contacts(),
            source_kind="synthetic",
            version="test-v1-syn",
            include_synthetic=True,
        )
        self.assertEqual(len(with_syn.plain_rows), 5)
        self.assertEqual(with_syn.plain_rows[-1]["email"], "synthetic.only@example.com")
        self.assertEqual(with_syn.plain_rows[-1]["phone"], "+528155500113")

        # Verify normalized row 0 (syn-001)
        r0 = result.plain_rows[0]
        self.assertEqual(r0["email"], "sofia.marti@example.com")
        self.assertEqual(r0["phone"], "+528155500101")
        self.assertEqual(r0["fn"], "sofia")
        self.assertEqual(r0["ln"], "martinez garza")
        self.assertEqual(r0["city"], "san pedro garza garcia")
        self.assertEqual(r0["zip"], "66220")
        self.assertEqual(r0["country"], "MX")

        # Verify SHA-256 row 0 matches Meta exact pre-hash rules
        h0 = result.hashed_rows[0]
        self.assertEqual(h0["email"], hashlib.sha256(b"sofia.marti@example.com").hexdigest())
        self.assertEqual(h0["phone"], hashlib.sha256(b"528155500101").hexdigest())
        self.assertEqual(h0["fn"], hashlib.sha256(b"sofia").hexdigest())
        self.assertEqual(h0["ln"], hashlib.sha256(b"martinezgarza").hexdigest())
        self.assertEqual(h0["city"], hashlib.sha256(b"sanpedrogarzagarcia").hexdigest())
        self.assertEqual(h0["zip"], hashlib.sha256(b"66220").hexdigest())
        self.assertEqual(h0["country"], hashlib.sha256(b"mx").hexdigest())

        # Verify empty email on phone-only contact (syn-006) is NEVER hashed
        r3 = result.plain_rows[3]
        h3 = result.hashed_rows[3]
        self.assertEqual(r3["email"], "")
        self.assertEqual(h3["email"], "")

        # Verify country breakdown (3 MX, 1 US)
        self.assertEqual(result.report["country_breakdown"], {"MX": 3, "US": 1})

    def test_sqlite_readonly_and_csv_roundtrip_and_permissions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            db_path = tmp_path / "crm.sqlite"
            csv_path = tmp_path / "contacts.csv"
            out_dir = tmp_path / "private_ads_out"

            # Create synthetic SQLite DB matching exact CRM DDL in crm-ads-interface.md
            conn = sqlite3.connect(db_path)
            conn.execute(
                """
                CREATE TABLE contacts (
                    id TEXT PRIMARY KEY,
                    first_name TEXT,
                    last_name TEXT,
                    full_name TEXT,
                    emails TEXT NOT NULL DEFAULT '[]',
                    primary_email TEXT,
                    phones TEXT NOT NULL DEFAULT '[]',
                    primary_phone TEXT,
                    city TEXT,
                    zip TEXT,
                    country TEXT,
                    marketing_consent TEXT,
                    do_not_contact INTEGER DEFAULT 0,
                    is_synthetic INTEGER DEFAULT 0
                )
                """
            )
            for row in _synthetic_contacts():
                conn.execute(
                    """
                    INSERT INTO contacts (
                        id, first_name, last_name, full_name, emails, primary_email,
                        phones, primary_phone, city, zip, country,
                        marketing_consent, do_not_contact, is_synthetic
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row.get("id"),
                        row.get("first_name"),
                        row.get("last_name"),
                        row.get("full_name"),
                        row.get("emails") or "[]",
                        row.get("primary_email"),
                        row.get("phones") or "[]",
                        row.get("primary_phone"),
                        row.get("city"),
                        row.get("zip"),
                        row.get("country"),
                        None if row.get("marketing_consent") is None else str(row.get("marketing_consent")),
                        1 if row.get("do_not_contact") else 0,
                        1 if row.get("is_synthetic") else 0,
                    ),
                )
            conn.commit()
            conn.close()

            # Also write CSV fixture
            fieldnames = [
                "id",
                "first_name",
                "last_name",
                "full_name",
                "emails",
                "primary_email",
                "phones",
                "primary_phone",
                "city",
                "zip",
                "country",
                "marketing_consent",
                "do_not_contact",
                "is_synthetic",
            ]
            with csv_path.open("w", encoding="utf-8", newline="") as f:
                w = csv.DictWriter(f, fieldnames=fieldnames)
                w.writeheader()
                for row in _synthetic_contacts():
                    w.writerow({k: ("" if row.get(k) is None else row.get(k)) for k in fieldnames})

            sql_rows = read_contacts_sqlite(db_path)
            csv_rows = read_contacts_csv(csv_path)

            res_sql = package_contacts(sql_rows, source_kind="sqlite", version="sql-v1")
            res_csv = package_contacts(csv_rows, source_kind="csv", version="csv-v1")

            self.assertEqual(res_sql.plain_rows, res_csv.plain_rows)
            self.assertEqual(res_sql.hashed_rows, res_csv.hashed_rows)

            paths = write_packaging_outputs(res_sql, out_dir)
            self.assertEqual(stat.S_IMODE(os.stat(out_dir).st_mode), 0o700)
            for p in paths.values():
                self.assertTrue(p.exists())
                self.assertEqual(stat.S_IMODE(os.stat(p).st_mode), 0o600)

            # Verify Meta CSV header columns exact order
            with paths["plain_csv"].open("r", encoding="utf-8") as f:
                header = next(csv.reader(f))
            self.assertEqual(tuple(header), META_COLUMNS)

            # Verify validation_report.json contains zero test emails/phones
            report_text = paths["report_json"].read_text(encoding="utf-8")
            self.assertNotIn("example.com", report_text)
            self.assertNotIn("55500101", report_text)

    def test_refuses_writing_inside_git_repo(self) -> None:
        repo_root = find_repo_root()
        self.assertIsNotNone(repo_root)
        assert repo_root is not None
        with self.assertRaises(ValueError):
            assert_outside_repo(repo_root / "public" / "data" / "leak")


class TestLedgerAndCompliance(unittest.TestCase):
    def test_seed_ad_copy_passes_brand_and_pii_compliance(self) -> None:
        creatives = default_seed_creatives()
        self.assertGreaterEqual(len(creatives), 8)
        angles = {c["angle"] for c in creatives}
        self.assertEqual(
            angles,
            {
                "costo_de_vida_san_pedro",
                "san_pedro_vs_monterrey",
                "propiedades_seleccionadas",
                "mercado_2027",
            },
        )
        for c in creatives:
            for txt in (c["primary_text"], c["headline"], *c["hooks"]):
                self.assertEqual(check_ad_copy_compliance(txt), [], f"Compliance failed for {c['id']}")

        # Verify guard catches forbidden words & PII
        self.assertIn("forbidden_brand_word:luxury", check_ad_copy_compliance("Casas de luxury en SPGG"))
        self.assertIn("forbidden_brand_word:exclusivo", check_ad_copy_compliance("Acceso exclusivo hoy"))
        self.assertIn("contains_email_address", check_ad_copy_compliance("Escribe a test@example.com"))
        self.assertIn("contains_phone_number", check_ad_copy_compliance("Llama al +52 81 5550 0101"))

    def test_ledger_approval_gates_queue_and_non_pii_summary(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ledger_path = tmp_path / "private_ads" / "ledger.json"
            summary_path = tmp_path / "public_summary.json"

            ledger = init_ledger(ledger_path)
            self.assertEqual(stat.S_IMODE(os.stat(ledger_path.parent).st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(os.stat(ledger_path).st_mode), 0o600)

            # Register a packaged synthetic audience
            res = package_contacts(_synthetic_contacts(), source_kind="synthetic", version="aud-test-1")
            register_audience_from_report(
                ledger_path=ledger_path,
                report=res.report,
                audience_id="aud-test-1",
                title="Lista sintética de prueba",
            )

            # One-at-a-time queue returns exactly 1 item + Spanish Telegram draft
            ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
            nxt = next_approval_item(ledger, stage="caty")
            self.assertIsNotNone(nxt)
            assert nxt is not None
            draft_msg = format_telegram_approval_draft(nxt)
            self.assertIn("Hola Caty", draft_msg)

            # Gate 1: cannot mark 'aprobado' without Caty approval
            with self.assertRaises(ValueError):
                update_item_status(
                    ledger_path=ledger_path,
                    item_id="ad-01-costo-vida-es",
                    new_status="aprobado",
                )

            # Gate 2: cannot mark 'publicado' without BOTH Alejandro review and Caty approval
            with self.assertRaises(ValueError):
                update_item_status(
                    ledger_path=ledger_path,
                    item_id="ad-01-costo-vida-es",
                    new_status="publicado",
                    caty_approved=True,
                )

            # Proper lifecycle: Alejandro reviews -> Caty approves -> Manual publish -> Resultados
            update_item_status(
                ledger_path=ledger_path,
                item_id="ad-01-costo-vida-es",
                new_status="borrador",
                alejandro_reviewed=True,
            )
            update_item_status(
                ledger_path=ledger_path,
                item_id="ad-01-costo-vida-es",
                new_status="aprobado",
                caty_approved=True,
            )
            update_item_status(
                ledger_path=ledger_path,
                item_id="ad-01-costo-vida-es",
                new_status="publicado",
            )
            final = update_item_status(
                ledger_path=ledger_path,
                item_id="ad-01-costo-vida-es",
                new_status="resultados",
                metrics={"spend_mxn": 1500, "leads": 12},
            )
            self.assertEqual(final["status"], "resultados")

            # Export public summary and verify zero PII
            summary = export_public_summary(ledger_path=ledger_path, out_path=summary_path)
            self.assertFalse(summary["guardrails"]["autoSpend"])
            self.assertFalse(summary["guardrails"]["autoPublish"])
            self.assertFalse(summary["guardrails"]["piiIncluded"])
            self.assertEqual(summary["totals"]["customAudienceCounts"]["consentedIncluded"], 4)

            # Verify PII scanner catches accidental leaks
            bad_payload = build_public_summary(json.loads(ledger_path.read_text(encoding="utf-8")))
            bad_payload["leak_test"] = "client@example.com"
            with self.assertRaises(ValueError):
                assert_no_pii_in_public_payload(bad_payload)


if __name__ == "__main__":
    unittest.main()
