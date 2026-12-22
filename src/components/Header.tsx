import {
  ArrowUpRight,
  Calendar,
  Clapperboard,
  LayoutGrid,
  ListChecks,
  Megaphone,
  Users,
} from 'lucide-react';
import { type Lang, MAP_3D_URL, UI_COPY, type ViewId } from '../data/dashboardData';

interface HeaderProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  view: ViewId;
  onNavigate: (view: ViewId) => void;
}

export function Header({ lang, onChangeLang, view, onNavigate }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#1F2A44] text-[#F7F3EC] shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 rounded-lg py-1 text-left hover:opacity-90"
        >
          <img
            src="./assets/brand/caty-logo-on-dark.png"
            alt="Caty Erhard"
            className="h-9 w-auto object-contain sm:h-10"
          />
          <span className="sr-only">{UI_COPY.brandName}</span>
        </button>

        <nav
          aria-label={lang === 'es' ? 'Navegación principal' : 'Main navigation'}
          className="order-3 flex w-full flex-wrap items-center gap-2 border-t border-white/12 pt-2.5 lg:order-2 lg:w-auto lg:flex-nowrap lg:border-t-0 lg:pt-0"
        >
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-current={view === 'home' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'home'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navHome[lang]}</span>
          </button>

          <button
            type="button"
            data-testid="nav-crm-btn"
            onClick={() => onNavigate('crm')}
            aria-current={view === 'crm' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'crm'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navCrm[lang]}</span>
          </button>

          <button
            type="button"
            data-testid="nav-agenda-btn"
            onClick={() => onNavigate('agenda')}
            aria-current={view === 'agenda' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'agenda'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navAgenda[lang]}</span>
          </button>

          <button
            type="button"
            data-testid="nav-todos-btn"
            onClick={() => onNavigate('todos')}
            aria-current={view === 'todos' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'todos'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navTodos[lang]}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('factory')}
            aria-current={view === 'factory' || view === 'floor3d' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'factory' || view === 'floor3d'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <Clapperboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navFactory[lang]}</span>
          </button>

          <button
            type="button"
            data-testid="nav-ads-btn"
            onClick={() => onNavigate('ads')}
            aria-current={view === 'ads' ? 'page' : undefined}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold sm:flex-initial sm:px-4 ${
              view === 'ads'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{UI_COPY.navAds[lang]}</span>
          </button>

          <a
            href={MAP_3D_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden min-h-[42px] items-center gap-1.5 rounded-full border border-[#A88B5C]/65 bg-white/8 px-4 py-2 text-sm font-semibold text-[#F7F3EC] hover:bg-white/16 md:inline-flex"
          >
            <span>{UI_COPY.navMapShort[lang]}</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </nav>

        <div
          role="group"
          aria-label={lang === 'es' ? 'Selector de idioma' : 'Language selector'}
          className="order-2 inline-flex items-center rounded-full border border-white/20 bg-white/8 p-1 sm:order-3"
        >
          <button
            type="button"
            onClick={() => onChangeLang('es')}
            aria-pressed={lang === 'es'}
            className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-bold tracking-wider ${
              lang === 'es'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            ES
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            aria-pressed={lang === 'en'}
            className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-bold tracking-wider ${
              lang === 'en'
                ? 'bg-[#F7F3EC] text-[#1F2A44]'
                : 'text-[#F7F3EC] hover:bg-white/10'
            }`}
          >
            EN
          </button>
        </div>
      </div>
    </header>
  );
}
