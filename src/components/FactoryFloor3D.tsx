import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Compass,
  Eye,
  FileText,
  List,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { Lang } from '../data/dashboardData';
import {
  type CatyFloorSceneHandle,
  createCatyFloorScene,
} from '../lib/catyFloorScene';
import type {
  ContentFactoryState,
  FloorSelection,
  FloorStationId,
} from '../types/factoryFloor';
import { CopyPromptButton } from './CopyPromptButton';

interface FactoryFloor3DProps {
  lang: Lang;
  onBackToFactory: () => void;
  onOpenScript: (videoId: string) => void;
}

const FLOOR_COPY = {
  back: {
    es: 'Volver a Fábrica de contenido',
    en: 'Back to Content Factory',
  },
  title: {
    es: 'Piso 3D · Fábrica de contenido',
    en: '3D Floor · Content Factory',
  },
  subtitle: {
    es: 'Estudio interactivo con tus 5 estaciones y tu plan real de 10 videos. Arrastra para rotar y toca cualquier estación o tarjeta.',
    en: 'Interactive studio with your 5 stations and real 10-video plan. Drag to orbit and tap any station or card.',
  },
  readonlyRibbon: {
    es: 'Solo lectura · Plan real de 10 videos · Todo dato pendiente aparece marcado «por verificar»',
    en: 'Read-only · Real 10-video plan · Unconfirmed figures are labelled "to verify"',
  },
  overview: {
    es: 'Vista general',
    en: 'Overview',
  },
  listView: {
    es: 'Vista lista',
    en: 'List view',
  },
  floor3D: {
    es: 'Vista 3D',
    en: '3D view',
  },
  motionOn: {
    es: 'Movimiento: Sí',
    en: 'Motion: On',
  },
  motionOff: {
    es: 'Movimiento: Pausa',
    en: 'Motion: Paused',
  },
  stationsHeading: {
    es: 'Estaciones (1–5)',
    en: 'Stations (1–5)',
  },
  videosHeading: {
    es: 'Plan real de 10 videos',
    en: 'Real 10-Video Plan',
  },
  verifyBadge: {
    es: 'Por verificar',
    en: 'To verify',
  },
  loadingState: {
    es: 'Cargando el estudio 3D y el estado del plan…',
    en: 'Loading the 3D studio and plan state…',
  },
  errorState: {
    es: 'No se pudo cargar el archivo de estado del plan.',
    en: 'Could not load the plan state file.',
  },
  webglFallback: {
    es: 'Tu navegador no activó WebGL en este momento; aquí tienes la vista en lista con todas las estaciones y tarjetas.',
    en: 'WebGL is unavailable right now; here is the accessible list view with every station and card.',
  },
  stationCountLabel: {
    es: 'videos',
    en: 'videos',
  },
  inspectorStation: {
    es: 'Estación del estudio',
    en: 'Studio station',
  },
  inspectorVideo: {
    es: 'Tarjeta de video',
    en: 'Video card',
  },
  inspectorStatus: {
    es: 'Estado actual',
    en: 'Current status',
  },
  inspectorVerify: {
    es: 'Verificación',
    en: 'Verification',
  },
  inspectorNext: {
    es: 'Siguiente paso',
    en: 'Next step',
  },
  inspectorItemsHere: {
    es: 'Videos en esta estación',
    en: 'Videos at this station',
  },
  copyPromptBtn: {
    es: 'Copiar mensaje para revisar este video',
    en: 'Copy prompt to review this video',
  },
  openScriptBtn: {
    es: 'Ver guion completo (Word)',
    en: 'Read full script (Word view)',
  },
  closeInspector: {
    es: 'Cerrar detalle',
    en: 'Close details',
  },
  orbitHint: {
    es: 'Arrastra para rotar · Toca una estación o tarjeta · Teclas 1–5 o 0',
    en: 'Drag to orbit · Tap a station or card · Keys 1–5 or 0',
  },
} as const;

export function FactoryFloor3D({
  lang,
  onBackToFactory,
  onOpenScript,
}: FactoryFloor3DProps) {
  const [floorState, setFloorState] = useState<ContentFactoryState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selection, setSelection] = useState<FloorSelection>(null);
  const [listView, setListView] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [sceneReady, setSceneReady] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const sceneHandleRef = useRef<CatyFloorSceneHandle | null>(null);

  // Load committed static JSON state file
  useEffect(() => {
    let active = true;
    fetch('./data/content-factory-state.json', { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ContentFactoryState>;
      })
      .then((json) => {
        if (!active) return;
        setFloorState(json);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Load error');
      });
    return () => {
      active = false;
    };
  }, []);

  // Mount Three.js scene once state is loaded and 3D view is active
  useEffect(() => {
    if (!floorState || listView || webglFailed) return;
    const container = stageRef.current;
    if (!container) return;

    let handle: CatyFloorSceneHandle | null = null;
    try {
      handle = createCatyFloorScene({
        container,
        state: floorState,
        lang,
        reducedMotion,
        onSelect: (next) => setSelection(next),
        onContextLost: () => {
          setWebglFailed(true);
          setListView(true);
        },
      });
      sceneHandleRef.current = handle;
      setSceneReady(true);
    } catch {
      setWebglFailed(true);
      setListView(true);
    }

    return () => {
      setSceneReady(false);
      sceneHandleRef.current = null;
      handle?.dispose();
    };
    // Intentionally mount/unmount only on state load or view mode switch;
    // lang, selection, and reducedMotion update imperatively below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floorState, listView, webglFailed]);

  useEffect(() => {
    sceneHandleRef.current?.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    sceneHandleRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    sceneHandleRef.current?.setSelection(selection);
  }, [selection]);

  const handleSelectStation = useCallback((stationId: FloorStationId) => {
    setSelection({ kind: 'station', id: stationId });
    sceneHandleRef.current?.focusStation(stationId);
  }, []);

  const handleSelectItem = useCallback((itemId: string) => {
    setSelection({ kind: 'item', id: itemId });
    sceneHandleRef.current?.focusItem(itemId);
  }, []);

  const handleOverview = useCallback(() => {
    setSelection(null);
    sceneHandleRef.current?.focusOverview();
  }, []);

  // Keyboard shortcuts 1-5, 0 / Escape
  useEffect(() => {
    if (!floorState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '0' || e.key === 'Escape') {
        handleOverview();
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= 5) {
        const st = floorState.stations.find((s) => s.num === num);
        if (st) handleSelectStation(st.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [floorState, handleOverview, handleSelectStation]);

  const selectedStation =
    selection?.kind === 'station' && floorState
      ? floorState.stations.find((s) => s.id === selection.id) ?? null
      : null;

  const selectedItem =
    selection?.kind === 'item' && floorState
      ? floorState.items.find((i) => i.id === selection.id) ?? null
      : null;

  const selectedItemStation =
    selectedItem && floorState
      ? floorState.stations.find((s) => s.id === selectedItem.stationId) ?? null
      : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Top toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToFactory}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{FLOOR_COPY.back[lang]}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!listView && !webglFailed && (
            <button
              type="button"
              onClick={handleOverview}
              data-testid="floor-overview-btn"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>{FLOOR_COPY.overview[lang]}</span>
            </button>
          )}

          {!webglFailed && (
            <button
              type="button"
              onClick={() => setListView((v) => !v)}
              aria-pressed={listView}
              data-testid="floor-list-toggle"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
            >
              {listView ? (
                <Box className="h-4 w-4" aria-hidden="true" />
              ) : (
                <List className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {listView ? FLOOR_COPY.floor3D[lang] : FLOOR_COPY.listView[lang]}
              </span>
            </button>
          )}

          {!listView && !webglFailed && (
            <button
              type="button"
              onClick={() => setReducedMotion((m) => !m)}
              aria-pressed={reducedMotion}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#1F2A44]/20 bg-white px-4 py-2 text-sm font-semibold text-[#1F2A44] hover:bg-[#F0E8DA]"
            >
              {reducedMotion ? (
                <Play className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {reducedMotion
                  ? FLOOR_COPY.motionOff[lang]
                  : FLOOR_COPY.motionOn[lang]}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Header banner */}
      <div className="mb-6 space-y-2">
        <h1
          id="floor-3d-title"
          className="text-2xl font-bold tracking-tight text-[#1F2A44] sm:text-3xl"
        >
          {FLOOR_COPY.title[lang]}
        </h1>
        <p className="max-w-3xl text-base text-[#5C5752]">
          {FLOOR_COPY.subtitle[lang]}
        </p>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#1F2A44]/20 bg-white p-6 text-base text-[#1F2A44]"
        >
          {FLOOR_COPY.errorState[lang]} ({loadError})
        </div>
      )}

      {!floorState && !loadError && (
        <div className="ce-card flex min-h-[360px] items-center justify-center rounded-3xl p-8 text-base font-medium text-[#5C5752]">
          {FLOOR_COPY.loadingState[lang]}
        </div>
      )}

      {floorState && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Left / Top: 3D Stage or Accessible List View */}
          <section
            aria-label={FLOOR_COPY.title[lang]}
            className="relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-[#1F2A44]/15 bg-[#161F33] shadow-lg"
          >
            {/* Read-only provenance ribbon */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#1F2A44] px-4 py-3 text-xs font-semibold text-[#F7F3EC] sm:px-5">
              <span className="inline-flex items-center gap-2">
                <Eye className="h-4 w-4 shrink-0 text-[#E6D9C6]" aria-hidden="true" />
                <span>{FLOOR_COPY.readonlyRibbon[lang]}</span>
              </span>
              <span className="text-[#E6D9C6]">
                {floorState.items.length} {FLOOR_COPY.stationCountLabel[lang]} ·{' '}
                {floorState.stations.length}{' '}
                {lang === 'es' ? 'estaciones' : 'stations'}
              </span>
            </div>

            {webglFailed && (
              <div className="border-b border-[#A88B5C]/40 bg-[#F0E8DA] px-4 py-3 text-sm font-medium text-[#1F2A44]">
                {FLOOR_COPY.webglFallback[lang]}
              </div>
            )}

            {listView || webglFailed ? (
              <div
                data-testid="floor-list-fallback"
                className="grid gap-4 bg-[#F7F3EC] p-5 sm:grid-cols-2"
              >
                {floorState.stations.map((station) => {
                  const here = floorState.items.filter(
                    (it) => it.stationId === station.id,
                  );
                  return (
                    <div
                      key={station.id}
                      className="ce-card flex flex-col gap-3 rounded-2xl p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-lg font-bold text-[#1F2A44]">
                          {station.name[lang]}
                        </h2>
                        <span className="rounded-full bg-[#1F2A44] px-2.5 py-0.5 text-xs font-bold text-[#F7F3EC]">
                          {here.length}
                        </span>
                      </div>
                      <p className="text-sm text-[#5C5752]">
                        {station.description[lang]}
                      </p>
                      {here.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-[#1F2A44]/20 bg-[#F7F3EC] p-3 text-sm text-[#5C5752]">
                          {station.emptyNote[lang]}
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {here.map((item) => (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectItem(item.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#1F2A44]/15 bg-[#F7F3EC] px-3 py-2.5 text-left text-sm font-semibold text-[#1F2A44] hover:bg-[#E6D9C6]"
                              >
                                <span>
                                  #{item.number} · {item.title[lang]}
                                </span>
                                <span className="shrink-0 rounded-full border border-[#A88B5C]/70 bg-white px-2 py-0.5 text-[11px] font-bold text-[#2E2A27]">
                                  {FLOOR_COPY.verifyBadge[lang]}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="relative h-[340px] w-full sm:h-[460px] lg:h-[620px]">
                <div
                  ref={stageRef}
                  data-testid="floor-3d-stage"
                  data-scene-ready={sceneReady ? 'true' : 'false'}
                  data-selected-kind={selection?.kind ?? 'none'}
                  data-selected-id={selection?.id ?? ''}
                  className="h-full w-full"
                />

                {/* Bottom subtle orbit hint */}
                <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/15 bg-[#1F2A44]/90 px-3.5 py-1.5 text-xs font-medium text-[#F7F3EC] backdrop-blur-sm">
                    {FLOOR_COPY.orbitHint[lang]}
                  </span>
                </div>
              </div>
            )}

            {/* Inspector Drawer when a station or video card is focused */}
            {(selectedStation || selectedItem) && (
              <div
                data-testid="floor-inspector"
                role="region"
                aria-label={
                  selectedItem
                    ? FLOOR_COPY.inspectorVideo[lang]
                    : FLOOR_COPY.inspectorStation[lang]
                }
                className="border-t-2 border-[#A88B5C] bg-white p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                      {selectedItem
                        ? `${FLOOR_COPY.inspectorVideo[lang]} #${selectedItem.number}${
                            selectedItemStation
                              ? ` · ${selectedItemStation.name[lang]}`
                              : ''
                          }`
                        : FLOOR_COPY.inspectorStation[lang]}
                    </p>
                    <h2 className="text-xl font-bold text-[#1F2A44]">
                      {selectedItem
                        ? selectedItem.title[lang]
                        : selectedStation?.name[lang]}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={handleOverview}
                    aria-label={FLOOR_COPY.closeInspector[lang]}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#1F2A44]/20 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {selectedItem && (
                  <div className="mt-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#1F2A44] px-3 py-1 text-xs font-bold text-[#F7F3EC]">
                        {selectedItem.statusLabel[lang]}
                      </span>
                      {selectedItem.needsVerification && (
                        <span className="rounded-full border border-[#A88B5C]/70 bg-[#F0E8DA] px-3 py-1 text-xs font-bold text-[#1F2A44]">
                          {FLOOR_COPY.verifyBadge[lang]}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-[#5C5752]">
                        {selectedItem.format[lang]}
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                        <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                          {FLOOR_COPY.inspectorVerify[lang]}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-[#2E2A27]">
                          {selectedItem.verifyNote[lang]}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#1F2A44]/10 bg-[#F7F3EC] p-3.5">
                        <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                          {FLOOR_COPY.inspectorNext[lang]}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-[#2E2A27]">
                          {selectedItem.nextStep[lang]}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        data-testid="floor-inspector-open-script"
                        onClick={() => onOpenScript(selectedItem.id)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1F2A44] px-4 py-2 text-sm font-bold text-[#F7F3EC] hover:bg-[#161F33]"
                      >
                        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{FLOOR_COPY.openScriptBtn[lang]}</span>
                      </button>

                      <CopyPromptButton
                        text={selectedItem.reviewPrompt[lang]}
                        lang={lang}
                        label={FLOOR_COPY.copyPromptBtn[lang]}
                      />
                    </div>
                  </div>
                )}

                {selectedStation && (
                  <div className="mt-4 space-y-4">
                    <p className="text-base text-[#2E2A27]">
                      {selectedStation.description[lang]}
                    </p>
                    {(() => {
                      const itemsHere = floorState.items.filter(
                        (it) => it.stationId === selectedStation.id,
                      );
                      if (itemsHere.length === 0) {
                        return (
                          <p className="rounded-xl border border-dashed border-[#1F2A44]/20 bg-[#F7F3EC] p-4 text-sm font-medium text-[#5C5752]">
                            {selectedStation.emptyNote[lang]}
                          </p>
                        );
                      }
                      return (
                        <div className="space-y-2">
                          <p className="text-xs font-bold tracking-wider text-[#5C5752] uppercase">
                            {FLOOR_COPY.inspectorItemsHere[lang]} ({itemsHere.length})
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {itemsHere.map((it) => (
                              <button
                                key={it.id}
                                type="button"
                                onClick={() => handleSelectItem(it.id)}
                                className="flex items-center justify-between gap-2 rounded-xl border border-[#1F2A44]/15 bg-[#F7F3EC] px-3.5 py-2.5 text-left text-sm font-semibold text-[#1F2A44] hover:bg-[#E6D9C6]"
                              >
                                <span className="truncate">
                                  #{it.number} {it.shortTitle[lang]}
                                </span>
                                <span className="shrink-0 text-xs font-bold text-[#5C5752]">
                                  →
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Right / Bottom: Station Rail & Work Items */}
          <aside
            aria-label={FLOOR_COPY.stationsHeading[lang]}
            className="flex min-w-0 flex-col gap-5"
          >
            {/* 5 Stations Selector */}
            <div className="ce-card min-w-0 rounded-2xl p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-bold tracking-wider text-[#5C5752] uppercase">
                {FLOOR_COPY.stationsHeading[lang]}
              </h2>
              <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                {floorState.stations.map((station) => {
                  const count = floorState.items.filter(
                    (it) => it.stationId === station.id,
                  ).length;
                  const isActive =
                    (selection?.kind === 'station' &&
                      selection.id === station.id) ||
                    (selection?.kind === 'item' &&
                      selectedItem?.stationId === station.id);
                  return (
                    <button
                      key={station.id}
                      type="button"
                      data-testid={`floor-station-btn-${station.id}`}
                      aria-pressed={isActive}
                      onClick={() => handleSelectStation(station.id)}
                      className={`flex min-h-[48px] shrink-0 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left lg:w-full ${
                        isActive
                          ? 'border-[#1F2A44] bg-[#1F2A44] text-[#F7F3EC]'
                          : 'border-[#1F2A44]/15 bg-[#F7F3EC] text-[#1F2A44] hover:bg-[#E6D9C6]'
                      }`}
                    >
                      <span className="text-sm font-bold whitespace-nowrap lg:whitespace-normal">
                        {station.name[lang]}
                      </span>
                      <span
                        className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-2 text-xs font-bold ${
                          isActive
                            ? 'bg-[#F7F3EC] text-[#1F2A44]'
                            : 'bg-[#1F2A44] text-[#F7F3EC]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Real 10-video cards list */}
            <div className="ce-card min-w-0 rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold tracking-wider text-[#5C5752] uppercase">
                  {FLOOR_COPY.videosHeading[lang]}
                </h2>
                <span className="text-xs font-bold text-[#1F2A44]">
                  {floorState.items.length}
                </span>
              </div>

              <div className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
                {floorState.items.map((item) => {
                  const st = floorState.stations.find(
                    (s) => s.id === item.stationId,
                  );
                  const isActive =
                    selection?.kind === 'item' && selection.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`floor-card-btn-${item.number}`}
                      aria-pressed={isActive}
                      onClick={() => handleSelectItem(item.id)}
                      className={`w-full rounded-xl border p-3 text-left ${
                        isActive
                          ? 'border-[#1F2A44] bg-[#F0E8DA] shadow-sm'
                          : 'border-[#1F2A44]/12 bg-[#F7F3EC] hover:border-[#1F2A44]/30 hover:bg-[#F0E8DA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1F2A44]">
                          #{item.number} · {st?.shortName[lang]}
                        </span>
                        {item.needsVerification && (
                          <span className="rounded-full border border-[#A88B5C]/70 bg-white px-2 py-0.5 text-[11px] font-bold text-[#2E2A27]">
                            {FLOOR_COPY.verifyBadge[lang]}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-bold leading-snug text-[#1F2A44]">
                        {item.title[lang]}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default FactoryFloor3D;
