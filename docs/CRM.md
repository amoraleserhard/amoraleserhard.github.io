# Caty Erhard · CRM privado de contactos y propiedades

Documentación operativa y técnica del CRM cifrado del panel personal (`#/crm`).

## 1. Arquitectura y privacidad (regla crítica)

Este repositorio y sitio en GitHub Pages (`https://amoraleserhard.github.io/`) son **públicos**. Por eso:

- **Nunca** se guarda información real de clientes ni propiedades en texto claro dentro del repositorio (ni en JSON, ni en CSV, ni en logs, ni en pruebas ni en capturas).
- La base canónica vive **fuera del repositorio** en:
  - Directorio privado (`chmod 700`): `/Users/atina/.hermes/profiles/caty/crm/`
  - Carpeta de exportación (`chmod 700`): `/Users/atina/.hermes/profiles/caty/crm/contacts-export/`
  - Base SQLite (`chmod 600`): `/Users/atina/.hermes/profiles/caty/crm/crm.sqlite`
- La clave de cifrado vive **fuera del repositorio** en:
  - `/Users/atina/.hermes/profiles/caty/workspace/.crm_passphrase` (`chmod 600`)
  - Nunca se imprime en logs ni se incluye en commits.
  - **Requisito mínimo de seguridad:** `build_vault.mjs` exige al menos **16 caracteres** con diversidad de caracteres (o 5+ palabras aleatorias, ~70+ bits de entropía). **Importante:** como el repositorio es público, cada versión histórica de `public/data/crm-vault.enc` permanece en el historial de Git de forma indefinida; cambiar la clave después no vuelve a cifrar commits anteriores, por lo que la clave debe ser fuerte desde el primer día.
- Al sitio público solo entra **un archivo cifrado**: `public/data/crm-vault.enc`.
  - Cifrado: **AES-256-GCM** con clave derivada mediante **PBKDF2-HMAC-SHA256** (600,000 iteraciones, `salt` aleatorio de 16 bytes, `iv` aleatorio de 12 bytes, `AAD` ligado a la cabecera) y compresión `gzip` previa al cifrado.
  - Sin la clave, el archivo no expone ningún campo en texto claro (nombres, teléfonos, correos, notas ni propiedades). *(Nota: el tamaño del archivo cifrado y la fecha de los commits en Git sí reflejan de forma aproximada el volumen y cuándo se actualizó.)*
  - El descifrado ocurre únicamente dentro del navegador de Caty mediante WebCrypto (`crypto.subtle`) y la clave se recuerda solo en `localStorage` si ella deja marcada la casilla (con botón de un clic para bloquear y olvidar la clave). *(Nota de arquitectura: al estar hospedado en el dominio de usuario `amoraleserhard.github.io`, todas las páginas bajo ese mismo origen comparten `localStorage`; mantén todos los subproyectos bajo ese origen libres de scripts de terceros no confiables.)*

---

## 2. Cómo importar los ~10,000 contactos en un solo comando

1. Coloca uno o varios archivos `.csv`, `.xlsx` o `.vcf` / `.vcard` en:
   ```text
   /Users/atina/.hermes/profiles/caty/crm/contacts-export/
   ```
2. Ejecuta desde la raíz del repositorio:
   ```bash
   pnpm crm:sync
   ```
   *(Equivalente a `python3 scripts/crm/import_contacts.py && node scripts/crm/build_vault.mjs --verify-decrypt`.)*
3. Verifica con Playwright o `pnpm build`, haz commit del nuevo `public/data/crm-vault.enc` y publica a `main`.

### Qué hace el importador (`scripts/crm/import_contacts.py`)
- Soporta **CSV** (UTF-8 con/sin BOM, `cp1252`/`latin-1`, delimitadores `,`, `;`, `\t`), **XLSX** (lector OOXML nativo en Python stdlib o `openpyxl` si está instalado) y **VCF/vCard** (2.1/3.0/4.0, líneas dobladas, `QUOTED-PRINTABLE`, propiedades agrupadas `item1.TEL` de iCloud).
- Normaliza teléfonos a **E.164** con México (`+52`) por defecto (incluyendo prefijos heredados `+521`, `044`, `045`, `01` y números de 10 dígitos -> `+52XXXXXXXXXX`).
- Normaliza correos en minúsculas, fechas/cumpleaños, etiquetas y detecta automáticamente la **zona (1–15)** de San Pedro cuando la colonia o dirección es reconocible.
- **Preserva todas las columnas originales sin pérdida** en la columna `raw_json` de SQLite.
- Deduplica de forma idempotente (por teléfono principal, correo principal o huella estable) para que volver a importar no duplique contactos.
- **Consentimiento estricto para anuncios:** si el archivo no trae columna explícita de consentimiento, guarda `marketing_consent = 'unknown'` (nunca `'granted'`). Consulta el contrato compartido con el motor de anuncios en `/Users/atina/.hermes/profiles/caty/workspace/crm-ads-interface.md`.

### Probar el flujo completo sin tocar datos reales
```bash
pnpm crm:test
```
Ejecuta una batería sintética aislada en un directorio temporal fuera del repositorio cubriendo CSV, XLSX, VCF, deduplicación, normalización E.164, zonas, consentimiento, cifrado AES-256-GCM y rechazo de clave incorrecta.

---

## 3. Propiedades: ejemplo de registro (SOLO EJEMPLO — NO ES UNA PROPIEDAD REAL)

> **AVISO IMPORTANTE — SOLO EJEMPLO:** La tabla `properties` en `crm.sqlite` se inicializa **completamente vacía (0 registros)**. Nunca se inventan propiedades, precios ni fichas. El siguiente JSON es únicamente una plantilla ilustrativa de la estructura de campos.

```json
{
  "_ejemplo_solo_documentacion": true,
  "id": "prop_ejemplo_001",
  "title": "EJEMPLO · Casa muestra en Fuentes del Valle",
  "address": "Calle Ejemplo 100 (NO REAL)",
  "colony": "Fuentes del Valle",
  "zone": 6,
  "property_type": "casa",
  "operation": "venta",
  "price": 24500000,
  "currency": "MXN",
  "m2_terreno": 420,
  "m2_construccion": 510,
  "recamaras": 4,
  "banos": 4.5,
  "estacionamientos": 3,
  "age_years": 6,
  "maintenance_fee": 4500,
  "maintenance_currency": "MXN",
  "status": "disponible",
  "owner_contact_id": "cnt_ejemplo_id_del_propietario",
  "price_history_json": [
    {
      "date": "2026-11-01",
      "price": 25000000,
      "currency": "MXN",
      "note": "Precio de salida (ejemplo)"
    },
    {
      "date": "2026-12-10",
      "price": 24500000,
      "currency": "MXN",
      "note": "Ajuste acordado con propietario (ejemplo)"
    }
  ],
  "listed_at": "2026-11-01",
  "closed_at": null,
  "description": "Descripción de ejemplo únicamente. Reemplazar con datos reales verificados por Caty.",
  "photo_links_json": [
    {
      "url": "https://example.com/carpeta-fotos-ejemplo",
      "caption": "Carpeta de fotos (ejemplo)"
    }
  ],
  "notes": "Notas internas de ejemplo: horario de visitas solo con cita previa.",
  "activity_log_json": [
    {
      "date": "2026-12-12",
      "type": "visita",
      "summary": "Recorrido con familia interesada (ejemplo)",
      "actor": "Caty"
    }
  ],
  "created_at": "2026-11-01T12:00:00Z",
  "updated_at": "2026-12-12T18:30:00Z"
}
```

Valores permitidos en SQLite:
- `property_type`: `casa` | `departamento` | `terreno` | `oficina` | `bodega` (o `NULL` si falta en el documento)
- `operation`: `venta` | `renta` (o `NULL` si falta en el documento)
- `currency` / `maintenance_currency`: `MXN` | `USD` (o `NULL` si falta en el documento)
- `status`: `borrador` (por defecto cuando el documento no especifica estado) | `disponible` | `en_negociacion` | `vendida` | `rentada` | `pausada`
- `zone`: entero del `1` al `15` (o `NULL`)

Consulta [docs/CRM-PROPERTY-INTAKE.md](./CRM-PROPERTY-INTAKE.md) para el flujo completo de alta y actualización automática de propiedades reenviadas por Telegram (`scripts/crm/intake_property.py`).

---

## 4. Cómo edita Caty su CRM (flujo por Telegram)

Como el sitio se publica en GitHub Pages estático, el panel web `#/crm` es **solo lectura**. Para cualquier alta o cambio:

1. **Caty envía un texto o nota de voz a su asistente por Telegram**, por ejemplo:
   - *"Agrega una nota al contacto Juan Pérez: busca departamento en Zona 1 con 3 recámaras."*
   - *"Da de alta una casa en venta en Zona 6 (Fuentes del Valle), 420 m² de terreno, precio X, propietario Y."*
   - *"Cambia el estado de la propiedad de Calle X a 'en negociación'."*
   - *"Marca que el contacto X dio consentimiento para recibir información por correo."*
2. **Su asistente actualiza únicamente la base privada local** (`/Users/atina/.hermes/profiles/caty/crm/crm.sqlite`).
3. **Su asistente vuelve a cifrar la bóveda y publica**:
   ```bash
   pnpm crm:build-vault
   ```
   y sube el `public/data/crm-vault.enc` actualizado a `main` (sin exponer jamás datos en texto claro).
4. **Caty recarga su panel `#/crm`** en su celular o computadora y ve el cambio reflejado al instante.
