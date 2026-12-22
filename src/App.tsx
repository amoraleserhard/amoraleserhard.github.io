import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AdsView } from './components/AdsView';
import { AgendaView } from './components/AgendaView';
import { ContentFactoryView } from './components/ContentFactoryView';
import { CrmView } from './components/CrmView';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { ScriptViewerModal } from './components/ScriptViewerModal';
import { TodosView } from './components/TodosView';
import {
  type Lang,
  UI_COPY,
  type ViewId,
  YOUTUBE_PLAN,
} from './data/dashboardData';

const FactoryFloor3D = lazy(() => import('./components/FactoryFloor3D'));

function viewFromHash(): ViewId {
  const hash = window.location.hash.toLowerCase();
  if (hash.includes('crm') || hash.includes('contactos') || hash.includes('propiedades')) {
    return 'crm';
  }
  if (hash.includes('anuncios') || hash === '#/ads' || hash.startsWith('#/ads/')) {
    return 'ads';
  }
  if (hash.includes('pendientes') || hash.includes('todos') || hash.includes('to-do')) {
    return 'todos';
  }
  if (hash.includes('agenda') || hash.includes('calendario') || hash.includes('calendar')) {
    return 'agenda';
  }
  if (hash.includes('piso-3d') || hash.includes('3d-floor')) {
    return 'floor3d';
  }
  if (hash.includes('fabrica-de-contenido') || hash.includes('content-factory')) {
    return 'factory';
  }
  return 'home';
}

function hashForView(view: ViewId): string {
  if (view === 'crm') return '#/crm';
  if (view === 'ads') return '#/anuncios';
  if (view === 'todos') return '#/pendientes';
  if (view === 'agenda') return '#/agenda';
  if (view === 'floor3d') return '#/fabrica-de-contenido/piso-3d';
  if (view === 'factory') return '#/fabrica-de-contenido';
  return '#/';
}

export function App() {
  const [lang, setLang] = useState<Lang>('es');
  const [view, setView] = useState<ViewId>(viewFromHash);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      setView(viewFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'es' ? 'es-MX' : 'en';
    document.title =
      view === 'crm'
        ? UI_COPY.docTitleCrm[lang]
        : view === 'ads'
          ? UI_COPY.docTitleAds[lang]
          : view === 'todos'
          ? UI_COPY.docTitleTodos[lang]
        : view === 'agenda'
          ? UI_COPY.docTitleAgenda[lang]
          : view === 'floor3d'
            ? UI_COPY.docTitleFloor3D[lang]
            : view === 'factory'
              ? UI_COPY.docTitleFactory[lang]
              : UI_COPY.docTitleHome[lang];
  }, [lang, view]);

  const navigate = useCallback((nextView: ViewId) => {
    const targetHash = hashForView(nextView);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const activeVideo = activeScriptId
    ? YOUTUBE_PLAN.find((v) => v.id === activeScriptId) ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3EC] text-[#2E2A27]">
      <Header
        lang={lang}
        onChangeLang={setLang}
        view={view}
        onNavigate={navigate}
      />

      <main className={`flex-1 ${activeVideo ? 'no-print' : ''}`}>
        {view === 'crm' ? (
          <CrmView lang={lang} onBack={() => navigate('home')} />
        ) : view === 'ads' ? (
          <AdsView lang={lang} onBack={() => navigate('home')} />
        ) : view === 'todos' ? (
          <TodosView
            lang={lang}
            onBack={() => navigate('home')}
            onOpenScript={setActiveScriptId}
          />
        ) : view === 'agenda' ? (
          <AgendaView
            lang={lang}
            onBack={() => navigate('home')}
            onOpenScript={setActiveScriptId}
          />
        ) : view === 'floor3d' ? (
          <Suspense
            fallback={
              <div className="mx-auto max-w-6xl px-4 py-16 text-center text-base font-semibold text-[#5C5752]">
                {lang === 'es'
                  ? 'Cargando el piso 3D interactivo…'
                  : 'Loading the interactive 3D floor…'}
              </div>
            }
          >
            <FactoryFloor3D
              lang={lang}
              onBackToFactory={() => navigate('factory')}
              onOpenScript={setActiveScriptId}
            />
          </Suspense>
        ) : view === 'factory' ? (
          <ContentFactoryView
            lang={lang}
            onBack={() => navigate('home')}
            onOpenFloor3D={() => navigate('floor3d')}
            onOpenScript={setActiveScriptId}
          />
        ) : (
          <HomeView lang={lang} onNavigate={navigate} />
        )}
      </main>

      {activeVideo && (
        <ScriptViewerModal
          video={activeVideo}
          lang={lang}
          onClose={() => setActiveScriptId(null)}
        />
      )}

      <footer className="mt-16 border-t border-[#1F2A44]/12 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#1F2A44]">
              {UI_COPY.footerLine[lang]}
            </p>
            <p className="text-sm text-[#5C5752]">
              {UI_COPY.footerNote[lang]}
            </p>
          </div>
          <img
            src="./assets/brand/caty-logo-on-light.png"
            alt="Caty Erhard"
            className="h-8 w-auto object-contain opacity-90"
          />
        </div>
      </footer>
    </div>
  );
}

export default App;
