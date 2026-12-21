# Caty Erhard · Panel personal

Panel personal estático (ES / EN) publicado en `https://amoraleserhard.github.io/` para **Caty Erhard**, asesora inmobiliaria certificada en San Pedro Garza García.

## Contenido

- **Inicio**: acceso directo al [Mapa 3D de San Pedro](https://amoraleserhard.github.io/caty-erhard-map/) y tarjetas con ejemplos listos para copiar o enviar por nota de voz (Mi sitio web, Mi mapa 3D, Fábrica de contenido, Redes sociales, Investigación y datos, Mi asistente).
- **Fábrica de contenido** (`#/fabrica-de-contenido`): tablero de publicación del plan de 10 videos de YouTube, flujo de ideas, pasos para escribir un guion, checklist interactivo de título y miniatura, checklist por plataforma y referentes en estudio.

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
