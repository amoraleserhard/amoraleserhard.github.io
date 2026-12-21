import { useCallback, useEffect, useState } from 'react';
import { ContentFactoryView } from './components/ContentFactoryView';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { type Lang, UI_COPY, type ViewId } from './data/dashboardData';

function viewFromHash(): ViewId {
  const hash = window.location.hash.toLowerCase();
  if (hash.includes('fabrica-de-contenido') || hash.includes('content-factory')) {
    return 'factory';
  }
  return 'home';
}

export function App() {
  const [lang, setLang] = useState<Lang>('es');
  const [view, setView] = useState<ViewId>(viewFromHash);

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
      view === 'factory'
        ? UI_COPY.docTitleFactory[lang]
        : UI_COPY.docTitleHome[lang];
  }, [lang, view]);

  const navigate = useCallback((nextView: ViewId) => {
    const targetHash = nextView === 'factory' ? '#/fabrica-de-contenido' : '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3EC] text-[#2E2A27]">
      <Header
        lang={lang}
        onChangeLang={setLang}
        view={view}
        onNavigate={navigate}
      />

      <main className="flex-1">
        {view === 'factory' ? (
          <ContentFactoryView lang={lang} onBack={() => navigate('home')} />
        ) : (
          <HomeView lang={lang} onNavigate={navigate} />
        )}
      </main>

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
