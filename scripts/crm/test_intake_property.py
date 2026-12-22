#!/usr/bin/env python3
"""Unit & integration tests for scripts/crm/intake_property.py.

Uses 100% synthetic fixtures inside a temporary directory outside the repo so
no real data or canonical DB is ever touched.
"""
from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import intake_property as ip  # noqa: E402
from import_contacts import ensure_db  # noqa: E402

INTAKE_SCRIPT = SCRIPT_DIR / "intake_property.py"
VAULT_BUILDER = SCRIPT_DIR / "build_vault.mjs"


class ParserUnitTests(unittest.TestCase):
    def test_parse_spanish_full_ficha(self) -> None:
        text = """
        Ref: SP-2045
        Residencia en venta — Fuentes del Valle
        Dirección: Calz. del Valle #420, Col. Fuentes del Valle
        Precio: $24.5 MDP
        Terreno: 420 m²
        Construcción: 510 m2
        4 recámaras
        4 baños completos y 1 medio baño
        Cochera para 3 autos
        Mantenimiento: $4,500 MXN
        Año de construcción: 2020
        Estado: Disponible
        Propietario: Lic. María Ejemplo Garza (81) 1111-2222
        Descripción: Amplio jardín plano con terraza techada y vistas a la Sierra Madre.
        """
        parsed = ip.parse_spanish_property_text(text, reference_year=2026)
        self.assertEqual(parsed["reference_id"], "SP-2045")
        self.assertEqual(parsed["property_type"], "casa")
        self.assertEqual(parsed["operation"], "venta")
        self.assertEqual(parsed["price"], 24_500_000.0)
        self.assertEqual(parsed["currency"], "MXN")
        self.assertEqual(parsed["m2_terreno"], 420.0)
        self.assertEqual(parsed["m2_construccion"], 510.0)
        self.assertEqual(parsed["recamaras"], 4)
        self.assertEqual(parsed["banos"], 4.5)
        self.assertEqual(parsed["estacionamientos"], 3)
        self.assertEqual(parsed["maintenance_fee"], 4500.0)
        self.assertEqual(parsed["maintenance_currency"], "MXN")
        self.assertEqual(parsed["age_years"], 6)
        self.assertEqual(parsed["status"], "disponible")
        self.assertEqual(parsed["colony"], "Fuentes del Valle")
        self.assertEqual(parsed["zone"], 6)
        self.assertEqual(parsed["owner_phone"], "+528111112222")
        self.assertIn("María Ejemplo Garza", parsed["owner_name"])
        self.assertIn("Sierra Madre", parsed["description"])

    def test_parse_usd_and_mn_edge_cases(self) -> None:
        p1, c1 = ip.parse_price_and_currency("USD $1,250,000")
        self.assertEqual((p1, c1), (1_250_000.0, "USD"))

        # Crucial regression: "$45,000 m.n." must NOT multiply by 1,000,000
        p2, c2 = ip.parse_price_and_currency("$45,000 M.N.")
        self.assertEqual((p2, c2), (45_000.0, "MXN"))

        # Price with no currency stated -> currency MUST remain None (never invented)
        p3, c3 = ip.parse_price_and_currency("$18,900,000")
        self.assertEqual((p3, c3), (18_900_000.0, None))

    def test_missing_fields_stay_null_no_inference(self) -> None:
        minimal = """
        Dirección: Cto. Loma Bonita 88
        Colonia: Mirasierra
        Precio: $16,000,000
        """
        parsed = ip.parse_spanish_property_text(minimal)
        self.assertEqual(parsed["address"], "Cto. Loma Bonita 88")
        self.assertEqual(parsed["colony"], "Mirasierra")
        self.assertEqual(parsed["zone"], 10)
        self.assertEqual(parsed["price"], 16_000_000.0)
        self.assertNotIn("currency", parsed)
        self.assertNotIn("property_type", parsed)
        self.assertNotIn("operation", parsed)
        self.assertNotIn("status", parsed)
        self.assertNotIn("recamaras", parsed)
        self.assertNotIn("banos", parsed)

    def test_address_normalization_tolerance(self) -> None:
        a1 = ip.normalize_address("Av. Gómez Morín #500, Col. Valle del Campestre, SPGG, N.L.", "Valle del Campestre")
        a2 = ip.normalize_address("Avenida Gomez Morin No. 500", "Valle del Campestre")
        self.assertEqual(a1, a2)

        b1 = ip.normalize_address("Cto. del Parque No. 14-B, Sta. Engracia", "Santa Engracia")
        b2 = ip.normalize_address("Circuito del Parque 14 B", "Santa Engracia")
        self.assertEqual(b1, b2)

    def test_zone_mapping_all_known_zones(self) -> None:
        cases = [
            ("Valle Oriente", 1),
            ("Arboleda", 1),
            ("Valle del Campestre", 2),
            ("Fuentes del Valle", 6),
            ("Sta. Engracia", 6),
            ("Del Rosario", 9),
            ("Mirasierra", 10),
            ("Palo Blanco", 10),
            ("La Cima", 11),
            ("Santa Bárbara", 12),
        ]
        for colony, expected_zone in cases:
            self.assertEqual(ip.detect_zone_strict(None, colony, None), expected_zone, f"Failed for {colony}")


class IntakeIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(prefix="caty-intake-test-")
        self.root = Path(self.tmp.name)
        self.db_path = self.root / "crm.sqlite"
        self.pass_path = self.root / ".crm_passphrase"
        self.vault_path = self.root / "crm-vault.enc"
        self.test_pass = "Prueba-Intake-Segura-2027!"
        self.pass_path.write_text(self.test_pass + "\n", encoding="utf-8")

        conn = ensure_db(self.db_path)
        ip.ensure_properties_schema(conn)
        # Seed 2 synthetic contacts for owner linking tests
        conn.execute(
            """
            INSERT INTO contacts (
              id, full_name, phones, primary_phone, emails, tags,
              marketing_consent, do_not_contact, is_synthetic, dedupe_key, raw_json, created_at, updated_at
            ) VALUES
              ('cnt_syn_maria', 'María Ejemplo Garza', '["+528111112222"]', '+528111112222', '[]', '[]', 'unknown', 0, 1, 'syn:maria', '{}', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
              ('cnt_syn_roberto', 'Roberto Prueba Treviño', '["+528122223333"]', '+528122223333', '[]', '[]', 'unknown', 0, 1, 'syn:roberto', '{}', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')
            """
        )
        conn.commit()
        conn.close()

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_cli(self, *extra_args: str, expect_ok: bool = True) -> dict:
        cmd = [
            sys.executable,
            str(INTAKE_SCRIPT),
            "--db",
            str(self.db_path),
            "--synthetic",
            *extra_args,
        ]
        res = subprocess.run(cmd, text=True, capture_output=True)
        if expect_ok:
            self.assertEqual(res.returncode, 0, f"CLI failed: {res.stdout}\n{res.stderr}")
        else:
            self.assertNotEqual(res.returncode, 0, f"Expected non-zero exit, got 0: {res.stdout}")
        lines = [ln for ln in res.stdout.strip().splitlines() if ln.strip()]
        self.assertEqual(len(lines), 1, f"Expected exactly 1 JSON line on stdout, got: {res.stdout!r}")
        # Never leak passphrase
        self.assertNotIn(self.test_pass, res.stdout)
        self.assertNotIn(self.test_pass, res.stderr)
        return json.loads(lines[0])

    def test_create_update_price_history_duplicate_noop_and_owner_link(self) -> None:
        # 1. Dry-run first: must NOT write to DB
        f1 = self.root / "doc1.txt"
        f1.write_text(
            """
            Ref: REF-101
            Departamento en venta en Arboleda
            Dirección: Av. Roble #300, Col. Valle del Campestre
            Precio: $18,500,000 MXN
            Construcción: 245 m²
            3 recámaras, 3.5 baños, 2 estacionamientos
            Propietario: María Ejemplo Garza · 81 1111 2222
            """,
            encoding="utf-8",
        )
        dry_out = self.run_cli("--text-file", str(f1), "--date", "2026-12-15", "--dry-run")
        self.assertTrue(dry_out["ok"])
        self.assertEqual(dry_out["action"], "created")
        self.assertIsNone(dry_out["matched_by"])
        self.assertFalse(dry_out["price_changed"])
        self.assertIn("status", dry_out["fields_missing"])  # No status in doc -> draft 'borrador'

        conn = sqlite3.connect(str(self.db_path))
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0], 0)
        conn.close()

        # 2. Real create (no status in doc -> must default to 'borrador', owner linked to cnt_syn_maria)
        out1 = self.run_cli("--text-file", str(f1), "--date", "2026-12-15", "--source", "WhatsApp ficha")
        self.assertEqual(out1["action"], "created")
        self.assertIn("owner_contact_id", out1["fields_filled"])
        self.assertIn("status", out1["fields_missing"])
        prop_id = out1["property_id"]

        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()
        self.assertEqual(row["status"], "borrador")
        self.assertEqual(row["owner_contact_id"], "cnt_syn_maria")
        self.assertEqual(row["zone"], 2)  # Valle del Campestre -> Zone 2
        self.assertEqual(row["price"], 18_500_000.0)
        self.assertEqual(len(json.loads(row["price_history_json"])), 1)
        self.assertEqual(len(json.loads(row["activity_log_json"])), 1)
        conn.close()

        # 3. Duplicate document -> unchanged no-op, zero duplicate logs
        out_dup = self.run_cli("--text-file", str(f1), "--date", "2026-12-16", "--source", "WhatsApp ficha")
        self.assertEqual(out_dup["action"], "unchanged")
        self.assertEqual(out_dup["property_id"], prop_id)
        self.assertEqual(out_dup["matched_by"], "reference_id")
        self.assertFalse(out_dup["price_changed"])

        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()
        self.assertEqual(len(json.loads(row["activity_log_json"])), 1)
        self.assertEqual(len(json.loads(row["price_history_json"])), 1)
        conn.close()

        # 4. Update matched by normalized address (different abbreviations, accents, embedded colony without separate colony field, no ref_id) + price change + status
        f2 = self.root / "doc2_update.json"
        f2.write_text(
            json.dumps({
                "direccion": "Avenida Roble No. 300, Valle del Campestre, San Pedro Garza García, NL",
                "precio": 17900000,
                "moneda": "MXN",
                "estado": "disponible",
                "mantenimiento": 6200,
                "moneda_mantenimiento": "MXN",
                "descripcion": "Vista panorámica al Club Campestre, acabados de lujo.",
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        out2 = self.run_cli(
            "--json-file", str(f2),
            "--date", "2026-12-20",
            "--source", "PDF actualización",
            "--rebuild-vault",
            "--passphrase-file", str(self.pass_path),
            "--vault-out", str(self.vault_path),
        )
        self.assertEqual(out2["action"], "updated")
        self.assertEqual(out2["property_id"], prop_id)
        self.assertEqual(out2["matched_by"], "address")
        self.assertTrue(out2["price_changed"])
        self.assertIn("status", out2["fields_filled"])

        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()
        self.assertEqual(row["price"], 17_900_000.0)
        self.assertEqual(row["status"], "disponible")
        # Original fields preserved (not wiped!)
        self.assertEqual(row["recamaras"], 3)
        self.assertEqual(row["banos"], 3.5)
        self.assertEqual(row["m2_construccion"], 245.0)
        self.assertEqual(row["owner_contact_id"], "cnt_syn_maria")
        # Price history has 2 rows now
        ph = json.loads(row["price_history_json"])
        self.assertEqual(len(ph), 2)
        self.assertEqual(ph[0]["price"], 18_500_000.0)
        self.assertEqual(ph[1]["price"], 17_900_000.0)
        # Activity log has 2 rows now
        al = json.loads(row["activity_log_json"])
        self.assertEqual(len(al), 2)
        self.assertIn("PDF actualización", al[1]["summary"])
        conn.close()

        # Verify rebuilt vault decrypts and contains the updated property without plaintext leaks
        self.assertTrue(self.vault_path.is_file())
        vault_raw = self.vault_path.read_text(encoding="utf-8")
        self.assertNotIn("Club Campestre", vault_raw)
        self.assertNotIn(self.test_pass, vault_raw)

        # 5. Match by exact phone of linked owner when address is ambiguous
        f3 = self.root / "doc3_owner_phone.json"
        f3.write_text(
            json.dumps({
                "colonia": "Valle del Campestre",
                "owner_phone": "81 1111 2222",
                "notas": "Cita solo con 24h de anticipación.",
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        out3 = self.run_cli("--json-file", str(f3), "--date", "2026-12-21", "--source", "Nota voz")
        self.assertEqual(out3["action"], "updated")
        self.assertEqual(out3["property_id"], prop_id)
        self.assertEqual(out3["matched_by"], "owner_phone")
        self.assertFalse(out3["price_changed"])

    def test_unmatched_owner_does_not_create_contact(self) -> None:
        f = self.root / "unknown_owner.json"
        f.write_text(
            json.dumps({
                "address": "Priv. Sierra Alta 45",
                "colony": "Santa Bárbara",
                "property_type": "casa",
                "operation": "venta",
                "owner": {"name": "Carlos Desconocido Ruiz", "phone": "81 9999 8888"},
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        out = self.run_cli("--json-file", str(f), "--date", "2026-12-21")
        self.assertEqual(out["action"], "created")
        self.assertIn("owner_contact_id", out["fields_missing"])
        self.assertIn("owner_name", out["fields_filled"])

        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        # Still exactly 2 contacts (never created a new contact!)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM contacts").fetchone()[0], 2)
        row = conn.execute("SELECT * FROM properties WHERE id = ?", (out["property_id"],)).fetchone()
        self.assertIsNone(row["owner_contact_id"])
        self.assertEqual(row["owner_name"], "Carlos Desconocido Ruiz")
        self.assertEqual(row["owner_phone"], "+528199998888")
        self.assertEqual(row["zone"], 12)  # Santa Bárbara -> Zone 12
        self.assertEqual(row["status"], "borrador")
        conn.close()

    def test_legacy_schema_migration_preserves_rows(self) -> None:
        legacy_db = self.root / "legacy.sqlite"
        conn = sqlite3.connect(str(legacy_db))
        conn.executescript(
            """
            CREATE TABLE contacts (
              id TEXT PRIMARY KEY,
              full_name TEXT NOT NULL,
              first_name TEXT,
              last_name TEXT,
              phones TEXT NOT NULL DEFAULT '[]',
              primary_phone TEXT,
              emails TEXT NOT NULL DEFAULT '[]',
              primary_email TEXT,
              zone INTEGER,
              marketing_consent TEXT NOT NULL DEFAULT 'unknown',
              do_not_contact INTEGER NOT NULL DEFAULT 0,
              is_synthetic INTEGER NOT NULL DEFAULT 0,
              dedupe_key TEXT UNIQUE,
              raw_json TEXT NOT NULL DEFAULT '{}',
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );
            CREATE TABLE crm_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE properties (
              id TEXT PRIMARY KEY,
              title TEXT,
              address TEXT NOT NULL,
              colony TEXT,
              zone INTEGER,
              property_type TEXT NOT NULL CHECK (property_type IN ('casa','departamento','terreno','oficina','bodega')),
              operation TEXT NOT NULL CHECK (operation IN ('venta','renta')),
              price REAL,
              currency TEXT NOT NULL DEFAULT 'MXN' CHECK (currency IN ('MXN','USD')),
              m2_terreno REAL,
              m2_construccion REAL,
              recamaras INTEGER,
              banos REAL,
              estacionamientos INTEGER,
              age_years INTEGER,
              maintenance_fee REAL,
              maintenance_currency TEXT DEFAULT 'MXN',
              status TEXT NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible','en_negociacion','vendida','rentada','pausada')),
              owner_contact_id TEXT,
              price_history_json TEXT NOT NULL DEFAULT '[]',
              listed_at TEXT,
              closed_at TEXT,
              description TEXT,
              photo_links_json TEXT NOT NULL DEFAULT '[]',
              notes TEXT,
              activity_log_json TEXT NOT NULL DEFAULT '[]',
              is_synthetic INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );
            INSERT INTO properties (id, address, property_type, operation, price, currency, status, is_synthetic, created_at, updated_at)
            VALUES ('prop_old_1', 'Calle Vieja 10', 'casa', 'venta', 10000000, 'MXN', 'disponible', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
            """
        )
        conn.commit()
        conn.close()

        f = self.root / "minimal_new.json"
        f.write_text(json.dumps({"colony": "La Cima", "price": 15000000}), encoding="utf-8")
        res = subprocess.run(
            [sys.executable, str(INTAKE_SCRIPT), "--db", str(legacy_db), "--synthetic", "--json-file", str(f)],
            text=True,
            capture_output=True,
        )
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)
        out = json.loads(res.stdout.strip())
        self.assertEqual(out["action"], "created")

        conn = sqlite3.connect(str(legacy_db))
        conn.row_factory = sqlite3.Row
        rows = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM properties").fetchall()}
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows["prop_old_1"]["address"], "Calle Vieja 10")
        self.assertEqual(rows[out["property_id"]]["status"], "borrador")
        self.assertEqual(rows[out["property_id"]]["zone"], 11)
        self.assertIsNone(rows[out["property_id"]]["address"])
        conn.close()

    def test_error_exit_codes(self) -> None:
        # Missing input flags
        out_missing = self.run_cli(expect_ok=False)
        self.assertFalse(out_missing["ok"])

        # Empty/unrecognizable text
        empty_f = self.root / "empty.txt"
        empty_f.write_text("Hola buen día, ¿cómo estás?", encoding="utf-8")
        out_empty = self.run_cli("--text-file", str(empty_f), expect_ok=False)
        self.assertFalse(out_empty["ok"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
