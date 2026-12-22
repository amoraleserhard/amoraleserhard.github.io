# Caty Erhard · Plan de Anuncios Pagados en Meta (Instagram + Facebook)

**Estado actual:** Fase 0 — Fundación y revisión humana (`$0 MXN` invertidos · cero publicación automática)  
**Dirección técnica:** Alejandro · **Aprobación final (uno a la vez por Telegram):** Caty Erhard  
**Objetivo de negocio:** Generar conversaciones reales y calificadas con compradores, vendedores y familias que se mudan o invierten en San Pedro Garza García.

---

## 1. Reglas Innegociables (Guardrails)

1. **Cero gasto automático y cero publicación automática:** ningún script toca la API de Meta Ads ni gasta presupuesto. Cada audiencia, campaña y creativo sigue el flujo: `borrador` → revisión técnica de Alejandro → aprobación de Caty (1 elemento a la vez por Telegram) → carga manual en Meta Ads Manager.
2. **Consentimiento estricto ("Meta ds"):** únicamente se suben contactos con `marketing_consent` afirmativo explícito. Contactos sin permiso, pendientes o dados de baja se excluyen automáticamente y se auditan en `validation_report.json`.
3. **Cero datos personales en el repositorio público:** la base CRM y los CSV de audiencias viven exclusivamente en `/Users/atina/.hermes/profiles/caty/crm/ads/` (`chmod 700`).
4. **Categoría Especial de Vivienda (Housing Special Ad Category):** todas las campañas inmobiliarias en Meta se configuran bajo *Vivienda* (radio mínimo de 25 km / 15 millas, sin discriminación por edad/género/código postal, usando *Special Ad Audiences* en lugar de Lookalikes clásicos).
5. **Voz real de Caty:** sin cifras, propiedades ni promesas inventadas; cero palabras prohibidas de marca (`luxury`, `exclusivo`, `lujo`, `élite`, `VIP`).

---

## 2. Objetivo de Campaña (Leads / Prospectos)

| Mecanismo | Uso Principal | Ventaja para Caty | Calificación del Lead |
|---|---|---|---|
| **Clic a WhatsApp** *(Primario en MX)* | San Pedro / Monterrey metro (ES) | En San Pedro la confianza se construye en conversación directa por WhatsApp; menor fricción y respuesta cálida en voz o texto. | Mensaje prellenado con 1 pregunta clara (*«Hola Caty, quiero información para comprar / rentar / vender en San Pedro»*). |
| **Formulario Instantáneo de Meta (Higher Intent)** *(Secundario + US/Texas)* | Houston / Texas (EN/ES) y pruebas comparativas en MX | Captura nombre, correo y WhatsApp sin salir de Instagram/Facebook, filtrando curiosos con 3 preguntas breves. | 3 preguntas obligatorias: (1) ¿Comprar, rentar o vender? (2) Horizonte (0–3 meses / 3–6 meses / 2027) (3) Zona de interés. |

> **Nota de prueba inicial:** En la Fase 1 probamos **Clic a WhatsApp** como objetivo principal en Monterrey/San Pedro y **Formulario de Meta** en la prueba paralela (o Fase 2 para Houston/Texas) para comparar costo por **conversación calificada real**, no solo costo por clic.

---

## 3. Estructura de Embudo (3 Capas)

```
┌─────────────────────────────────────────────────────────────────────────┐
│ CAPA 1 · FRÍO (Prospección) — 60% del presupuesto                       │
│ Audiencia: Special Ad Audience 1% MX (semilla: lista CRM con permiso)   │
│            acotada por geo (SPGG + MTY 25 km) · Excluye lista propia    │
│ Creativos: Costo de vida San Pedro · San Pedro vs. Monterrey            │
├─────────────────────────────────────────────────────────────────────────┤
│ CAPA 2 · TIBIO (Lista Propia) — 20% del presupuesto                     │
│ Audiencia: Custom Audience de clientes/contactos con consentimiento     │
│            (clientes previos, referidos, suscriptores)                  │
│ Creativos: Asesoría directa comprar/vender · Mercado 2027               │
├─────────────────────────────────────────────────────────────────────────┤
│ CAPA 3 · RETARGETING (Alta Intención) — 20% del presupuesto             │
│ Audiencia: Visitantes web/Mapa 3D (30–90d) + Espectadores de video      │
│            IG/FB (>=50% o ThruPlay 30–90d) + Interactuantes IG 90d      │
│ Creativos: Mapa 3D + Mercado 2027 + Invitación directa a WhatsApp       │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Escalera de Presupuesto (Budget Ladder)

Todas las campañas usan **tope fijo de gasto** (*Account Spending Limit* + *Lifetime Budget* o tope diario supervisado) para que el gasto nunca pueda dispararse.

| Fase | Duración | Presupuesto Sugerido | Distribución | Criterio para Avanzar |
|---|---|---:|---|---|
| **Fase 0 · Pre-vuelo** | 1 semana | **$0 MXN** | Preparación: consentimiento CRM, WhatsApp Business vinculado, Pixel en `catyerhard.com`, aprobación de 3–4 borradores por Caty. | 100% checklist técnico verde + mínimo 3 creativos `aprobado`. |
| **Fase 1 · Prueba Pequeña** | 14 días | **$300 – $500 MXN/día** *(~$4,200 – $7,000 MXN total; ~$15–$25 USD/día)* | 60% Frío (1% MX · SPGG/MTY) · 20% Tibio (lista propia) · 20% Retargeting (video + IG). | Al menos 1 creativo con conversaciones reales calificadas y CPL dentro de rango sano. |
| **Fase 2 · Validación y Expansión Texas** | Semanas 3–6 | **$700 – $1,200 MXN/día** *(~$21,000 – $36,000 MXN/mes)* | Mantener ganadores MX + sumar Special Ad Audience **2% MX** + conjunto **Houston / Texas (EN + ES)** con Formulario de Meta. | Tasa de conversación calificada >= 35% de los leads y al menos 2–4 asesorías reales agendadas. |
| **Fase 3 · Escala Controlada** | Mes 3+ | **+15% a +20% cada 3–4 días** solo en conjuntos ganadores | Sumar **3% MX** y nuevas ciudades de Texas (Austin / DFW / The Woodlands) + rotar creativos nuevos cada 3–4 semanas. | Retorno comercial validado en CRM por Caty y Alejandro. |

---

## 5. Segmentación Geográfica, Idiomas y Ubicaciones

### Geografía (cumpliendo radio mínimo de 25 km / 15 millas de Vivienda)
- **Mercado Principal (MX):** Pin centrado en **San Pedro Garza García** con radio de **25 km** (cubre San Pedro Garza García y zona metropolitana de Monterrey).
- **Mercado Secundario (Compradores y relocación desde EE. UU.):**
  - **Fase 2 inicial:** **Houston, TX** (+ radio mínimo de 15 millas / 25 km, cubriendo zonas con fuerte comunidad regiomontana y corporativa de energía/salud).
  - **Expansión opcional Fase 3:** The Woodlands / Katy, Austin y Dallas–Fort Worth (TX).

### Idiomas
- **Español (`es-MX`) primero:** todos los conjuntos de San Pedro / Monterrey y variante bilingüe para mexicanos en Houston/Texas.
- **Inglés (`en`) variante dedicada:** conjunto separado para ejecutivos y compradores internacionales en Houston/Texas (creativos `ad-01-costo-vida-en` a `ad-04-mercado-2027-en`).

### Ubicaciones (Placements)
- **Activar en prueba inicial (control de calidad):**
  - Instagram Feed, Instagram Reels, Instagram Stories
  - Facebook Feed, Facebook Reels
- **Excluir en Fase 1 (presupuesto pequeño):** Audience Network y Messenger Inbox (suelen generar clics accidentales y baja calidad de prospectos en bienes raíces).
- **Formatos creativos recomendados:** Vertical `9:16` (Reels/Stories, subtítulos grandes en Montserrat, paleta Azul Tinta/Hueso) y `4:5` (Feed).

---

## 6. Medición Semanal (Ritual de Lunes)

Cada lunes Alejandro revisa Meta Ads Manager + respuestas reales en WhatsApp/CRM y registra los totales en el ledger privado (`status: resultados`):

| Métrica | Qué indica | Referencia saludable (prueba inicial MX) |
|---|---|---|
| **Gasto semanal (MXN)** | Control estricto de tope | Dentro de presupuesto aprobado (±5%) |
| **CTR (enlace)** | Fuerza del gancho y texto | >= 1.0% (Frío) · >= 1.5% (Retargeting) |
| **ThruPlay / 3s video view** | Retención visual del video | >= 25% retención a 3s en Reels |
| **CPL (Costo por Lead/Conversación)** | Eficiencia del anuncio | Seguimiento relativo entre los 4 ángulos |
| **Tasa de Lead Calificado (QLR)** | **Métrica reina:** % que sí busca comprar/rentar/vender en SPGG/MTY con horizonte real | >= 35% de las conversaciones |
| **Frecuencia (7 días)** | Saturación de la audiencia | < 2.5 en Frío · < 3.5 en Tibio/Retargeting |

---

## 7. Reglas de Corte (Kill Rules)

1. **Regla de gasto sin calificación:** Si un anuncio gasta **$1,000 MXN** (o 2x el CPL promedio ganador de la campaña) con **0 conversaciones calificadas**, se pausa de inmediato.
2. **Regla de CTR bajo:** Si después de **1,500 impresiones** el CTR de enlace es **< 0.6%**, el gancho no está resonando — pausar y rotar a otro gancho del mismo ángulo.
3. **Regla de fatiga creativa:** Si la frecuencia supera **2.5** (Frío) o **3.5** (Tibio/Retargeting) **y** el CTR cae más de **30%** semana contra semana, pausar ese creativo y activar una variante nueva aprobada por Caty.
4. **Regla de baja calidad / spam:** Si más del **40%** de los mensajes en 3 días seguidos son spam o fuera de mercado, pausar el conjunto y agregar filtro (cambiar de Clic a WhatsApp a Formulario Instantáneo con 3 preguntas de calificación).
5. **Regla de cumplimiento / privacidad (parada inmediata):** Si aparece cualquier advertencia de política de Vivienda en Meta o una queja de consentimiento de un contacto, **pausar toda la campaña de inmediato**, remover el contacto de la audiencia y corregir antes de reanudar.

---

## 8. Flujo de Aprobación Uno a la Vez (Telegram)

1. Los borradores se almacenan en `/Users/atina/.hermes/profiles/caty/crm/ads/ledger.json` en estado `borrador`.
2. Alejandro revisa primero cumplimiento, ortografía y datos (`ledger.py update-status --alejandro-reviewed`).
3. El asistente de Caty consulta `ledger.py next-approval --for caty` y le envía **un solo borrador a la vez** en español sencillo por Telegram.
4. Solo cuando Caty responde con su visto bueno se marca `aprobado` (`--caty-approved`) y Alejandro lo carga manualmente en Meta Ads Manager.
