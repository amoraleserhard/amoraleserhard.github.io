#!/usr/bin/env python3
"""End-to-end tests for Caty CRM importer (CSV, XLSX, VCF) and vault encryption.

Runs strictly inside a temporary directory outside the git repo so ZERO test
data ever lands in the repository or in Caty's canonical crm.sqlite.
"""
from __future__ import annotations

import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
IMPORTER = REPO_ROOT / "scripts/crm/import_contacts.py"
VAULT_BUILDER = REPO_ROOT / "scripts/crm/build_vault.mjs"


def create_minimal_xlsx(path: Path, headers: list[str], rows: list[list[str]]) -> None:
    """Create a valid OOXML .xlsx workbook with sharedStrings using stdlib zipfile."""
    all_strings: list[str] = []
    str_idx: dict[str, int] = {}

    def get_si(val: str) -> int:
        if val not in str_idx:
            str_idx[val] = len(all_strings)
            all_strings.append(val)
        return str_idx[val]

    def col_letter(i: int) -> str:
        res = ""
        n = i + 1
        while n > 0:
            n, r = divmod(n - 1, 26)
            res = chr(65 + r) + res
        return res

    sheet_rows = []
    for r_idx, row in enumerate([headers] + rows, start=1):
        cells = []
        for c_idx, val in enumerate(row):
            si = get_si(val)
            ref = f"{col_letter(c_idx)}{r_idx}"
            cells.append(f'<c r="{ref}" t="s"><v>{si}</v></c>')
        sheet_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(sheet_rows)}</sheetData>'
        '</worksheet>'
    )
    ss_items = "".join(
        f"<si><t>{s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')}</t></si>"
        for s in all_strings
    )
    ss_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(all_strings)}" uniqueCount="{len(all_strings)}">'
        f"{ss_items}</sst>"
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Contactos" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
        '</Relationships>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
        '</Types>'
    )

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/sharedStrings.xml", ss_xml)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)


def run_cmd(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    res = subprocess.run(cmd, text=True, capture_output=True)
    if res.returncode != 0:
        raise AssertionError(f"Command failed ({res.returncode}): {' '.join(cmd)}\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}")
    return res


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="caty-crm-test-") as tmp:
        root = Path(tmp)
        export_dir = root / "contacts-export"
        export_dir.mkdir(parents=True)
        db_path = root / "crm.sqlite"
        pass_path = root / ".crm_passphrase"
        vault_path = root / "crm-vault.enc"
        test_pass = "Prueba-Segura-2027-SPGG!"
        pass_path.write_text(test_pass + "\n", encoding="utf-8")

        # 1. Synthetic CSV (UTF-8 BOM, MX phones, conflicting consent/DNC columns, shared family phone, extra custom column)
        (export_dir / "01_clients.csv").write_text(
            "\ufeffNombre completo,Celular,Teléfono 2,Correo,Cumpleaños,Dirección,Colonia,Tipo,Etiquetas,Notas,Consentimiento,Columna Compartida,Columna Extra Original\n"
            "María Ejemplo Garza,044 81 1111 2222,+52 1 81 3333 4444,Maria.Ejemplo@Example.COM,15/03/1982,Calzada del Valle 100,Fuentes del Valle,Propietario,\"VIP, Referido\",Busca departamento 3 rec,sí,ValorCSV,ValorOriginal-A1\n"
            "Roberto Prueba Treviño,(81) 2222-3333,,roberto@example.com,1979-08-21,Av. Gómez Morín 500,Valle del Campestre,Comprador,Inversionista,Interesado en Zona 2,,SoloRoberto,ValorOriginal-B2\n"
            "Laura Prueba Treviño,(81) 2222-3333,,laura@example.com,1981-04-10,Av. Gómez Morín 500,Valle del Campestre,Comprador,Familia,Esposa comparte teléfono fijo,,SoloLaura,ValorOriginal-C3\n",
            encoding="utf-8",
        )

        # 1b. Conflicting consent & DNC columns CSV (B1 regression test — must be deterministic & strictly conservative!)
        (export_dir / "01b_conflict.csv").write_text(
            "Full Name,Mobile,Consent,Marketing Consent,Do Not Contact,Unsubscribed\n"
            "Carlos Conflicto Demo,8199990001,yes,no,no,yes\n",
            encoding="utf-8",
        )

        # 2. Synthetic XLSX (with same-person phone update + colliding column name + new contact with denied consent)
        create_minimal_xlsx(
            export_dir / "02_sheet.xlsx",
            ["First Name", "Last Name", "Mobile", "Email", "Colonia", "Zona", "Tags", "Marketing Consent", "Columna Compartida", "Custom Sheet Col"],
            [
                ["Sofía", "Demo Cantú", "8144445555", "sofia.demo@example.com", "Mirasierra", "", "Comprador, Familia", "denied", "SofiaSheet", "XLSX-Preserved-99"],
                ["María", "Ejemplo Garza", "+528111112222", "maria.alt@example.com", "Fuentes del Valle", "6", "Seguimiento", "granted", "ValorXLSX", "MergedFromXLSX"],
            ],
        )

        # 3. Synthetic VCF (including QUOTED-PRINTABLE accents, iCloud grouped TEL, US phone, and huge PHOTO blob)
        fake_photo_b64 = "A" * 50000
        (export_dir / "03_cards.vcf").write_text(
            "BEGIN:VCARD\r\n"
            "VERSION:3.0\r\n"
            "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:L=C3=B3pez;Andr=C3=A9s;;;\r\n"
            "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Andr=C3=A9s L=C3=B3pez\r\n"
            "item1.TEL;TYPE=CELL:+1 (713) 555-0199\r\n"
            "EMAIL;TYPE=INTERNET:andres.demo@example.com\r\n"
            "ADR;TYPE=HOME:;;Calle Loma 20;San Pedro Garza García;NL;66220;MX\r\n"
            "X-COLONY:Valle Oriente\r\n"
            "CATEGORIES:Relocation,Houston\r\n"
            "BDAY:19851104\r\n"
            "NOTE:Cliente de prueba en Houston\r\n"
            "X-MARKETING-CONSENT:revoked\r\n"
            "X-MARKETING-CONSENT:granted\r\n"
            f"PHOTO;ENCODING=b;TYPE=JPEG:{fake_photo_b64}\r\n"
            "END:VCARD\r\n",
            encoding="utf-8",
        )

        # Run importer
        r1 = run_cmd([
            sys.executable, str(IMPORTER),
            "--db", str(db_path),
            "--input", str(export_dir),
            "--synthetic",
        ])
        out1 = json.loads(r1.stdout)
        assert out1["ok"] is True
        assert out1["files_processed"] == 4
        assert out1["contacts_total"] == 6, f"Expected 6 deduped contacts (shared family phone NOT collapsed), got {out1}"

        # Assert zero PII printed in importer output
        for pii in ("María", "Roberto", "Laura", "Carlos", "Sofía", "Andrés", "8111112222", "example.com"):
            assert pii not in r1.stdout, f"PII leaked in stdout: {pii}"

        # Re-run importer to verify idempotency
        r2 = run_cmd([
            sys.executable, str(IMPORTER),
            "--db", str(db_path),
            "--input", str(export_dir),
            "--synthetic",
        ])
        out2 = json.loads(r2.stdout)
        assert out2["contacts_total"] == 6, f"Idempotency failed: {out2}"

        # B1 re-import regression: importing 'granted' for Sofia (currently 'denied') MUST NOT upgrade denied -> granted!
        upgrade_csv = root / "upgrade_attempt.csv"
        upgrade_csv.write_text(
            "Full Name,Mobile,Marketing Consent\nSofía Demo Cantú,8144445555,granted\n",
            encoding="utf-8",
        )
        run_cmd([sys.executable, str(IMPORTER), "--db", str(db_path), "--input", str(upgrade_csv), "--synthetic"])

        # M2 regression: real import with same name+phone as synthetic row MUST NOT mutate or merge with synthetic row!
        real_csv = root / "real_same_phone.csv"
        real_csv.write_text(
            "Full Name,Mobile,Notes\nMaría Ejemplo Garza,+528111112222,RealRowNote\n",
            encoding="utf-8",
        )
        run_cmd([sys.executable, str(IMPORTER), "--db", str(db_path), "--input", str(real_csv)])

        # Verify SQLite contents directly
        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        syn_rows = {r["full_name"]: dict(r) for r in conn.execute("SELECT * FROM contacts WHERE is_synthetic = 1").fetchall()}
        real_rows = {r["full_name"]: dict(r) for r in conn.execute("SELECT * FROM contacts WHERE is_synthetic = 0").fetchall()}
        assert len(syn_rows) == 6
        assert len(real_rows) == 1 and real_rows["María Ejemplo Garza"]["notes"] == "RealRowNote"
        # Clean up real row so production-mode vault check below tests 0 real rows
        conn.execute("DELETE FROM contacts WHERE is_synthetic = 0")
        conn.commit()

        maria = syn_rows["María Ejemplo Garza"]
        assert json.loads(maria["phones"]) == ["+528111112222", "+528133334444"]
        assert json.loads(maria["emails"]) == ["maria.ejemplo@example.com", "maria.alt@example.com"]
        assert maria["zone"] == 6, f"Expected Zone 6 for Fuentes del Valle, got {maria['zone']}"
        assert maria["birthday"] == "1982-03-15"
        assert maria["marketing_consent"] == "granted"
        assert maria["do_not_contact"] == 0
        # M1 lossless per-source raw_json check (colliding 'Columna Compartida' preserved from BOTH CSV and XLSX!)
        maria_raw = json.loads(maria["raw_json"])
        assert "_sources" in maria_raw and len(maria_raw["_sources"]) == 2
        shared_vals = [s["row"].get("Columna Compartida") for s in maria_raw["_sources"]]
        assert "ValorCSV" in shared_vals and "ValorXLSX" in shared_vals, f"Colliding raw column lost: {shared_vals}"

        # M1 shared-phone check: Roberto and Laura MUST stay distinct contacts!
        roberto = syn_rows["Roberto Prueba Treviño"]
        laura = syn_rows["Laura Prueba Treviño"]
        assert roberto["id"] != laura["id"]
        assert roberto["primary_phone"] == "+528122223333"
        assert laura["primary_phone"] == "+528122223333"
        assert roberto["zone"] == 2
        assert roberto["marketing_consent"] == "unknown"

        # B1 conflicting columns check: Consent=yes, Marketing Consent=no, DNC=no, Unsubscribed=yes -> denied + dnc=1
        carlos = syn_rows["Carlos Conflicto Demo"]
        assert carlos["marketing_consent"] == "denied", f"B1 failed: {carlos['marketing_consent']}"
        assert carlos["do_not_contact"] == 1, f"B1 DNC failed: {carlos['do_not_contact']}"

        # B1 re-import check: Sofia stayed 'denied' despite later 'granted' row!
        sofia = syn_rows["Sofía Demo Cantú"]
        assert sofia["primary_phone"] == "+528144445555"
        assert sofia["zone"] == 10
        assert sofia["marketing_consent"] == "denied", f"B1 re-import upgraded denied: {sofia['marketing_consent']}"

        # M4 binary PHOTO omitted check
        andres = syn_rows["Andrés López"]
        assert andres["primary_phone"] == "+17135550199"
        assert andres["zone"] == 1
        assert andres["birthday"] == "1985-11-04"
        assert andres["marketing_consent"] == "revoked"
        assert andres["do_not_contact"] == 1
        assert len(andres["raw_json"]) < 1500, f"M4 failed: PHOTO blob bloated raw_json ({len(andres['raw_json'])} bytes)"
        assert "PHOTO" not in andres["raw_json"] and "AAAA" not in andres["raw_json"]

        # Insert one synthetic property linked to Maria (with is_synthetic = 1!)
        conn.execute(
            """
            INSERT INTO properties (
              id, title, address, colony, zone, property_type, operation,
              price, currency, m2_terreno, m2_construccion, recamaras, banos, estacionamientos,
              age_years, maintenance_fee, maintenance_currency, status, owner_contact_id,
              price_history_json, listed_at, description, photo_links_json, notes, activity_log_json,
              is_synthetic, created_at, updated_at
            ) VALUES (
              'prop_test_01', 'Residencia Ejemplo Fuentes del Valle', 'Calle Ejemplo 123', 'Fuentes del Valle', 6,
              'casa', 'venta', 24500000, 'MXN', 420, 510, 4, 4.5, 3,
              6, 4500, 'MXN', 'disponible', ?,
              ?, '2026-11-01', 'Casa de prueba sintética.', ?, 'Nota de prueba.', ?,
              1, '2026-11-01T12:00:00Z', '2026-12-20T12:00:00Z'
            )
            """,
            (
                maria["id"],
                json.dumps([{"date": "2026-11-01", "price": 25000000, "currency": "MXN", "note": "Precio inicial"}]),
                json.dumps([{"url": "https://example.com/foto1.jpg", "caption": "Fachada"}]),
                json.dumps([{"date": "2026-12-10", "type": "visita", "summary": "Recorrido de prueba"}]),
            ),
        )
        conn.commit()
        conn.close()

        # M3 weak passphrase rejection check (5-char passphrase must fail)
        weak_pass_path = root / ".weak_pass"
        weak_pass_path.write_text("short\n", encoding="utf-8")
        weak_res = subprocess.run(
            ["node", str(VAULT_BUILDER), "--db", str(db_path), "--passphrase-file", str(weak_pass_path), "--out", str(vault_path)],
            text=True, capture_output=True,
        )
        assert weak_res.returncode != 0, "M3 failed: 5-char weak passphrase should be rejected"

        # M2: Build vault WITHOUT --include-synthetic -> must produce 0 contacts AND 0 properties!
        r_no_syn = run_cmd([
            "node", str(VAULT_BUILDER),
            "--db", str(db_path),
            "--passphrase-file", str(pass_path),
            "--out", str(vault_path),
            "--verify-decrypt",
        ])
        out_no_syn = json.loads(r_no_syn.stdout)
        assert out_no_syn["contactsCount"] == 0, f"Synthetic contacts leaked into default vault build: {out_no_syn}"
        assert out_no_syn["propertiesCount"] == 0, f"M2 failed: synthetic properties leaked into default vault build: {out_no_syn}"

        # Build vault WITH --include-synthetic
        r_syn = run_cmd([
            "node", str(VAULT_BUILDER),
            "--db", str(db_path),
            "--passphrase-file", str(pass_path),
            "--out", str(vault_path),
            "--include-synthetic",
            "--verify-decrypt",
        ])
        out_syn = json.loads(r_syn.stdout)
        assert out_syn["ok"] is True
        assert out_syn["contactsCount"] == 6
        assert out_syn["propertiesCount"] == 1
        assert test_pass not in r_syn.stdout
        assert out_syn["bytes"] < 10000, f"M4 failed: vault unexpectedly large ({out_syn['bytes']} bytes)"

        # Assert ZERO plaintext PII, passphrase, or counts appear in vault file
        vault_text = vault_path.read_text(encoding="utf-8")
        for forbidden in (
            "María", "Roberto", "Sofía", "Andrés", "8111112222", "example.com",
            "Fuentes del Valle", "ValorOriginal", "Residencia Ejemplo", test_pass,
            "contactsCount", "propertiesCount", "generatedAt",
        ):
            assert forbidden not in vault_text, f"Plaintext leak in vault file: {forbidden}"

        # Verify wrong passphrase fails decryption cleanly
        wrong_check = subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                f"""
                import fs from 'node:fs';
                import {{ decryptVaultEnvelope }} from '{VAULT_BUILDER.as_posix()}';
                const env = JSON.parse(fs.readFileSync('{vault_path.as_posix()}', 'utf8'));
                try {{
                  decryptVaultEnvelope(env, 'Wrong-Passphrase-999');
                  process.exit(1);
                }} catch {{
                  console.log('WRONG_PASS_REJECTED');
                }}
                """,
            ],
            text=True,
            capture_output=True,
        )
        assert wrong_check.returncode == 0 and "WRONG_PASS_REJECTED" in wrong_check.stdout

        print("ALL CRM PIPELINE TESTS PASSED (CSV, XLSX, VCF, dedupe, E.164, zones, consent, lossless raw, AES-256-GCM vault)")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
