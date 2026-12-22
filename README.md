# Caty Erhard · Panel personal

Panel personal estático (ES / EN) publicado en `https://amoraleserhard.github.io/` para **Caty Erhard**, asesora inmobiliaria certificada en San Pedro Garza García.

## Contenido

- **Inicio**: acceso directo al [Mapa 3D de San Pedro](https://amoraleserhard.github.io/caty-erhard-map/) y tarjetas con ejemplos listos para copiar o enviar por nota de voz (Mi sitio web, Mi mapa 3D, Fábrica de contenido, Redes sociales, Investigación y datos, Mi asistente).
- **CRM privado** (`#/crm`): bóveda cifrada de contactos y propiedades (`public/data/crm-vault.enc`, AES-256-GCM + PBKDF2-SHA256 descifrado en el navegador con WebCrypto). La base canónica SQLite y la clave viven fuera del repositorio; ver guía completa, comandos de importación en un paso, flujo de edición por Telegram y ejemplo de propiedad en [docs/CRM.md](docs/CRM.md).
- **Agenda** (`#/agenda`): calendario mensual + lista de próximos eventos y sesiones de grabación leídos en modo solo lectura desde `public/data/calendar.json` (actualizado por su asistente a partir de sus mensajes en Telegram).
- **Pendientes** (`#/pendientes`): lista de tareas organizada por áreas (`Contenido y videos`, `Redes y marketing`, `Mi sitio web`, `Mi mapa 3D`, `Mi agenda`, y `Configuración pendiente` de nuestro lado), leída en modo solo lectura desde `public/data/todos.json`.
- **Fábrica de contenido** (`#/fabrica-de-contenido`): tablero de publicación del plan de 10 videos de YouTube, flujo de ideas, pasos para escribir un guion, checklist interactivo de título y miniatura, checklist por plataforma y referentes en estudio.
- **Piso 3D de la fábrica** (`#/fabrica-de-contenido/piso-3d`): estudio isométrico en 3D (Three.js, carga diferida) con las 5 estaciones (`1 Ideas`, `2 Guiones`, `3 Títulos y miniaturas`, `4 Grabación y edición`, `5 Publicado`) y las 10 tarjetas reales leídas en modo solo lectura desde `public/data/content-factory-state.json`, con vista en lista accesible de respaldo.

## Desarrollo local

```bash
pnpm install
pnpm dev
```

## Compilación y despliegue

```bash
pnpm typecheck
pnpm build
```

La compilación genera la carpeta `dist/` con base relativa (`./`) y se publica automáticamente en GitHub Pages mediante `.github/workflows/deploy-pages.yml` al hacer push a `main` (con GitHub Pages configurado en modo `workflow` / GitHub Actions).
