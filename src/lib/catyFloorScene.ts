import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Lang } from '../data/dashboardData';
import type {
  ContentFactoryState,
  FloorSelection,
  FloorStation,
  FloorStationId,
  FloorWorkItem,
} from '../types/factoryFloor';

// Caty Erhard architectural palette (zero third-party colors or motifs)
const PALETTE = {
  bg: 0x161f33,
  navy: 0x1f2a44,
  navySoft: 0x2a395c,
  ivory: 0xf7f3ec,
  ivoryFloor: 0xefe9de,
  sand: 0xe6d9c6,
  sandMid: 0xd8c7ae,
  ink: 0x2e2a27,
  muted: 0x5c5752,
  gold: 0xa88b5c,
  goldGlow: 0xc8ac7c,
  wood: 0x8b6e52,
  wall: 0x1d2740,
};

const PAD_W = 5.4;
const PAD_D = 3.9;
const PAD_H = 0.22;
const DECK_Y = 0.14;
const PAD_TOP = DECK_Y + PAD_H + 0.04;

interface StationPose {
  x: number;
  z: number;
  row: 'back' | 'front';
}

const STATION_POSES: Record<FloorStationId, StationPose> = {
  ideas: { x: -6.8, z: -3.7, row: 'back' },
  guiones: { x: 0.0, z: -3.7, row: 'back' },
  empaque: { x: 6.8, z: -3.7, row: 'back' },
  produccion: { x: 3.6, z: 3.5, row: 'front' },
  publicado: { x: -3.6, z: 3.5, row: 'front' },
};

const OVERVIEW_POS = new THREE.Vector3(0, 15.2, 18.8);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.4, 0.2);

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function chamferSlab(
  w: number,
  d: number,
  h: number,
  r: number,
  bevel = 0.035,
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w, d, r), {
    depth: h,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  return geo;
}

function roundRect2D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) {
  const words = text.split(/\s+/);
  let line = '';
  let lineIdx = 0;
  for (let i = 0; i < words.length; i++) {
    const candidate = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width > maxWidth && line) {
      if (lineIdx === maxLines - 1) {
        ctx.fillText(`${line}…`, x, y + lineIdx * lineHeight);
        return;
      }
      ctx.fillText(line, x, y + lineIdx * lineHeight);
      line = words[i];
      lineIdx++;
    } else {
      line = candidate;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineIdx * lineHeight);
  }
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createFloorTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#EFE9DE';
      ctx.fillRect(0, 0, w, h);
      // Warm architectural limestone grid
      ctx.strokeStyle = 'rgba(31, 42, 68, 0.08)';
      ctx.lineWidth = 2;
      const step = w / 4;
      for (let p = 0; p <= w; p += step) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
      // Subtle champagne accent intersection dots
      ctx.fillStyle = 'rgba(168, 139, 92, 0.25)';
      for (let x = step; x < w; x += step) {
        for (let y = step; y < h; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    maxAnisotropy,
  );
}

function drawWallPlaque(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lang: Lang,
) {
  ctx.clearRect(0, 0, w, h);
  roundRect2D(ctx, 14, 14, w - 28, h - 28, 22);
  ctx.fillStyle = '#1F2A44';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#A88B5C';
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F7F3EC';
  ctx.font = '700 54px Montserrat, system-ui, sans-serif';
  ctx.fillText('CATY ERHARD', 58, h / 2 - 14);

  ctx.fillStyle = '#E6D9C6';
  ctx.font = '600 28px Montserrat, system-ui, sans-serif';
  const sub =
    lang === 'es'
      ? 'FÁBRICA DE CONTENIDO · PLAN DE 10 VIDEOS'
      : 'CONTENT FACTORY · 10-VIDEO PLAN';
  ctx.fillText(sub, 58, h / 2 + 34);

  // Subtle decorative champagne bar on right
  ctx.fillStyle = '#A88B5C';
  ctx.fillRect(w - 64, 46, 10, h - 92);
}

function drawStationSign(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  station: FloorStation,
  count: number,
  lang: Lang,
) {
  ctx.clearRect(0, 0, w, h);
  roundRect2D(ctx, 8, 8, w - 16, h - 16, 20);
  ctx.fillStyle = '#1F2A44';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#A88B5C';
  ctx.stroke();

  // Number badge
  roundRect2D(ctx, 26, 28, 72, 72, 16);
  ctx.fillStyle = '#F7F3EC';
  ctx.fill();
  ctx.fillStyle = '#1F2A44';
  ctx.font = '700 40px Montserrat, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(station.num), 62, 65);

  // Station title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F7F3EC';
  ctx.font = '700 32px Montserrat, system-ui, sans-serif';
  const cleanTitle = station.shortName[lang];
  ctx.fillText(cleanTitle, 116, 52);

  // Count subtitle
  ctx.fillStyle = '#E6D9C6';
  ctx.font = '600 22px Montserrat, system-ui, sans-serif';
  const countText =
    lang === 'es'
      ? count === 1
        ? '1 video en esta estación'
        : `${count} videos en esta estación`
      : count === 1
        ? '1 video at this station'
        : `${count} videos at this station`;
  ctx.fillText(countText, 116, 86);
}

function drawWorkCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: FloorWorkItem,
  lang: Lang,
  selected: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  roundRect2D(ctx, 6, 6, w - 12, h - 12, 22);
  ctx.fillStyle = '#F7F3EC';
  ctx.fill();
  ctx.lineWidth = selected ? 10 : 5;
  ctx.strokeStyle = selected ? '#A88B5C' : '#1F2A44';
  ctx.stroke();

  // Top navy header strip
  ctx.save();
  roundRect2D(ctx, 10, 10, w - 20, 82, 16);
  ctx.fillStyle = '#1F2A44';
  ctx.fill();
  ctx.restore();

  // Champagne hairline under header
  ctx.fillStyle = '#A88B5C';
  ctx.fillRect(10, 90, w - 20, 6);

  // Number & status tag inside header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F7F3EC';
  ctx.font = '700 40px Montserrat, system-ui, sans-serif';
  ctx.fillText(`#${item.number}`, 28, 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#E6D9C6';
  ctx.font = '600 20px Montserrat, system-ui, sans-serif';
  ctx.fillText('YOUTUBE', w - 28, 52);

  // Card Title
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1F2A44';
  ctx.font = '700 30px Montserrat, system-ui, sans-serif';
  wrapLines(ctx, item.shortTitle[lang], 26, 118, w - 52, 38, 3);

  // Verification badge pill at bottom (high contrast charcoal on warm linen)
  if (item.needsVerification) {
    roundRect2D(ctx, 24, h - 78, w - 48, 48, 24);
    ctx.fillStyle = '#E6D9C6';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#A88B5C';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1F2A44';
    ctx.font = '700 20px Montserrat, system-ui, sans-serif';
    ctx.fillText(lang === 'es' ? 'POR VERIFICAR' : 'TO VERIFY', w / 2, h - 54);
  }
}

export interface CatyFloorSceneHandle {
  focusOverview: () => void;
  focusStation: (stationId: FloorStationId) => void;
  focusItem: (itemId: string) => void;
  setSelection: (selection: FloorSelection) => void;
  setLanguage: (lang: Lang) => void;
  setReducedMotion: (reduced: boolean) => void;
  getProjectedPoint: (
    kind: 'station' | 'item',
    id: string,
  ) => { x: number; y: number } | null;
  dispose: () => void;
}

interface CreateSceneOptions {
  container: HTMLElement;
  state: ContentFactoryState;
  lang: Lang;
  reducedMotion: boolean;
  onSelect: (selection: FloorSelection) => void;
  onContextLost: () => void;
}

interface PickMeta {
  kind: 'station' | 'item';
  id: string;
}

interface CardRecord {
  item: FloorWorkItem;
  mesh: THREE.Mesh;
  group: THREE.Group;
  texture: THREE.CanvasTexture;
  baseY: number;
  worldPos: THREE.Vector3;
}

interface StationRecord {
  station: FloorStation;
  group: THREE.Group;
  outline: THREE.LineLoop;
  signTexture: THREE.CanvasTexture;
  count: number;
  pose: StationPose;
}

export function createCatyFloorScene(
  options: CreateSceneOptions,
): CatyFloorSceneHandle {
  const { container, state, onSelect, onContextLost } = options;
  let currentLang: Lang = options.lang;
  let reducedMotion = options.reducedMotion;
  let currentSelection: FloorSelection = null;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });

  const gl = renderer.getContext();
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const glRendererStr = debugExt
    ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
    : '';
  const isSoftware = /swiftshader|llvmpipe|mesa/i.test(glRendererStr);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(PALETTE.bg, 1);

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    currentLang === 'es'
      ? 'Piso 3D interactivo de la Fábrica de contenido de Caty Erhard. Arrastra para rotar y toca una estación o tarjeta.'
      : 'Interactive 3D Content Factory Floor for Caty Erhard. Drag to orbit and tap a station or card.',
  );
  container.appendChild(canvas);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.bg);
  scene.fog = new THREE.FogExp2(PALETTE.bg, 0.012);

  const camera = new THREE.PerspectiveCamera(37, 1, 0.25, 180);
  camera.position.copy(OVERVIEW_POS);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(OVERVIEW_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = 1.38;
  controls.minDistance = 5.5;
  controls.maxDistance = 36;
  controls.screenSpacePanning = false;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.85;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.update();

  // Warm studio lighting
  const hemi = new THREE.HemisphereLight(0xfff7ec, 0x263452, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
  keyLight.position.set(-12, 18, 13);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.setScalar(isSoftware ? 512 : 1024);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.camera.left = -15;
  keyLight.shadow.camera.right = 15;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 48;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xbcd3f5, 0.78);
  rimLight.position.set(14, 11, -10);
  scene.add(rimLight);

  // Shared materials
  const floorTex = createFloorTileTexture(maxAniso);
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(5, 3.5);

  const deckMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.78,
    metalness: 0.04,
  });
  const navyMat = new THREE.MeshStandardMaterial({
    color: PALETTE.navy,
    roughness: 0.62,
    metalness: 0.12,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: PALETTE.wall,
    roughness: 0.72,
    metalness: 0.08,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: PALETTE.ivory,
    roughness: 0.74,
    metalness: 0.03,
  });
  const sandMat = new THREE.MeshStandardMaterial({
    color: PALETTE.sand,
    roughness: 0.76,
    metalness: 0.04,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    roughness: 0.36,
    metalness: 0.55,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: PALETTE.wood,
    roughness: 0.68,
    metalness: 0.06,
  });
  const inkMat = new THREE.MeshStandardMaterial({
    color: PALETTE.ink,
    roughness: 0.55,
    metalness: 0.2,
  });

  // Architectural studio room
  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  // Raised limestone floor slab + champagne perimeter inlay
  const floorBase = new THREE.Mesh(
    chamferSlab(22.4, 14.4, 0.36, 0.6, 0.04),
    navyMat,
  );
  floorBase.position.y = -0.34;
  floorBase.receiveShadow = true;
  roomGroup.add(floorBase);

  const floorDeck = new THREE.Mesh(
    chamferSlab(21.6, 13.6, 0.1, 0.45, 0.02),
    deckMat,
  );
  floorDeck.position.y = 0.02;
  floorDeck.receiveShadow = true;
  roomGroup.add(floorDeck);

  // Champagne inlay border around studio floor
  const borderPts = roundedRectShape(21.1, 13.1, 0.35)
    .getSpacedPoints(120)
    .map((p) => new THREE.Vector3(p.x, DECK_Y + 0.008, -p.y));
  const floorBorder = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(borderPts),
    new THREE.LineBasicMaterial({ color: PALETTE.gold }),
  );
  roomGroup.add(floorBorder);

  // North architectural feature wall with champagne flutes & San Pedro Sierra Madre silhouette
  const northWall = new THREE.Mesh(
    new THREE.BoxGeometry(22.0, 5.2, 0.38),
    wallMat,
  );
  northWall.position.set(0, 2.55, -7.1);
  northWall.receiveShadow = true;
  roomGroup.add(northWall);

  // Vertical champagne architectural flutes on wall sides
  const fluteGeo = new THREE.BoxGeometry(0.08, 4.4, 0.08);
  for (let i = -9.6; i <= 9.6; i += 0.9) {
    if (Math.abs(i) < 4.5) continue;
    const flute = new THREE.Mesh(fluteGeo, goldMat);
    flute.position.set(i, 2.55, -6.88);
    roomGroup.add(flute);
  }

  // Stylized Sierra Madre ("La M") subtle architectural relief on the back wall
  const mountainShape = new THREE.Shape();
  mountainShape.moveTo(-10.5, 0);
  mountainShape.lineTo(-7.8, 1.35);
  mountainShape.lineTo(-5.8, 0.92);
  mountainShape.lineTo(-4.1, 1.72);
  mountainShape.lineTo(-2.5, 1.12);
  mountainShape.lineTo(-0.8, 1.85);
  mountainShape.lineTo(0.0, 1.38);
  mountainShape.lineTo(0.8, 1.88);
  mountainShape.lineTo(2.7, 1.05);
  mountainShape.lineTo(4.9, 1.62);
  mountainShape.lineTo(7.4, 0.88);
  mountainShape.lineTo(10.5, 0);
  mountainShape.closePath();
  const mountainMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(mountainShape),
    new THREE.MeshBasicMaterial({
      color: PALETTE.navySoft,
      transparent: true,
      opacity: 0.45,
    }),
  );
  mountainMesh.position.set(0, 0.25, -6.89);
  roomGroup.add(mountainMesh);

  // Suspended studio brand plaque
  const plaqueTex = makeCanvasTexture(
    1024,
    208,
    (ctx, w, h) => drawWallPlaque(ctx, w, h, currentLang),
    maxAniso,
  );
  const plaqueMat = new THREE.MeshBasicMaterial({
    map: plaqueTex,
    transparent: true,
  });
  const plaqueMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 1.66),
    plaqueMat,
  );
  plaqueMesh.position.set(0, 3.65, -6.86);
  roomGroup.add(plaqueMesh);

  // Architectural workflow track connecting 1 -> 2 -> 3 -> 4 -> 5
  const trackCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-6.8, DECK_Y + 0.03, -0.65),
      new THREE.Vector3(0.0, DECK_Y + 0.03, -0.65),
      new THREE.Vector3(6.8, DECK_Y + 0.03, -0.65),
      new THREE.Vector3(8.5, DECK_Y + 0.03, 0.15),
      new THREE.Vector3(7.6, DECK_Y + 0.03, 0.95),
      new THREE.Vector3(3.6, DECK_Y + 0.03, 0.95),
      new THREE.Vector3(-3.6, DECK_Y + 0.03, 0.95),
    ],
    false,
    'centripetal',
  );
  const trackTube = new THREE.Mesh(
    new THREE.TubeGeometry(trackCurve, 120, 0.11, 8, false),
    navyMat,
  );
  trackTube.scale.y = 0.28;
  roomGroup.add(trackTube);

  const railGlowMat = new THREE.MeshBasicMaterial({
    color: PALETTE.goldGlow,
    transparent: true,
    opacity: 0.78,
  });
  const trackHighlight = new THREE.Mesh(
    new THREE.TubeGeometry(trackCurve, 120, 0.032, 6, false),
    railGlowMat,
  );
  trackHighlight.position.y = 0.032;
  roomGroup.add(trackHighlight);

  // Subtle gliding directional chevrons along the workflow path
  const chevronCount = 18;
  const chevShape = new THREE.Shape();
  chevShape.moveTo(-0.14, -0.14);
  chevShape.lineTo(0, 0.04);
  chevShape.lineTo(0.14, -0.14);
  chevShape.lineTo(0.14, -0.05);
  chevShape.lineTo(0, 0.13);
  chevShape.lineTo(-0.14, -0.05);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2);
  const chevMat = new THREE.MeshBasicMaterial({
    color: PALETTE.ivory,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const chevrons = new THREE.InstancedMesh(chevGeo, chevMat, chevronCount);
  roomGroup.add(chevrons);
  const dummyObj = new THREE.Object3D();
  let chevronOffset = 0;

  function updateChevrons() {
    for (let i = 0; i < chevronCount; i++) {
      const u = ((((i / chevronCount) + chevronOffset) % 1) + 1) % 1;
      const pt = trackCurve.getPointAt(u);
      const tan = trackCurve.getTangentAt(u);
      dummyObj.position.set(pt.x, DECK_Y + 0.075, pt.z);
      dummyObj.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      dummyObj.updateMatrix();
      chevrons.setMatrixAt(i, dummyObj.matrix);
    }
    chevrons.instanceMatrix.needsUpdate = true;
  }
  updateChevrons();

  // Build stations + props + work item cards
  const pickables: THREE.Object3D[] = [];
  const stationMap = new Map<FloorStationId, StationRecord>();
  const cardMap = new Map<string, CardRecord>();

  function tagPickable(root: THREE.Object3D, meta: PickMeta) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.userData.pick = meta;
        pickables.push(obj);
      }
    });
  }

  function addStationProps(parent: THREE.Group, id: FloorStationId) {
    const propGroup = new THREE.Group();
    propGroup.position.y = PAD_TOP;
    parent.add(propGroup);

    if (id === 'ideas') {
      // Warm oak creative desk + standing inspiration board
      const desk = new THREE.Mesh(
        chamferSlab(1.5, 0.72, 0.06, 0.06, 0.015),
        woodMat,
      );
      desk.position.set(-1.55, 0.62, -1.05);
      desk.castShadow = true;
      propGroup.add(desk);
      for (const sx of [-0.62, 0.62]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.62, 0.56),
          navyMat,
        );
        leg.position.set(-1.55 + sx, 0.31, -1.05);
        propGroup.add(leg);
      }
      // Subtle microphone silhouette (voice note intake)
      const micStand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.09, 0.32, 12),
        goldMat,
      );
      micStand.position.set(-1.55, 0.84, -1.02);
      propGroup.add(micStand);
    } else if (id === 'guiones') {
      // Clean editorial display rail header along the back edge of the station
      const backBar = new THREE.Mesh(
        new THREE.BoxGeometry(4.55, 0.08, 0.14),
        goldMat,
      );
      backBar.position.set(0, 0.04, -1.35);
      propGroup.add(backBar);
    } else if (id === 'empaque') {
      // Thumbnail lightbox studio frame on right side
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.95, 0.09),
        navyMat,
      );
      frame.position.set(1.45, 1.05, -0.95);
      frame.rotation.y = -0.22;
      frame.castShadow = true;
      propGroup.add(frame);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.26, 0.76),
        new THREE.MeshBasicMaterial({ color: PALETTE.sand }),
      );
      screen.position.set(1.42, 1.05, -0.895);
      screen.rotation.y = -0.22;
      propGroup.add(screen);

      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.24, 0.62, 14),
        goldMat,
      );
      stand.position.set(1.45, 0.31, -0.95);
      propGroup.add(stand);
    } else if (id === 'produccion') {
      // Minimal camera on tripod + soft studio light
      const tripod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.36, 1.05, 3),
        navyMat,
      );
      tripod.position.set(-1.35, 0.52, -0.75);
      propGroup.add(tripod);

      const cameraBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.36, 0.42),
        inkMat,
      );
      cameraBody.position.set(-1.35, 1.18, -0.75);
      cameraBody.rotation.y = 0.4;
      cameraBody.castShadow = true;
      propGroup.add(cameraBody);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 0.24, 16),
        goldMat,
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(-1.24, 1.18, -0.49);
      propGroup.add(lens);

      // Empty filming slate plinth
      const plinth = new THREE.Mesh(
        chamferSlab(1.8, 0.95, 0.12, 0.1, 0.02),
        sandMat,
      );
      plinth.position.set(0.85, 0.0, 0.15);
      propGroup.add(plinth);
    } else if (id === 'publicado') {
      // Editorial showcase screen plinth ready for approved YouTube launches
      const plinth = new THREE.Mesh(
        chamferSlab(2.3, 1.1, 0.16, 0.12, 0.02),
        navyMat,
      );
      plinth.position.set(0, 0, -0.55);
      propGroup.add(plinth);

      const screenFrame = new THREE.Mesh(
        new THREE.BoxGeometry(2.05, 1.16, 0.1),
        ivoryMat,
      );
      screenFrame.position.set(0, 0.88, -0.62);
      screenFrame.castShadow = true;
      propGroup.add(screenFrame);

      const screenInner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.86, 0.98),
        new THREE.MeshBasicMaterial({ color: PALETTE.navy }),
      );
      screenInner.position.set(0, 0.88, -0.565);
      propGroup.add(screenInner);

      // Play icon triangle in champagne
      const playShape = new THREE.Shape();
      playShape.moveTo(-0.16, -0.2);
      playShape.lineTo(0.22, 0);
      playShape.lineTo(-0.16, 0.2);
      playShape.closePath();
      const playMesh = new THREE.Mesh(
        new THREE.ShapeGeometry(playShape),
        new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
      );
      playMesh.position.set(0, 0.88, -0.555);
      propGroup.add(playMesh);
    }
  }

  for (const station of state.stations) {
    const pose = STATION_POSES[station.id];
    const itemsHere = state.items.filter((it) => it.stationId === station.id);

    const stGroup = new THREE.Group();
    stGroup.position.set(pose.x, 0, pose.z);
    scene.add(stGroup);

    // Chamfered navy base + warm ivory inset top
    const padBase = new THREE.Mesh(
      chamferSlab(PAD_W, PAD_D, PAD_H, 0.34, 0.035),
      navyMat,
    );
    padBase.position.y = DECK_Y;
    padBase.castShadow = true;
    padBase.receiveShadow = true;
    stGroup.add(padBase);

    const padTop = new THREE.Mesh(
      chamferSlab(PAD_W - 0.36, PAD_D - 0.36, 0.04, 0.24, 0.015),
      ivoryMat,
    );
    padTop.position.y = PAD_TOP - 0.005;
    padTop.receiveShadow = true;
    stGroup.add(padTop);

    // Champagne status trim along the track-facing edge
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(PAD_W - 1.2, 0.03, 0.07),
      goldMat,
    );
    trim.position.set(
      0,
      PAD_TOP + 0.01,
      (pose.row === 'back' ? 1 : -1) * (PAD_D / 2 - 0.14),
    );
    stGroup.add(trim);

    // Selection / hover luminous outline
    const outlinePts = roundedRectShape(PAD_W + 0.22, PAD_D + 0.22, 0.42)
      .getSpacedPoints(96)
      .map((p) => new THREE.Vector3(p.x, PAD_TOP + 0.02, -p.y));
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(outlinePts),
      new THREE.LineBasicMaterial({
        color: PALETTE.goldGlow,
        transparent: true,
        opacity: 0,
      }),
    );
    stGroup.add(outline);

    // Station front-edge sign board (always crisp and legible from isometric view)
    const signTex = makeCanvasTexture(
      640,
      128,
      (ctx, w, h) =>
        drawStationSign(ctx, w, h, station, itemsHere.length, currentLang),
      maxAniso,
    );
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.68),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true }),
    );
    signMesh.position.set(0, PAD_TOP + 0.36, PAD_D / 2 + 0.08);
    signMesh.rotation.x = -0.34;
    stGroup.add(signMesh);

    addStationProps(stGroup, station.id);
    tagPickable(padBase, { kind: 'station', id: station.id });
    tagPickable(padTop, { kind: 'station', id: station.id });
    tagPickable(signMesh, { kind: 'station', id: station.id });

    stationMap.set(station.id, {
      station,
      group: stGroup,
      outline,
      signTexture: signTex,
      count: itemsHere.length,
      pose,
    });

    // Place work-item 3D cards standing cleanly on the station bay
    const cardW = itemsHere.length > 4 ? 1.06 : 1.48;
    const cardH = itemsHere.length > 4 ? 1.38 : 1.82;
    const cardGeo = new THREE.BoxGeometry(cardW, cardH, 0.08);
    const holderGeo = new THREE.BoxGeometry(cardW + 0.08, 0.09, 0.26);

    itemsHere.forEach((item, idx) => {
      let lx = 0;
      let lz = -0.15;
      let yLift = 0;

      if (itemsHere.length === 1) {
        lx = station.id === 'ideas' ? 0.85 : -0.65;
        lz = -0.05;
      } else {
        // Neat 2-row architectural gallery stand for Station 2 (8 scripts)
        const cols = 4;
        const rowIdx = Math.floor(idx / cols);
        const colIdx = idx % cols;
        const spacingX = 1.2;
        lx = (colIdx - (cols - 1) / 2) * spacingX;
        lz = rowIdx === 0 ? -0.92 : 0.42;
        yLift = rowIdx === 0 ? 0.34 : 0.0;
      }

      const cardGroup = new THREE.Group();
      const baseY = PAD_TOP + yLift;
      cardGroup.position.set(lx, baseY, lz);
      stGroup.add(cardGroup);

      // Stand plinth under card
      const holder = new THREE.Mesh(holderGeo, navyMat);
      holder.position.y = 0.045;
      holder.castShadow = true;
      cardGroup.add(holder);

      const cardTex = makeCanvasTexture(
        384,
        480,
        (ctx, w, h) => drawWorkCard(ctx, w, h, item, currentLang, false),
        maxAniso,
      );
      const sideMat = new THREE.MeshStandardMaterial({
        color: PALETTE.navy,
        roughness: 0.55,
      });
      const frontMat = new THREE.MeshBasicMaterial({ map: cardTex });
      const backMat = new THREE.MeshStandardMaterial({
        color: PALETTE.sand,
        roughness: 0.75,
      });
      const cardMesh = new THREE.Mesh(cardGeo, [
        sideMat,
        sideMat,
        sideMat,
        sideMat,
        frontMat,
        backMat,
      ]);
      cardMesh.position.y = cardH / 2 + 0.08;
      cardMesh.rotation.x = -0.14;
      cardMesh.castShadow = true;
      cardGroup.add(cardMesh);

      tagPickable(cardGroup, { kind: 'item', id: item.id });

      const worldPos = new THREE.Vector3(
        pose.x + lx,
        baseY + cardH * 0.55,
        pose.z + lz,
      );
      cardMap.set(item.id, {
        item,
        mesh: cardMesh,
        group: cardGroup,
        texture: cardTex,
        baseY,
        worldPos,
      });
    });
  }

  // Camera transition state
  let animCam: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startedAt: number;
    durationMs: number;
  } | null = null;

  function flyTo(endPos: THREE.Vector3, endTarget: THREE.Vector3) {
    if (reducedMotion) {
      camera.position.copy(endPos);
      controls.target.copy(endTarget);
      controls.update();
      animCam = null;
      return;
    }
    animCam = {
      startPos: camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: controls.target.clone(),
      endTarget: endTarget.clone(),
      startedAt: performance.now(),
      durationMs: 620,
    };
  }

  function overviewPosForAspect(): THREE.Vector3 {
    const aspect = camera.aspect || 1;
    if (aspect >= 1.15) return OVERVIEW_POS.clone();
    const scale = Math.min(1.58, 1.15 / Math.max(0.55, aspect));
    return new THREE.Vector3(0, OVERVIEW_POS.y * scale, OVERVIEW_POS.z * scale);
  }

  function focusOverview() {
    flyTo(overviewPosForAspect(), OVERVIEW_TARGET);
  }

  function focusStation(stationId: FloorStationId) {
    const rec = stationMap.get(stationId);
    if (!rec) return;
    const { x, z } = rec.pose;
    const scale = camera.aspect < 1 ? 1.25 : 1;
    const target = new THREE.Vector3(x, PAD_TOP + 0.75, z);
    const pos = new THREE.Vector3(x * 0.92, 6.4 * scale, z + 7.6 * scale);
    flyTo(pos, target);
  }

  function focusItem(itemId: string) {
    const rec = cardMap.get(itemId);
    if (!rec) return;
    const scale = camera.aspect < 1 ? 1.22 : 1;
    const target = rec.worldPos.clone();
    const pos = new THREE.Vector3(
      target.x + 0.35,
      target.y + 3.2 * scale,
      target.z + 5.2 * scale,
    );
    flyTo(pos, target);
  }

  function redrawAllTextures() {
    const pCtx = (plaqueTex.image as HTMLCanvasElement).getContext('2d');
    if (pCtx) {
      drawWallPlaque(pCtx, 1024, 208, currentLang);
      plaqueTex.needsUpdate = true;
    }

    for (const rec of stationMap.values()) {
      const sCtx = (rec.signTexture.image as HTMLCanvasElement).getContext('2d');
      if (sCtx) {
        drawStationSign(sCtx, 640, 128, rec.station, rec.count, currentLang);
        rec.signTexture.needsUpdate = true;
      }
    }

    for (const rec of cardMap.values()) {
      const selected =
        currentSelection?.kind === 'item' && currentSelection.id === rec.item.id;
      const cCtx = (rec.texture.image as HTMLCanvasElement).getContext('2d');
      if (cCtx) {
        drawWorkCard(cCtx, 384, 480, rec.item, currentLang, selected);
        rec.texture.needsUpdate = true;
      }
    }
  }

  function updateSelectionVisuals() {
    for (const [id, rec] of stationMap.entries()) {
      const isSelected =
        (currentSelection?.kind === 'station' && currentSelection.id === id) ||
        (currentSelection?.kind === 'item' &&
          cardMap.get(currentSelection.id)?.item.stationId === id);
      const isHovered =
        hoveredPick?.kind === 'station' && hoveredPick.id === id;
      const mat = rec.outline.material as THREE.LineBasicMaterial;
      mat.opacity = isSelected ? 0.95 : isHovered ? 0.55 : 0;
    }

    for (const [id, rec] of cardMap.entries()) {
      const isSelected =
        currentSelection?.kind === 'item' && currentSelection.id === id;
      const isHovered = hoveredPick?.kind === 'item' && hoveredPick.id === id;
      rec.group.position.y = rec.baseY + (isSelected ? 0.24 : isHovered ? 0.1 : 0);
      const cCtx = (rec.texture.image as HTMLCanvasElement).getContext('2d');
      if (cCtx) {
        drawWorkCard(cCtx, 384, 480, rec.item, currentLang, isSelected);
        rec.texture.needsUpdate = true;
      }
    }
  }

  // Raycasting for hover & click (distinguishing click vs orbit drag)
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let hoveredPick: PickMeta | null = null;
  let downPos: { x: number; y: number } | null = null;

  function pickAtClient(clientX: number, clientY: number): PickMeta | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const hit of hits) {
      const meta = hit.object.userData.pick as PickMeta | undefined;
      if (meta) return meta;
    }
    return null;
  }

  const onPointerDown = (e: PointerEvent) => {
    downPos = { x: e.clientX, y: e.clientY };
    // User dragging cancels scripted fly-to so orbit feels immediate
    animCam = null;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) return;
    const hit = pickAtClient(e.clientX, e.clientY);
    const changed =
      hit?.kind !== hoveredPick?.kind || hit?.id !== hoveredPick?.id;
    if (changed) {
      hoveredPick = hit;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      updateSelectionVisuals();
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!downPos) return;
    const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (dist > 6) return;
    const hit = pickAtClient(e.clientX, e.clientY);
    if (hit) {
      if (hit.kind === 'station') {
        const sid = hit.id as FloorStationId;
        currentSelection = { kind: 'station', id: sid };
        focusStation(sid);
        onSelect(currentSelection);
      } else {
        currentSelection = { kind: 'item', id: hit.id };
        focusItem(hit.id);
        onSelect(currentSelection);
      }
      updateSelectionVisuals();
    }
  };

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    onContextLost();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('webglcontextlost', handleContextLost);

  // Resize observer
  let initialSized = false;
  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (!initialSized) {
      initialSized = true;
      camera.position.copy(overviewPosForAspect());
      controls.target.copy(OVERVIEW_TARGET);
      controls.update();
    }
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // Render loop
  let rafId = 0;
  let lastTime = performance.now();
  let disposed = false;

  function animate(now: number) {
    if (disposed) return;
    rafId = window.requestAnimationFrame(animate);
    const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;

    if (!reducedMotion) {
      chevronOffset = (((chevronOffset + dt * 0.085) % 1) + 1) % 1;
      updateChevrons();
    }

    if (animCam) {
      const t = Math.min(1, (now - animCam.startedAt) / animCam.durationMs);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(animCam.startPos, animCam.endPos, ease);
      controls.target.lerpVectors(animCam.startTarget, animCam.endTarget, ease);
      if (t >= 1) {
        animCam = null;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  }
  rafId = window.requestAnimationFrame(animate);

  function getProjectedPoint(
    kind: 'station' | 'item',
    id: string,
  ): { x: number; y: number } | null {
    let worldPt: THREE.Vector3 | null = null;
    if (kind === 'station') {
      const rec = stationMap.get(id as FloorStationId);
      if (rec) {
        worldPt = new THREE.Vector3(rec.pose.x, PAD_TOP + 0.05, rec.pose.z + 1.15);
      }
    } else {
      const rec = cardMap.get(id);
      if (rec) {
        worldPt = rec.worldPos.clone();
      }
    }
    if (!worldPt) return null;
    const projected = worldPt.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((-projected.y + 1) / 2) * rect.height,
    };
  }

  return {
    focusOverview,
    focusStation,
    focusItem,
    setSelection(selection) {
      currentSelection = selection;
      updateSelectionVisuals();
    },
    setLanguage(lang) {
      if (lang === currentLang) return;
      currentLang = lang;
      redrawAllTextures();
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    getProjectedPoint,
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const m of mats) {
            const withMap = m as THREE.MeshStandardMaterial;
            if (withMap.map) withMap.map.dispose();
            m.dispose();
          }
        }
      });
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    },
  };
}
