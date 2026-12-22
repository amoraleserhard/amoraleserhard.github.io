# Caty Erhard · Alta y actualización de propiedades desde Telegram

Guía operativa y contrato técnico de `scripts/crm/intake_property.py` para registrar o actualizar propiedades en el CRM privado de Caty sin pedirle que llene formularios ni que indique de qué propiedad se trata.

---

## 1. Flujo real para Caty (cero fricción)

1. Caty reenvía a su asistente por Telegram cualquier documento de una propiedad:
   - Una ficha en texto o mensaje de WhatsApp reenviado.
   - Un PDF o escritura/ficha técnica.
   - Fotos de una ficha (OCR).
2. El asistente extrae el texto (y opcionalmente arma un JSON estructurado con lo que sí aparece en el documento) y ejecuta `scripts/crm/intake_property.py`.
3. El script decide automáticamente si la propiedad **ya existe** (la actualiza sin duplicar) o es **nueva** (la crea).
4. Con `--rebuild-vault`, el script vuelve a cifrar `public/data/crm-vault.enc` usando la clave privada fuera del repositorio (`/Users/atina/.hermes/profiles/caty/workspace/.crm_passphrase`).
5. El asistente revisa el resumen JSON devuelto en `stdout` y le confirma a Caty qué se guardó y qué campos siguen pendientes (`por verificar`).

---

## 2. Reglas de veracidad y estados permitidos

- **Cero datos inventados:** cualquier campo ausente en el documento se guarda como `NULL`. En el panel web `#/crm`, los campos vacíos se muestran claramente como **«Por verificar»**.
- **Moneda explícita:** la moneda (`MXN` o `USD`) solo se llena si el documento la indica explícitamente (`MXN`, `M.N.`, `pesos`, `MDP`, `USD`, `US$`, `dólares`, `DLLS`).
- **Propietario sin crear contactos fantasma:** si el teléfono (o el nombre completo exacto de ≥2 palabras) coincide con confianza con un contacto existente en `contacts`, se vincula `owner_contact_id`. Si no hay coincidencia segura, se guarda únicamente el texto en `owner_name` (y `owner_phone` si vino en el documento) **sin crear** un contacto nuevo.
- **Estados permitidos (`properties.status`):**

| Valor en SQLite | Significado | Cuándo se asigna |
| --- | --- | --- |
| `borrador` | **Borrador (por verificar)** — no implica disponibilidad | Valor por defecto al crear una propiedad si el documento **no** especifica estado |
| `disponible` | Disponible en mercado | Solo si el documento lo indica explícitamente |
| `en_negociacion` | En negociación / apartada | Solo si el documento lo indica explícitamente |
| `vendida` | Vendida | Solo si el documento lo indica explícitamente |
| `rentada` | Rentada | Solo si el documento lo indica explícitamente |
| `pausada` | Pausada / retirada | Solo si el documento lo indica explícitamente |

Al actualizar una propiedad existente, si el documento nuevo no menciona estado, se conserva el estado actual sin cambios.

---

## 3. Reglas de coincidencia y upsert (sin duplicados)

El script busca coincidencias en `properties` en este orden:

1. **`id` o `reference_id`**: coincidencia exacta (sin distinción de mayúsculas/espacios) por referencia, folio, clave o ID.
2. **Dirección normalizada (`address`)**: tolerante a acentos, signos de puntuación y abreviaturas mexicanas (`Av.`, `Calz.`, `Cto.`, `Blvd.`, `Col.`, `Fracc.`, `Priv.`, `Prol.`, `Sta.`, `No.`, `#`, `SPGG`, `N.L.`, códigos postales `66xxx`).
3. **Teléfono exacto del propietario (`owner_phone`)**: cuando la dirección falta o es ambigua (sin número exterior o múltiples candidatas), busca propiedades cuyo propietario vinculado (o `owner_phone`) tenga el mismo teléfono E.164, afinando por colonia/tipo/operación si ese propietario tiene más de una propiedad.

Comportamiento al hacer match:
- Solo actualiza los campos presentes en el documento (nunca sobreescribe con `NULL`).
- Si cambió el **precio** (o la moneda con precio presente), agrega una fila en `price_history_json` (preservando el precio anterior si aún no había historial).
- Agrega una entrada en `activity_log_json`: `"Documento recibido (<fuente>) · YYYY-MM-DD"`.
- **Documento duplicado (no-op):** si el mismo documento (misma huella o mismos valores sin cambios) se reenvía otra vez, devuelve `action: "unchanged"` sin escribir ni duplicar entradas en historial o bitácora.

---

## 4. Uso de línea de comandos

```bash
# Desde un archivo de texto crudo (PDF/OCR/WhatsApp)
python3 scripts/crm/intake_property.py \
  --text-file /tmp/ficha.txt \
  --source "WhatsApp ficha" \
  --rebuild-vault

# Desde un JSON estructurado armado por el asistente
python3 scripts/crm/intake_property.py \
  --json-file /tmp/propiedad.json \
  --source "PDF escritura" \
  --rebuild-vault

# Combinado (JSON tiene prioridad sobre el texto crudo)
python3 scripts/crm/intake_property.py \
  --text-file /tmp/ficha.txt \
  --json-file /tmp/overrides.json \
  --source "Telegram PDF" \
  --rebuild-vault

# Simulación sin escribir en SQLite ni reconstruir la bóveda
python3 scripts/crm/intake_property.py \
  --text-file /tmp/ficha.txt \
  --dry-run
```

### Banderas disponibles

- `--json-file <path>`: diccionario JSON con cualquier subconjunto de campos de propiedad (acepta claves en español o inglés, `snake_case` o `camelCase`, más `text`/`raw_text` opcional).
- `--text-file <path>`: texto libre en español (extraído de PDF, OCR o mensaje). El parser busca dirección, colonia, zona (1–15 con `scripts/crm/san_pedro_zones.json`), tipo (`casa`, `departamento`, `terreno`, `oficina`, `bodega`), operación (`venta`, `renta`), precio y moneda, m² terreno, m² construcción, recámaras, baños (incluyendo medios baños), estacionamientos, mantenimiento, año/antigüedad, descripción, estado, propietario (nombre/teléfono) y referencia/ID.
- `--rebuild-vault`: al terminar de escribir en SQLite, ejecuta `node scripts/crm/build_vault.mjs --verify-decrypt` leyendo la clave desde `/Users/atina/.hermes/profiles/caty/workspace/.crm_passphrase` (nunca la imprime ni la sube a Git).
- `--dry-run`: analiza y busca coincidencia sin modificar SQLite ni reconstruir la bóveda.
- `--source <etiqueta>`: etiqueta de origen registrada en `activity_log_json` (por ejemplo `"Telegram"`, `"PDF ficha"`).
- `--db <path>`, `--passphrase-file <path>`, `--vault-out <path>`, `--date YYYY-MM-DD`, `--synthetic`: sobreescrituras para pruebas aisladas.

---

## 5. Contrato de salida (`stdout`)

Siempre imprime **exactamente una línea JSON** sin PII ni contraseñas (código de salida `0` si todo salió bien, distinto de `0` en error):

```json
{
  "ok": true,
  "property_id": "prop_a1b2c3d4e5f6",
  "action": "created",
  "matched_by": null,
  "fields_filled": [
    "reference_id",
    "address",
    "colony",
    "zone",
    "property_type",
    "operation",
    "price",
    "currency",
    "m2_construccion",
    "recamaras",
    "banos",
    "estacionamientos",
    "owner_contact_id"
  ],
  "fields_missing": [
    "title",
    "m2_terreno",
    "age_years",
    "maintenance_fee",
    "maintenance_currency",
    "description",
    "status"
  ],
  "price_changed": false
}
```

Valores de `action`: `"created"` | `"updated"` | `"unchanged"`.  
Valores de `matched_by`: `null` | `"id"` | `"reference_id"` | `"address"` | `"owner_phone"`.

---

## 6. Patrón recomendado para el asistente en Telegram

1. Guardar el texto extraído del mensaje/PDF/OCR en un archivo temporal fuera del repositorio (por ejemplo en `/tmp/caty-intake-XXXX.txt` o `.json`).
2. Si el asistente ya extrajo campos con certeza, pasar `--json-file` (solo los campos realmente presentes en el documento; omitir o dejar `null` lo ausente) y opcionalmente `--text-file` con el texto original.
3. Ejecutar primero con `--dry-run` si se desea previsualizar, o directo con `--rebuild-vault` cuando Caty reenvía un documento para guardar.
4. Leer el JSON de `stdout`:
   - Confirmar a Caty en español claro si se creó o actualizó la propiedad (y si hubo cambio de precio).
   - Mencionar de forma breve solo los datos clave que quedaron en `fields_missing` («por verificar»), especialmente si `status` quedó en `borrador`.
5. Eliminar el archivo temporal y publicar únicamente `public/data/crm-vault.enc` actualizado (jamás texto claro ni la clave).

---

## 7. Pruebas automatizadas

```bash
pnpm crm:test-intake
```

Ejecuta `scripts/crm/test_intake_property.py` con datos 100 % sintéticos en un directorio temporal (creación, actualización por dirección normalizada, historial de precio, documento duplicado sin efecto, vínculo de propietario sin crear contactos, mapeo de zonas 1–15, migración de esquema heredado y reconstrucción de bóveda).
