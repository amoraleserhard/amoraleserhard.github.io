export type Lang = 'es' | 'en';
export type ViewId = 'home' | 'factory' | 'floor3d' | 'agenda' | 'todos' | 'crm' | 'ads';

export interface LocalizedText {
  es: string;
  en: string;
}

export type AreaIconKey =
  | 'globe'
  | 'map'
  | 'clapperboard'
  | 'share'
  | 'search'
  | 'mic';

export interface AreaAction {
  label: LocalizedText;
  href?: string;
  view?: ViewId;
  external?: boolean;
}

export interface DashboardArea {
  id: string;
  icon: AreaIconKey;
  title: LocalizedText;
  tagline: LocalizedText;
  description: LocalizedText;
  prompts: LocalizedText[];
  action?: AreaAction;
  highlightCount?: LocalizedText;
}

export type VideoStageId = 'review_ready' | 'script_draft' | 'outline_ready';

export interface PlanVideo {
  id: string;
  number: string;
  title: LocalizedText;
  format: LocalizedText;
  stage: VideoStageId;
  verifyNote: LocalizedText;
  reviewPrompt: LocalizedText;
}

export interface PipelineStage {
  step: string;
  title: LocalizedText;
  summary: LocalizedText;
  ownerNote: LocalizedText;
}

export interface ScriptStep {
  step: string;
  title: LocalizedText;
  detail: LocalizedText;
}

export interface ChecklistItem {
  id: string;
  label: LocalizedText;
  helper: LocalizedText;
}

export interface PlatformGuide {
  id: string;
  name: LocalizedText;
  aspect: LocalizedText;
  checks: LocalizedText[];
}

export interface ReferenceCreator {
  name: LocalizedText;
  focus: LocalizedText;
  whatWeStudy: LocalizedText;
}

export const MAP_3D_URL = 'https://amoraleserhard.github.io/caty-erhard-map/';
export const WEBSITE_URL = 'https://catyerhard.com/';

export const UI_COPY = {
  brandName: 'Caty Erhard',
  brandRole: {
    es: 'Asesora inmobiliaria certificada · San Pedro Garza García',
    en: 'Certified Real Estate Advisor · San Pedro Garza García',
  },
  docTitleHome: {
    es: 'Caty Erhard · Panel personal',
    en: 'Caty Erhard · Personal Dashboard',
  },
  docTitleFactory: {
    es: 'Fábrica de contenido · Caty Erhard',
    en: 'Content Factory · Caty Erhard',
  },
  docTitleFloor3D: {
    es: 'Piso 3D · Fábrica de contenido · Caty Erhard',
    en: '3D Floor · Content Factory · Caty Erhard',
  },
  docTitleAgenda: {
    es: 'Mi agenda · Caty Erhard',
    en: 'My Calendar · Caty Erhard',
  },
  docTitleTodos: {
    es: 'Mis pendientes · Caty Erhard',
    en: 'My To-Do List · Caty Erhard',
  },
  docTitleCrm: {
    es: 'Mi CRM · Caty Erhard',
    en: 'My CRM · Caty Erhard',
  },
  docTitleAds: {
    es: 'Anuncios · Caty Erhard',
    en: 'Paid Ads · Caty Erhard',
  },
  navHome: {
    es: 'Inicio',
    en: 'Home',
  },
  navCrm: {
    es: 'CRM',
    en: 'CRM',
  },
  navAgenda: {
    es: 'Agenda',
    en: 'Calendar',
  },
  navTodos: {
    es: 'Pendientes',
    en: 'To-Do',
  },
  navAds: {
    es: 'Anuncios',
    en: 'Ads',
  },
  navFactory: {
    es: 'Fábrica de contenido',
    en: 'Content Factory',
  },
  navMapShort: {
    es: 'Mapa 3D',
    en: '3D Map',
  },
  heroGreeting: {
    es: 'Hola, Caty',
    en: 'Hello, Caty',
  },
  heroHeading: {
    es: 'Tu espacio personal de trabajo',
    en: 'Your personal workspace',
  },
  heroSubtitle: {
    es: 'Aquí tienes, en un solo lugar, todo en lo que te ayuda tu asistente: tu mapa 3D de San Pedro, tu sitio web, tu serie de YouTube, redes sociales e investigación. Copia cualquier ejemplo o mándalo por nota de voz en español.',
    en: 'Everything your assistant helps you with in one calm place: your 3D San Pedro map, your website, your YouTube series, social media, and research. Copy any example or send it as a voice note.',
  },
  heroMapCta: {
    es: 'Abrir mi mapa 3D de San Pedro',
    en: 'Open my 3D San Pedro Map',
  },
  heroFactoryCta: {
    es: 'Ir a la fábrica de contenido',
    en: 'Open Content Factory',
  },
  heroAgendaCta: {
    es: 'Abrir mi agenda',
    en: 'Open my Calendar',
  },
  heroTodosCta: {
    es: 'Ver mis pendientes',
    en: 'Open my To-Do List',
  },
  heroCrmCta: {
    es: 'Abrir mi CRM privado',
    en: 'Open my Private CRM',
  },
  areasHeading: {
    es: 'En qué te ayuda tu asistente',
    en: 'What your assistant helps you with',
  },
  areasIntro: {
    es: 'Elige el área que necesites. Cada tarjeta trae ejemplos listos para copiar o dictar por nota de voz.',
    en: 'Pick any area you need. Each card includes ready-to-copy prompts you can send by text or voice note.',
  },
  promptsHeading: {
    es: 'Ejemplos que puedes pedir (texto o nota de voz)',
    en: 'Example prompts you can send (text or voice note)',
  },
  copyLabel: {
    es: 'Copiar',
    en: 'Copy',
  },
  copiedLabel: {
    es: 'Copiado',
    en: 'Copied',
  },
  copyAriaPrefix: {
    es: 'Copiar ejemplo:',
    en: 'Copy prompt:',
  },
  howToAskBannerTitle: {
    es: 'Un paso a la vez, sin listas largas',
    en: 'One step at a time, no long to-do lists',
  },
  howToAskBannerBody: {
    es: 'Puedes escribir o mandar una nota de voz en español con lo que necesites hoy. Tu asistente investiga primero, marca lo pendiente como «por verificar» y te avisa cuando algo está listo para tu visto bueno.',
    en: 'Write or send a voice note with what you need today. Your assistant researches first, labels anything unconfirmed as "to verify", and lets you know as soon as it is ready for your approval.',
  },
  footerLine: {
    es: 'Caty Erhard · Asesora inmobiliaria certificada · San Pedro Garza García',
    en: 'Caty Erhard · Certified Real Estate Advisor · San Pedro Garza García',
  },
  footerNote: {
    es: 'Panel personal estático · Tu CRM está cifrado localmente con tu clave personal · Todo dato pendiente se marca «por verificar».',
    en: 'Static personal dashboard · Your CRM is encrypted locally with your personal passphrase · Any unconfirmed figure is marked "to verify".',
  },
  factory: {
    backToHome: {
      es: 'Volver al inicio',
      en: 'Back to Home',
    },
    eyebrow: {
      es: 'Serie de YouTube y redes sociales',
      en: 'YouTube Series & Social Media',
    },
    title: {
      es: 'Fábrica de contenido',
      en: 'Content Factory',
    },
    subtitle: {
      es: 'Tu taller ordenado para llevar una idea desde una nota de voz hasta un video listo para grabar y publicar, siempre con tu voz, tu marca y datos reales.',
      en: 'Your structured workshop to take an idea from a voice note to a ready-to-film and publish video, always in your voice, your brand, and real verified facts.',
    },
    openFloor3DCta: {
      es: 'Abrir piso 3D interactivo',
      en: 'Open interactive 3D floor',
    },
    openFloor3DSub: {
      es: 'Recorre en 3D tus 5 estaciones (1 Ideas · 2 Guiones · 3 Títulos y miniaturas · 4 Grabación y edición · 5 Publicado) con las tarjetas de tus 10 videos reales.',
      en: 'Explore your 5 studio stations in 3D (1 Ideas · 2 Scripts · 3 Titles & thumbnails · 4 Filming & editing · 5 Published) with cards for all 10 real videos.',
    },
    quickPromptLabel: {
      es: 'Ejemplo rápido para empezar una idea nueva',
      en: 'Quick prompt to start a new idea',
    },
    quickPromptText: {
      es: 'Tengo una idea nueva para YouTube: quiero explicar qué revisar antes de comprar departamento en San Pedro. Ármame el borrador del guion y dime qué datos quedan por verificar.',
      en: 'I have a new YouTube idea: I want to explain what to check before buying an apartment in San Pedro. Draft the script and tell me which figures are still to verify.',
    },
    jumpBoard: { es: 'Tablero de 10 videos', en: '10-Video Board' },
    jumpPipeline: { es: 'Flujo de ideas', en: 'Idea Pipeline' },
    jumpScript: { es: 'Pasos del guion', en: 'Script Steps' },
    jumpPackaging: { es: 'Título y miniatura', en: 'Title & Thumbnail' },
    jumpPlatforms: { es: 'Plataformas y referentes', en: 'Platforms & Creators' },
    boardTitle: {
      es: 'Tablero de publicación · Plan de 10 videos de YouTube',
      en: 'Publishing Status Board · 10-Video YouTube Plan',
    },
    boardSubtitle: {
      es: 'Los 10 videos de tu plan actual. Haz clic en cualquier video para abrir y leer su guion completo como documento de Word (o descargarlo en .docx). Todo lo pendiente aparece marcado «por verificar».',
      en: 'All 10 videos in your current plan. Click any video to open and read its full Word-style script (or download it as .docx). Anything pending is marked "to verify".',
    },
    viewScriptBtn: {
      es: 'Ver guion',
      en: 'Read script',
    },
    viewScriptPrimaryBtn: {
      es: 'Ver guion (estilo Word)',
      en: 'Read script (Word view)',
    },
    filterAll: { es: 'Todos (10)', en: 'All (10)' },
    filterReview: { es: 'Listo para revisión', en: 'Ready for review' },
    filterDraft: { es: 'Borrador de guion', en: 'Script draft' },
    filterOutline: { es: 'Esqueleto listo', en: 'Outline ready' },
    stageLabels: {
      review_ready: { es: 'Listo para revisión', en: 'Ready for review' },
      script_draft: { es: 'Borrador de guion', en: 'Script draft' },
      outline_ready: { es: 'Esqueleto listo', en: 'Outline ready' },
    } as Record<VideoStageId, LocalizedText>,
    verifyBadge: {
      es: 'Por verificar',
      en: 'To verify',
    },
    reviewVideoBtn: {
      es: 'Copiar mensaje para revisar este video',
      en: 'Copy prompt to review this video',
    },
    pipelineTitle: {
      es: 'Flujo de ideas: de nota de voz a video publicado',
      en: 'Idea Pipeline: from voice note to published video',
    },
    pipelineSubtitle: {
      es: 'Cinco pasos claros para que nada se quede a medias y nada se publique sin tu aprobación.',
      en: 'Five clear stages so nothing gets lost and nothing ever goes live without your approval.',
    },
    scriptTitle: {
      es: 'Pasos para escribir un guion en tu voz',
      en: 'Script Drafting Steps in Your Voice',
    },
    scriptSubtitle: {
      es: 'Estructura probada para videos claros, útiles y fáciles de seguir.',
      en: 'A clear, repeatable structure for practical, easy-to-follow videos.',
    },
    brandRulesTitle: {
      es: 'Reglas fijas de marca y veracidad',
      en: 'Fixed Brand & Accuracy Rules',
    },
    packagingTitle: {
      es: 'Checklist de título y miniatura',
      en: 'Title & Thumbnail Checklist',
    },
    packagingSubtitle: {
      es: 'Marca cada punto antes de dar luz verde a un video. Se guarda solo en este dispositivo.',
      en: 'Check off each item before approving a video. Saved locally on this device only.',
    },
    packagingProgress: {
      es: 'completados',
      en: 'completed',
    },
    packagingReset: {
      es: 'Reiniciar checklist',
      en: 'Reset checklist',
    },
    platformsTitle: {
      es: 'Checklist por plataforma',
      en: 'Platform Checklist',
    },
    platformsSubtitle: {
      es: 'Qué revisar antes de subir en cada canal para que todo se vea limpio y uniforme.',
      en: 'What to verify on each channel before posting so everything looks clean and consistent.',
    },
    creatorsTitle: {
      es: 'Referentes en estudio',
      en: 'Reference Creators Under Study',
    },
    creatorsSubtitle: {
      es: 'Estudiamos estructura, ritmo y temas — nunca copiamos guiones, clips ni música de otros canales.',
      en: 'We study structure, pacing, and topics — never copying scripts, footage, or music from other channels.',
    },
  },
} as const;

export const DASHBOARD_AREAS: DashboardArea[] = [
  {
    id: 'sitio-web',
    icon: 'globe',
    title: {
      es: 'Mi sitio web',
      en: 'My Website',
    },
    tagline: {
      es: 'Mantenimiento claro y al día',
      en: 'Clean, up-to-date maintenance',
    },
    description: {
      es: 'Arreglar links rotos, actualizar textos, fotos y precios de propiedades, y revisar que todo se lea cómodo y ordenado en celular.',
      en: 'Fix broken links, update copy, photos, and property prices, and verify everything reads cleanly on a phone.',
    },
    prompts: [
      {
        es: 'Revisa mi sitio web en celular y dime si hay algún link roto o algún texto que se vea apretado.',
        en: 'Check my website on mobile and tell me if there is any broken link or cramped text.',
      },
      {
        es: 'Actualiza el precio y las fotos de esta propiedad en mi página (te mando los datos verificados ahora).',
        en: 'Update the price and photos of this property on my site (sending you the verified details now).',
      },
      {
        es: 'Cambia este párrafo de mi biografía por uno más claro y directo, y muéstrame cómo queda antes de publicarlo.',
        en: 'Rewrite this bio paragraph so it is clearer and more direct, and show me a preview before publishing.',
      },
    ],
    action: {
      label: { es: 'Ver catyerhard.com', en: 'Visit catyerhard.com' },
      href: WEBSITE_URL,
      external: true,
    },
  },
  {
    id: 'mapa-3d',
    icon: 'map',
    title: {
      es: 'Mi mapa 3D',
      en: 'My 3D Map',
    },
    tagline: {
      es: '15 zonas de San Pedro y tours de torres',
      en: '15 San Pedro zones & tower tours',
    },
    description: {
      es: 'Tus 15 zonas de San Pedro Garza García, recorridos de torres y departamentos, y fichas de propiedades listas para imprimir o compartir con clientes.',
      en: 'Your 15 zones of San Pedro Garza García, tower and apartment tours, and printable property fact sheets ready to share with clients.',
    },
    prompts: [
      {
        es: 'Ábreme el resumen de la zona 3 del mapa 3D y dime qué propiedades o torres están visibles ahí.',
        en: 'Show me the summary of Zone 3 on the 3D map and which towers or properties appear there.',
      },
      {
        es: 'Prepara una ficha imprimible limpia de este departamento para enviarla por WhatsApp a un cliente.',
        en: 'Prepare a clean printable fact sheet for this apartment so I can send it to a client on WhatsApp.',
      },
      {
        es: 'Necesito ajustar un nombre de calle o detalle de una torre en el mapa 3D; te mando la corrección por nota de voz.',
        en: 'I need to adjust a street name or tower detail on the 3D map; sending you the correction by voice note.',
      },
    ],
    action: {
      label: { es: 'Abrir mapa 3D', en: 'Open 3D Map' },
      href: MAP_3D_URL,
      external: true,
    },
  },
  {
    id: 'fabrica-contenido',
    icon: 'clapperboard',
    title: {
      es: 'Fábrica de contenido',
      en: 'Content Factory',
    },
    tagline: {
      es: 'Plan de 10 videos para YouTube',
      en: '10-video YouTube plan',
    },
    description: {
      es: 'Ideas, guiones en tu voz, opciones de títulos, miniaturas y descripciones para tu serie de YouTube — incluyendo tu plan actual de 10 videos sobre San Pedro y Monterrey.',
      en: 'Ideas, scripts in your voice, title options, thumbnails, and descriptions for your YouTube series — including your current 10-video plan on San Pedro and Monterrey.',
    },
    highlightCount: {
      es: '10 videos en el plan activo',
      en: '10 videos in active plan',
    },
    prompts: [
      {
        es: 'Revisemos juntas el Guion 01 (Costo de vida San Pedro 2027) una pregunta corta a la vez.',
        en: 'Let us review Script 01 (San Pedro 2027 Cost of Living) one short question at a time.',
      },
      {
        es: 'Dame 3 opciones de título y 3 ideas de miniatura limpia para el video de Ubícate en Monterrey.',
        en: 'Give me 3 title options and 3 clean thumbnail ideas for the Get Oriented in Monterrey video.',
      },
      {
        es: 'Ya tengo notas sobre colegios privados en San Pedro; te las dicto por nota de voz para actualizar el Guion 09.',
        en: 'I have notes on private schools in San Pedro; I will dictate them by voice note to update Script 09.',
      },
    ],
    action: {
      label: { es: 'Abrir fábrica de contenido', en: 'Open Content Factory' },
      view: 'factory',
    },
  },
  {
    id: 'redes-sociales',
    icon: 'share',
    title: {
      es: 'Redes sociales',
      en: 'Social Media',
    },
    tagline: {
      es: 'Referentes y borradores de publicaciones',
      en: 'Reference creators & post drafts',
    },
    description: {
      es: 'Investigación de referentes inmobiliarios y de ciudad (Mike Sherrard, Vane Monroe, Sandy Erhard y otros) y borradores de publicaciones adaptados a tu voz.',
      en: 'Research on real estate and city creators (Mike Sherrard, Vane Monroe, Sandy Erhard, and others) plus post drafts adapted to your own voice.',
    },
    prompts: [
      {
        es: 'Analiza este enlace de Mike Sherrard o Vane Monroe y dime qué estructura usa para enganchar al inicio.',
        en: 'Analyze this link from Mike Sherrard or Vane Monroe and tell me what structure they use to hook viewers early.',
      },
      {
        es: 'Saca 2 ideas de Reels o Shorts de mi guion de Ventajas de vivir en San Pedro, con texto grande y claro.',
        en: 'Pull 2 Reel or Short ideas from my Pros of Living in San Pedro script, with large, clear on-screen text.',
      },
      {
        es: 'Escríbeme un borrador de publicación para Instagram sobre una zona de San Pedro, sin palabras rebuscadas.',
        en: 'Write an Instagram post draft about a San Pedro neighborhood, keeping the wording warm and straightforward.',
      },
    ],
  },
  {
    id: 'investigacion-datos',
    icon: 'search',
    title: {
      es: 'Investigación y datos',
      en: 'Research & Data',
    },
    tagline: {
      es: 'Fuentes reales y etiqueta «por verificar»',
      en: 'Real sources & "to verify" labels',
    },
    description: {
      es: 'Fuentes públicas, cifras reales y notas de respaldo para tus videos. Nunca se inventa un precio, dato ni colegio: lo que falte confirmar queda marcado «por verificar».',
      en: 'Public sources, verified figures, and supporting notes for your videos. No price, stat, or school is ever invented: anything unconfirmed is marked "to verify".',
    },
    prompts: [
      {
        es: 'Investiga fuentes públicas recientes sobre costo de vida en Monterrey y dime qué queda por verificar conmigo.',
        en: 'Research recent public sources on Monterrey cost of living and tell me what remains to verify with me.',
      },
      {
        es: 'Muéstrame solo los puntos marcados «por verificar» del video que vamos a grabar esta semana.',
        en: 'Show me only the items marked "to verify" for the video we plan to film this week.',
      },
      {
        es: 'Prepara una hoja corta de fuentes para el video de Pros y contras de San Pedro.',
        en: 'Prepare a short source sheet for the Pros and Cons of San Pedro video.',
      },
    ],
  },
  {
    id: 'mi-asistente',
    icon: 'mic',
    title: {
      es: 'Mi asistente',
      en: 'My Assistant',
    },
    tagline: {
      es: 'Mensajes o notas de voz en español',
      en: 'Text messages or voice notes in Spanish',
    },
    description: {
      es: 'Pide cualquier cambio o consulta por mensaje de texto o nota de voz en español. Tu asistente avanza por su cuenta, te pregunta solo una cosa a la vez si hace falta y te avisa cuando algo está listo.',
      en: 'Ask for any update or question by text or voice note in Spanish. Your assistant handles the groundwork, asks one clear question at a time if needed, and notifies you when it is ready.',
    },
    prompts: [
      {
        es: '¿Qué está listo para que revise hoy? Dime solo una cosa a la vez.',
        en: 'What is ready for me to review today? Tell me just one thing at a time.',
      },
      {
        es: 'Te mando una nota de voz con tres correcciones rápidas; confírmame qué entendiste antes de cambiar nada.',
        en: 'Sending you a voice note with three quick edits; confirm what you understood before changing anything.',
      },
      {
        es: 'Avísame cuando el cambio quede publicado y mándame el enlace directo para verlo desde mi celular.',
        en: 'Let me know once the update is live and send me the direct link to view it on my phone.',
      },
    ],
  },
];

export const YOUTUBE_PLAN: PlanVideo[] = [
  {
    id: 'video-01',
    number: '01',
    title: {
      es: 'Costo de vida San Pedro 2027 / ¿San Pedro Inaccesible?',
      en: 'San Pedro 2027 Cost of Living / Is San Pedro Out of Reach?',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'review_ready',
    verifyNote: {
      es: 'Fuentes públicas base reunidas · Cifras locales finales 2027: por verificar con Caty',
      en: 'Base public sources gathered · Final 2027 local figures: to verify with Caty',
    },
    reviewPrompt: {
      es: 'Revisemos el video 01 (Costo de vida San Pedro 2027 / San Pedro Inaccesible) una pregunta corta a la vez.',
      en: 'Let us review video 01 (San Pedro 2027 Cost of Living) one short question at a time.',
    },
  },
  {
    id: 'video-02',
    number: '02',
    title: {
      es: 'Desventajas Monterrey',
      en: 'Cons of Living in Monterrey',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion en voz de Caty · Ejemplos y cifras 2027: por verificar',
      en: 'Script draft in Caty’s voice · 2027 examples and figures: to verify',
    },
    reviewPrompt: {
      es: 'Muéstrame el borrador y los puntos por verificar del video 02 (Desventajas Monterrey).',
      en: 'Show me the draft and items to verify for video 02 (Cons of Living in Monterrey).',
    },
  },
  {
    id: 'video-03',
    number: '03',
    title: {
      es: 'Ventajas Monterrey',
      en: 'Pros of Living in Monterrey',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion independiente · Datos actualizados 2027: por verificar',
      en: 'Standalone script draft · Updated 2027 data: to verify',
    },
    reviewPrompt: {
      es: 'Revisemos el video 03 (Ventajas Monterrey) y sus opciones de título y miniatura.',
      en: 'Let us review video 03 (Pros of Living in Monterrey) and its title and thumbnail options.',
    },
  },
  {
    id: 'video-04',
    number: '04',
    title: {
      es: 'Desventajas San Pedro',
      en: 'Cons of Living in San Pedro',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion limpio a marca Caty Erhard · Datos 2027: por verificar',
      en: 'Script draft aligned to Caty Erhard brand · 2027 details: to verify',
    },
    reviewPrompt: {
      es: 'Quiero revisar el enfoque y el guion del video 04 (Desventajas San Pedro).',
      en: 'I want to review the angle and script for video 04 (Cons of Living in San Pedro).',
    },
  },
  {
    id: 'video-05',
    number: '05',
    title: {
      es: 'Ventajas San Pedro',
      en: 'Pros of Living in San Pedro',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion listo · Detalles y cifras locales: por verificar',
      en: 'Script draft ready · Local details and figures: to verify',
    },
    reviewPrompt: {
      es: 'Revisemos el borrador del video 05 (Ventajas San Pedro) y dime qué datos quedan por verificar.',
      en: 'Let us review the draft for video 05 (Pros of Living in San Pedro) and see what is still to verify.',
    },
  },
  {
    id: 'video-06',
    number: '06',
    title: {
      es: 'Ubícate en Monterrey',
      en: 'Get Oriented in Monterrey',
    },
    format: {
      es: 'Video largo 16:9 con mapa + Shorts puente',
      en: 'Long-form 16:9 with map + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Guion v2 con recorrido de zonas · Referencias y traslados: por verificar',
      en: 'v2 script with area walkthrough · References and commute notes: to verify',
    },
    reviewPrompt: {
      es: 'Revisemos el video 06 (Ubícate en Monterrey) y cómo se va a ver el mapa en pantalla.',
      en: 'Let us review video 06 (Get Oriented in Monterrey) and how the map will appear on screen.',
    },
  },
  {
    id: 'video-07',
    number: '07',
    title: {
      es: 'Pros y contras Monterrey',
      en: 'Pros and Cons of Monterrey',
    },
    format: {
      es: 'Video largo 16:9 balanceado',
      en: 'Balanced long-form 16:9',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion balanceado · Datos de contexto 2027: por verificar',
      en: 'Balanced script draft · 2027 context data: to verify',
    },
    reviewPrompt: {
      es: 'Muéstrame el resumen del video 07 (Pros y contras Monterrey) para revisar los puntos principales.',
      en: 'Show me the summary of video 07 (Pros and Cons of Monterrey) to review the main points.',
    },
  },
  {
    id: 'video-08',
    number: '08',
    title: {
      es: 'Pros y contras San Pedro',
      en: 'Pros and Cons of San Pedro',
    },
    format: {
      es: 'Video largo 16:9 balanceado',
      en: 'Balanced long-form 16:9',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion en tono directo · Datos 2027: por verificar',
      en: 'Script draft in candid tone · 2027 details: to verify',
    },
    reviewPrompt: {
      es: 'Revisemos el video 08 (Pros y contras San Pedro) y sus 3 ideas de miniatura.',
      en: 'Let us review video 08 (Pros and Cons of San Pedro) and its 3 thumbnail ideas.',
    },
  },
  {
    id: 'video-09',
    number: '09',
    title: {
      es: 'Colegios privados San Pedro',
      en: 'Private Schools in San Pedro',
    },
    format: {
      es: 'Guía 16:9 con mapa de zonas',
      en: '16:9 guide with zone map',
    },
    stage: 'outline_ready',
    verifyNote: {
      es: 'Esqueleto listo · Lista de colegios, ubicaciones, perfiles y colegiaturas: por verificar con Caty',
      en: 'Outline ready · School list, locations, profiles, and tuition: to verify with Caty',
    },
    reviewPrompt: {
      es: 'Estoy lista para dictarte los datos reales de colegios privados en San Pedro para llenar el Guion 09.',
      en: 'I am ready to dictate the real private school details in San Pedro to fill in Script 09.',
    },
  },
  {
    id: 'video-10',
    number: '10',
    title: {
      es: 'Costo de vida Monterrey 2027',
      en: 'Monterrey 2027 Cost of Living',
    },
    format: {
      es: 'Video largo 16:9 + Shorts puente',
      en: 'Long-form 16:9 + Bridge Shorts',
    },
    stage: 'script_draft',
    verifyNote: {
      es: 'Borrador de guion listo · Rangos de renta, compra y gastos 2027: por verificar',
      en: 'Script draft ready · 2027 rent, purchase, and living expense ranges: to verify',
    },
    reviewPrompt: {
      es: 'Revisemos el video 10 (Costo de vida Monterrey 2027) y los rangos que están por verificar.',
      en: 'Let us review video 10 (Monterrey 2027 Cost of Living) and the ranges marked to verify.',
    },
  },
];

export const IDEA_PIPELINE: PipelineStage[] = [
  {
    step: '01',
    title: {
      es: 'Idea o nota de voz',
      en: 'Idea or voice note',
    },
    summary: {
      es: 'Envías un tema, una duda frecuente de clientes o un enlace de referencia por mensaje o nota de voz en español.',
      en: 'Send a topic, a frequent client question, or a reference link by text or voice note.',
    },
    ownerNote: {
      es: 'Entrada rápida · Sin formatos largos',
      en: 'Quick intake · No long forms',
    },
  },
  {
    step: '02',
    title: {
      es: 'Investigación y fuentes',
      en: 'Research & sources',
    },
    summary: {
      es: 'Tu asistente revisa fuentes públicas reales y referentes del sector. Todo dato no confirmado queda etiquetado «por verificar».',
      en: 'Your assistant checks real public sources and industry references. Anything unconfirmed is tagged "to verify".',
    },
    ownerNote: {
      es: 'Cero cifras inventadas',
      en: 'Zero invented figures',
    },
  },
  {
    step: '03',
    title: {
      es: 'Borrador y empaque',
      en: 'Draft & packaging',
    },
    summary: {
      es: 'Se redacta el guion en tu voz junto con 3 opciones de título, 3 ideas de miniatura limpia y notas de mapa 3D o B-roll propio.',
      en: 'We draft the script in your voice alongside 3 title options, 3 clean thumbnail ideas, and 3D map or own B-roll cues.',
    },
    ownerNote: {
      es: 'Voz de Caty · Paleta y tipografía oficial',
      en: 'Caty’s voice · Official palette & type',
    },
  },
  {
    step: '04',
    title: {
      es: 'Revisión uno a la vez',
      en: 'One-at-a-time review',
    },
    summary: {
      es: 'Revisas primero el guion y después el video terminado antes de publicar. Nada sale al aire sin tu visto bueno.',
      en: 'You approve the script first and then the finished video before publishing. Nothing goes live without your sign-off.',
    },
    ownerNote: {
      es: 'Aprobación 100 % tuya',
      en: '100% owner-approved',
    },
  },
  {
    step: '05',
    title: {
      es: 'Publicación y piezas cortas',
      en: 'Publishing & short cutdowns',
    },
    summary: {
      es: 'Se publica el video largo en YouTube con capítulos, descripción y enlace al mapa 3D, más cortes verticales para Shorts y Reels.',
      en: 'Publish the long-form YouTube video with chapters, description, and 3D map link, plus vertical cutdowns for Shorts and Reels.',
    },
    ownerNote: {
      es: 'YouTube + Shorts + Instagram',
      en: 'YouTube + Shorts + Instagram',
    },
  },
];

export const SCRIPT_STEPS: ScriptStep[] = [
  {
    step: '1',
    title: {
      es: 'Gancho claro en los primeros segundos',
      en: 'Clear hook in the opening seconds',
    },
    detail: {
      es: 'Entra directo al problema real o a la pregunta que busca tu audiencia — sin introducciones largas ni pedir suscripción antes de dar valor.',
      en: 'Open straight on the real question your viewer searched for — no long intros or subscribe asks before delivering value.',
    },
  },
  {
    step: '2',
    title: {
      es: 'Contexto en el mapa (15 zonas y 38 calles)',
      en: 'Map context (15 zones & 38 streets)',
    },
    detail: {
      es: 'Ubica a quien ve el video usando tu mapa 3D de San Pedro y tu clasificación propia de 15 zonas y 38 calles, siempre con tu crédito.',
      en: 'Orient viewers using your 3D San Pedro map and your own classification of 15 zones and 38 streets, always properly credited.',
    },
  },
  {
    step: '3',
    title: {
      es: 'Desarrollo honesto en voz de Caty',
      en: 'Candid walkthrough in Caty’s voice',
    },
    detail: {
      es: 'Tuteo cercano, tono sobrio y práctico de alguien que conoce San Pedro de toda la vida. Cero frases infladas ni palabras prohibidas.',
      en: 'Warm, direct, grounded tone from a lifelong San Pedro advisor. Zero hype or banned clichés.',
    },
  },
  {
    step: '4',
    title: {
      es: 'Datos con fuente o marcados «por verificar»',
      en: 'Sourced facts or marked "to verify"',
    },
    detail: {
      es: 'Nunca se completan precios, colegios o distancias a ojo. Si falta confirmar un número, se deja visible como «por verificar» hasta validarlo contigo.',
      en: 'Never guess prices, schools, or distances. If a number is unconfirmed, leave it visibly marked "to verify" until validated with you.',
    },
  },
  {
    step: '5',
    title: {
      es: 'Apoyo visual sincronizado (Prueba de Pausa)',
      en: 'Synced visuals (Key-Line Pause Test)',
    },
    detail: {
      es: 'Al pausar en cada frase clave debe verse apoyo visual útil: mapa 3D, texto grande en Montserrat o toma propia — nunca B-roll de otros canales.',
      en: 'Pausing on any key line should show helpful visual context: 3D map, large Montserrat labels, or own footage — never other channels’ B-roll.',
    },
  },
  {
    step: '6',
    title: {
      es: 'Cierre que abre conversación',
      en: 'Conversation-starting close',
    },
    detail: {
      es: 'Termina con una pregunta natural que invite a comentar y con el enlace limpio hacia tu mapa 3D o el siguiente video de la serie.',
      en: 'Close with a genuine question that invites comments and a clean pointer to your 3D map or the next video in the series.',
    },
  },
];

export const BRAND_VOICE_RULES: LocalizedText[] = [
  {
    es: 'Tipografía Montserrat grande y legible en títulos, subtítulos y tarjetas.',
    en: 'Large, readable Montserrat typography on titles, captions, and cards.',
  },
  {
    es: 'Paleta oficial: Azul Tinta (#1F2A44), Hueso (#F7F3EC), Lino (#E6D9C6), Carbón (#2E2A27) y detalles finos Champaña (#A88B5C).',
    en: 'Official palette: Ink Navy (#1F2A44), Ivory (#F7F3EC), Linen (#E6D9C6), Charcoal (#2E2A27), and fine Champagne (#A88B5C) hairlines.',
  },
  {
    es: 'Cero cifras, colegios o precios inventados: todo lo no confirmado lleva la etiqueta «por verificar».',
    en: 'Zero invented figures, schools, or prices: anything unconfirmed carries the "to verify" label.',
  },
  {
    es: 'Material 100 % propio o con licencia: nunca usar tomas ni música de otros canales.',
    en: '100% own or licensed footage and music: never reuse clips from other channels.',
  },
  {
    es: 'Evitar clichés inmobiliarios y palabras fuera de marca en títulos y miniaturas.',
    en: 'Avoid real-estate clichés and off-brand buzzwords in titles and thumbnails.',
  },
  {
    es: 'Nada se publica automáticamente: cada guion y video pasa por tu aprobación final.',
    en: 'Nothing auto-publishes: every script and finished video waits for your final approval.',
  },
];

export const PACKAGING_CHECKLIST: ChecklistItem[] = [
  {
    id: 'three-titles',
    label: {
      es: 'Hay 3 opciones de título claras y pensadas para búsqueda real',
      en: '3 clear, search-friendly title options are prepared',
    },
    helper: {
      es: 'Que digan exactamente qué va a aprender quien busca San Pedro o Monterrey, sin exagerar.',
      en: 'State clearly what someone searching San Pedro or Monterrey will learn, without hype.',
    },
  },
  {
    id: 'short-thumb-text',
    label: {
      es: 'La miniatura usa de 3 a 5 palabras grandes en Montserrat',
      en: 'Thumbnail uses 3 to 5 large words in Montserrat',
    },
    helper: {
      es: 'Fácil de leer en la pantalla pequeña de un celular sin acercar la imagen.',
      en: 'Easy to read on a small phone screen without zooming in.',
    },
  },
  {
    id: 'brand-palette',
    label: {
      es: 'Colores y contraste fieles a la marca Caty Erhard',
      en: 'Colors and contrast match the Caty Erhard brand',
    },
    helper: {
      es: 'Azul Tinta, Hueso, Lino y Carbón con alto contraste; sin negro con dorado ni tonos naranja.',
      en: 'Ink Navy, Ivory, Linen, and Charcoal with high contrast; no black-and-gold or orange.',
    },
  },
  {
    id: 'real-visuals',
    label: {
      es: 'Foto real propia o captura de tu mapa 3D',
      en: 'Real own photo or capture from your 3D map',
    },
    helper: {
      es: 'Sin imágenes artificiales ni capturas tomadas de otros creadores.',
      en: 'No fake imagery and no clips taken from other creators.',
    },
  },
  {
    id: 'no-unverified-claims',
    label: {
      es: 'Todos los datos del video están verificados (o claramente pendientes antes de grabar)',
      en: 'Every figure in the video is verified (or clearly resolved before filming)',
    },
    helper: {
      es: 'Ningún número, colegio o precio sale a cámara sin respaldo real.',
      en: 'No number, school, or price goes on camera without real verification.',
    },
  },
  {
    id: 'pause-test',
    label: {
      es: 'Prueba de Pausa aprobada en los primeros segundos y puntos clave',
      en: 'Key-Line Pause Test passed on the opening seconds and key lines',
    },
    helper: {
      es: 'Cada frase importante tiene apoyo visual en pantalla (mapa, letrero de calle o toma propia).',
      en: 'Every key line has on-screen visual support (map, street label, or own footage).',
    },
  },
];

export const PLATFORM_CHECKLISTS: PlatformGuide[] = [
  {
    id: 'youtube-long',
    name: {
      es: 'YouTube · Video largo',
      en: 'YouTube · Long-form Video',
    },
    aspect: {
      es: 'Horizontal 16:9',
      en: 'Horizontal 16:9',
    },
    checks: [
      {
        es: 'Título ganador y miniatura legible en celular aprobados por Caty.',
        en: 'Winning title and mobile-readable thumbnail approved by Caty.',
      },
      {
        es: 'Capítulos con marcas de tiempo para que quien busca una zona llegue rápido.',
        en: 'Timestamp chapters so viewers looking for a specific area jump straight to it.',
      },
      {
        es: 'Descripción con enlace directo al mapa 3D y crédito de las 15 zonas y 38 calles.',
        en: 'Description with direct link to the 3D map and credit for the 15 zones and 38 streets.',
      },
      {
        es: 'Datos públicos de contacto actualizados (revisar si algo está por verificar).',
        en: 'Public contact details up to date (check if anything is marked to verify).',
      },
    ],
  },
  {
    id: 'shorts-reels',
    name: {
      es: 'YouTube Shorts y Reels',
      en: 'YouTube Shorts & Reels',
    },
    aspect: {
      es: 'Vertical 9:16',
      en: 'Vertical 9:16',
    },
    checks: [
      {
        es: 'Gancho visual claro en los primeros 3 segundos antes de revelar el dato principal.',
        en: 'Clear visual hook in the first 3 seconds before revealing the main point.',
      },
      {
        es: 'Subtítulos grandes en pantalla para quien ve el video sin sonido.',
        en: 'Large on-screen captions for viewers watching on mute.',
      },
      {
        es: 'Versión limpia sin marcas de agua cruzadas entre plataformas.',
        en: 'Clean export with no cross-platform watermarks.',
      },
      {
        es: 'Ritmo cómodo y legible, sin cortes acelerados que cansen la vista.',
        en: 'Comfortable, readable pacing with no frantic jump cuts.',
      },
    ],
  },
  {
    id: 'instagram-posts',
    name: {
      es: 'Instagram · Carruseles y publicaciones',
      en: 'Instagram · Carousels & Posts',
    },
    aspect: {
      es: 'Vertical 3:4',
      en: 'Vertical 3:4',
    },
    checks: [
      {
        es: 'Primera lámina con una sola idea clara que invite a deslizar.',
        en: 'First slide holds one clear idea that invites a swipe.',
      },
      {
        es: 'Mismo estilo en todas las láminas: tipografía Montserrat y paleta Caty Erhard.',
        en: 'Consistent styling across slides: Montserrat type and Caty Erhard palette.',
      },
      {
        es: 'Texto acompañante breve y cálido, cerrando con una pregunta real para comentarios.',
        en: 'Warm, concise caption closing with a genuine question for comments.',
      },
      {
        es: 'Todo dato o precio revisado previamente — nunca cifras aproximadas sin confirmar.',
        en: 'Every figure or price verified beforehand — never unconfirmed estimates.',
      },
    ],
  },
];

export const REFERENCE_CREATORS: ReferenceCreator[] = [
  {
    name: { es: 'Mike Sherrard', en: 'Mike Sherrard' },
    focus: {
      es: 'Referente inmobiliario · Por estudiar a detalle (por verificar)',
      en: 'Real estate creator · Queued for full study (to verify)',
    },
    whatWeStudy: {
      es: 'En cola de revisión: estructura de videos de YouTube, títulos orientados a búsqueda y ganchos iniciales adaptables a tu voz (notas por verificar).',
      en: 'Queued for review: YouTube video structure, search-driven titles, and opening hooks adaptable to your voice (notes to verify).',
    },
  },
  {
    name: { es: 'Vane Monroe', en: 'Vane Monroe' },
    focus: {
      es: 'Referente inmobiliario · Por estudiar a detalle (por verificar)',
      en: 'Real estate creator · Queued for full study (to verify)',
    },
    whatWeStudy: {
      es: 'En cola de revisión: ritmo frente a cámara, presentación de zonas y formatos cortos que complementan YouTube (notas por verificar).',
      en: 'Queued for review: on-camera pacing, area walkthroughs, and short-form clips supporting YouTube (notes to verify).',
    },
  },
  {
    name: { es: 'Sandy Erhard', en: 'Sandy Erhard' },
    focus: {
      es: 'Guías locales de ciudad («Vivir en...») · Estudio inicial listo',
      en: 'Local city guides ("Living in...") · Initial study ready',
    },
    whatWeStudy: {
      es: 'Arranque directo en los primeros segundos, enfoque práctico para familias y uso de mapas para ubicar a la audiencia.',
      en: 'Direct opening hook, practical family focus, and map visuals to orient viewers.',
    },
  },
  {
    name: {
      es: 'Otros referentes (por sumar)',
      en: 'Other creators (to add)',
    },
    focus: {
      es: 'Espacio abierto para nuevos canales que envíes',
      en: 'Open slot for new channels you share',
    },
    whatWeStudy: {
      es: 'Cada vez que mandes un enlace por mensaje, tu asistente estudia qué funciona y propone cómo adaptarlo a tu voz (lista ampliable · por verificar contigo).',
      en: 'Whenever you send a link, your assistant studies what works and proposes how to adapt it to your voice (expandable list · to verify with you).',
    },
  },
];
