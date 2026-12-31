import type * as ThreeNamespace from "three";

export type FeatureSceneId =
  | "terminal_suite"
  | "capital_flow"
  | "calendar"
  | "learn_sensei";

export const SCENE_CYCLE_SECONDS = 14.0;
export const REDUCED_MOTION_TIME = 10.2;

export interface CardPointerInput {
  x: number;
  y: number;
  hovered: boolean;
}

export interface FeatureSceneHandle {
  id: FeatureSceneId;
  scene: ThreeNamespace.Scene;
  camera: ThreeNamespace.PerspectiveCamera;
  update: (elapsedSec: number, pointer: CardPointerInput) => void;
  setTheme: (isDark: boolean) => void;
  setLabels?: (labels: readonly string[]) => void;
}

export interface Feature3DSceneSuite {
  handles: readonly FeatureSceneHandle[];
  dispose: () => void;
}

type ThreeLib = typeof ThreeNamespace;

const COLORS = {
  primary: 0x863bff,
  primaryLight: 0x7c3aed,
  primaryDeep: 0x3b1278,
  lavender: 0xc4b5fd,
  emerald: 0x10b981,
  blue: 0x3b82f6,
  rose: 0xf43f5e,
  amber: 0xf59e0b,
  btcOrange: 0xf7931a,
  ethIndigo: 0x627eea,
  solGreen: 0x14f195,
  goldBright: 0xfbbf24,
  silver: 0xcbd5e1,
  oilDark: 0x1e293b,
  slateDark: 0x94a3b8,
  slateLight: 0x64748b,
  plinthDark: 0x1a1a26,
  plinthLight: 0xededf6,
  tileDark: 0x262636,
  tileLight: 0xdedeea,
  white: 0xffffff,
} as const;

const HUD_FONT = "'Inter', system-ui, -apple-system, sans-serif";

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutQuint(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

export function easeOutBack(t: number, overshoot = 1.65): number {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

function segment(cycle: number, start: number, end: number): number {
  if (end <= start) return cycle >= end ? 1 : 0;
  return clamp01((cycle - start) / (end - start));
}

function staggeredPop(
  cycle: number,
  start: number,
  index: number,
  step: number,
  duration: number,
): number {
  const t = segment(
    cycle,
    start + index * step,
    start + index * step + duration,
  );
  return t <= 0 ? 0.001 : Math.max(0.001, easeOutBack(t));
}

/** Maps elapsed seconds into a 4-act [0, 4) Lottie-style storytelling cycle. */
function loopCycle(elapsedSec: number): number {
  const norm =
    ((elapsedSec % SCENE_CYCLE_SECONDS) + SCENE_CYCLE_SECONDS) %
    SCENE_CYCLE_SECONDS;
  return (norm / SCENE_CYCLE_SECONDS) * 4;
}

function addStudioLighting(
  THREE: ThreeLib,
  scene: ThreeNamespace.Scene,
  rimColor: number,
) {
  const hemi = new THREE.HemisphereLight(COLORS.white, 0x2a1f4d, 0.9);
  const key = new THREE.DirectionalLight(COLORS.white, 2.05);
  key.position.set(6.0, 10.0, 8.0);
  const rim = new THREE.PointLight(rimColor, 3.6, 28);
  rim.position.set(-7.0, 3.5, 6.0);
  const fill = new THREE.PointLight(COLORS.lavender, 1.5, 26);
  fill.position.set(7.0, -2.0, 6.0);
  scene.add(hemi, key, rim, fill);
}

function createCamera(THREE: ThreeLib) {
  const camera = new THREE.PerspectiveCamera(38, 2.6, 0.1, 70);
  camera.position.set(0, 0.68, 6.4);
  camera.lookAt(0, -0.04, 0);
  return camera;
}

function computeFitZ(
  camera: ThreeNamespace.PerspectiveCamera,
  contentW: number,
  contentH: number,
  frontZ = 0.85,
  padW = 1.14,
  padH = 1.24,
): number {
  const tanHalfV = Math.tan((camera.fov * Math.PI) / 360);
  const aspect = Math.max(1.0, camera.aspect || 2.6);
  const zH = (contentH / 2 / tanHalfV) * padH;
  const zW = (contentW / 2 / (tanHalfV * aspect)) * padW;
  return Math.max(zH, zW) + frontZ;
}

/** Uniform centered studio camera with smooth pointer parallax across all 4 scenes. */
function applyCameraParallax(
  camera: ThreeNamespace.PerspectiveCamera,
  baseY: number,
  baseZ: number,
  targetY: number,
  pointer: CardPointerInput,
) {
  const goalX = pointer.hovered ? pointer.x * 0.65 : 0;
  const goalY = baseY + (pointer.hovered ? -pointer.y * 0.26 : 0);
  camera.position.x += (goalX - camera.position.x) * 0.08;
  camera.position.y += (goalY - camera.position.y) * 0.08;
  camera.position.z = baseZ;
  camera.lookAt(0, targetY, 0);
}

function applyEntranceScale(
  root: ThreeNamespace.Object3D,
  elapsedSec: number,
) {
  const t = easeOutCubic(clamp01(elapsedSec / 0.45));
  root.scale.setScalar(0.92 + t * 0.08);
}

function roundedRectShape(
  THREE: ThreeLib,
  width: number,
  height: number,
  radius: number,
): ThreeNamespace.Shape {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function createRoundedSlabGeo(
  THREE: ThreeLib,
  width: number,
  height: number,
  radius: number,
  depth = 0.2,
): ThreeNamespace.ExtrudeGeometry {
  const shape = roundedRectShape(THREE, width, height, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.024,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  return geo;
}

function createIsoPlinth(
  THREE: ThreeLib,
  width: number,
  depth: number,
  thickness: number,
  mat: ThreeNamespace.Material,
  edgeColor: number,
  disposables: { dispose: () => void }[],
): ThreeNamespace.Group {
  const group = new THREE.Group();
  const geo = createRoundedSlabGeo(THREE, width, depth, 0.22, thickness);
  geo.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(geo, mat));

  const edgeGeo = new THREE.EdgesGeometry(geo, 30);
  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeColor,
    transparent: true,
    opacity: 0.4,
  });
  group.add(new THREE.LineSegments(edgeGeo, edgeMat));
  disposables.push(geo, edgeGeo, edgeMat);
  return group;
}

function createStudioFloorShadow(
  THREE: ThreeLib,
  width: number,
  depth: number,
  disposables: { dispose: () => void }[],
  themeCallbacks: ((isDark: boolean) => void)[],
): ThreeNamespace.Mesh {
  const geo = new THREE.PlaneGeometry(width, depth);
  disposables.push(geo);

  if (typeof document === "undefined") {
    const fallbackMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
    });
    disposables.push(fallbackMat);
    const m = new THREE.Mesh(geo, fallbackMat);
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  disposables.push(tex, mat);

  const redraw = (isDark: boolean) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 128);
    const grad = ctx.createRadialGradient(128, 64, 8, 128, 64, 120);
    grad.addColorStop(
      0,
      isDark ? "rgba(134, 59, 255, 0.24)" : "rgba(124, 58, 237, 0.14)",
    );
    grad.addColorStop(
      0.55,
      isDark ? "rgba(10, 10, 16, 0.28)" : "rgba(24, 24, 36, 0.08)",
    );
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    tex.needsUpdate = true;
  };
  redraw(true);
  themeCallbacks.push(redraw);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -1.32;
  return mesh;
}

function createHeroCrystal(
  THREE: ThreeLib,
  radius: number,
  disposables: { dispose: () => void }[],
  colorHex: number = COLORS.primary,
  emissiveHex: number = COLORS.primaryDeep,
): ThreeNamespace.Mesh {
  const geo = new THREE.OctahedronGeometry(radius, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.48,
    roughness: 0.18,
    metalness: 0.44,
  });
  disposables.push(geo, mat);
  return new THREE.Mesh(geo, mat);
}

function createIngot(
  THREE: ThreeLib,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  colorHex: number,
  emissiveHex: number,
  disposables: { dispose: () => void }[],
): ThreeNamespace.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-0.24 * scaleX, -0.09 * scaleY);
  shape.lineTo(0.24 * scaleX, -0.09 * scaleY);
  shape.lineTo(0.17 * scaleX, 0.09 * scaleY);
  shape.lineTo(-0.17 * scaleX, 0.09 * scaleY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2 * scaleZ,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.center();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.28,
    roughness: 0.18,
    metalness: 0.74,
  });
  disposables.push(geo, mat);
  return new THREE.Mesh(geo, mat);
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

/** Pixel-true CanvasTexture plate deriving pixelH from world aspect ratio. */
function createHudPlate(
  THREE: ThreeLib,
  width: number,
  height: number,
  pixelW: number,
  draw: (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    isDark: boolean,
  ) => void,
  disposables: { dispose: () => void }[],
  themeCallbacks: ((isDark: boolean) => void)[],
): ThreeNamespace.Mesh {
  const pixelH = Math.max(32, Math.round(pixelW * (height / width)));
  const geo = new THREE.PlaneGeometry(width, height);
  disposables.push(geo);

  if (typeof document === "undefined") {
    const fallbackMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
    });
    disposables.push(fallbackMat);
    return new THREE.Mesh(geo, fallbackMat);
  }

  const canvas = document.createElement("canvas");
  canvas.width = pixelW;
  canvas.height = pixelH;
  const ctx = canvas.getContext("2d");

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  disposables.push(texture, mat);

  const redraw = (isDark: boolean) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, pixelW, pixelH);
    draw(ctx, pixelW, pixelH, isDark);
    texture.needsUpdate = true;
  };
  redraw(true);
  themeCallbacks.push(redraw);

  return new THREE.Mesh(geo, mat);
}

function drawPillHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isDark: boolean,
  label: string,
  accentHex: string,
  dotHex?: string,
) {
  const pad = 5;
  ctx.fillStyle = isDark ? "rgba(18, 18, 26, 0.95)" : "rgba(255, 255, 255, 0.98)";
  fillRoundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, (h - pad * 2) / 2);

  ctx.lineWidth = 3;
  ctx.strokeStyle = accentHex;
  strokeRoundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, (h - pad * 2) / 2);

  ctx.font = `700 ${Math.round(h * 0.44)}px ${HUD_FONT}`;
  ctx.textBaseline = "middle";
  if (dotHex) {
    ctx.fillStyle = dotHex;
    ctx.beginPath();
    ctx.arc(pad + h * 0.38, h / 2, h * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b";
    ctx.textAlign = "left";
    ctx.fillText(label, pad + h * 0.64, h / 2 + 1);
  } else {
    ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b";
    ctx.textAlign = "center";
    ctx.fillText(label, w / 2, h / 2 + 1);
  }
}

function createAssetCoin(
  THREE: ThreeLib,
  radius: number,
  colorHex: number,
  label: string,
  disposables: { dispose: () => void }[],
  themeCallbacks: ((isDark: boolean) => void)[],
  textColor = "#ffffff",
): ThreeNamespace.Group {
  const group = new THREE.Group();
  const geo = new THREE.CylinderGeometry(radius, radius, 0.08, 28);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.32,
  });
  const coin = new THREE.Mesh(geo, mat);
  coin.rotation.x = Math.PI / 2;
  group.add(coin);
  disposables.push(geo, mat);

  const labelPlate = createHudPlate(
    THREE,
    radius * 1.55,
    radius * 0.85,
    180,
    (ctx, w, h) => {
      ctx.font = `800 ${Math.round(h * 0.54)}px ${HUD_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = textColor;
      ctx.fillText(label, w / 2, h / 2 + 1);
    },
    disposables,
    themeCallbacks,
  );
  labelPlate.position.z = 0.048;
  group.add(labelPlate);

  return group;
}

function createTickerTower(
  THREE: ThreeLib,
  width: number,
  height: number,
  depth: number,
  colorHex: number,
  emissiveHex: number,
  ticker: string,
  disposables: { dispose: () => void }[],
  themeCallbacks: ((isDark: boolean) => void)[],
): ThreeNamespace.Group {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(width, height, depth);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.34,
    roughness: 0.2,
    metalness: 0.36,
  });
  const edgeGeo = new THREE.EdgesGeometry(geo);
  const edgeMat = new THREE.LineBasicMaterial({
    color: COLORS.white,
    transparent: true,
    opacity: 0.42,
  });
  group.add(new THREE.Mesh(geo, mat), new THREE.LineSegments(edgeGeo, edgeMat));
  disposables.push(geo, mat, edgeGeo, edgeMat);

  const tag = createHudPlate(
    THREE,
    width * 0.94,
    0.13,
    140,
    (ctx, w, h) => {
      ctx.font = `800 ${Math.round(h * 0.62)}px ${HUD_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ticker, w / 2, h / 2 + 1);
    },
    disposables,
    themeCallbacks,
  );
  tag.position.set(0, height * 0.26, depth / 2 + 0.014);
  group.add(tag);

  return group;
}

/**
 * Scene 1: Terminal Sinyal Otomatis (Uniform Straight Studio Angle)
 * Floating glass plinth + 10 chunky glossy 3D capsule candlesticks swept by
 * a translucent violet scan plane + volumetric 3D TP/SL prisms + 2-step animated
 * Trailing Stop with sculpted 3D Lock Shield + right 3D Stacked Journal Ledger Tray.
 */
function buildTerminalSuiteScene(
  THREE: ThreeLib,
  disposables: { dispose: () => void }[],
): FeatureSceneHandle {
  const scene = new THREE.Scene();
  const camera = createCamera(THREE);
  addStudioLighting(THREE, scene, COLORS.primary);
  const themeCallbacks: ((isDark: boolean) => void)[] = [];

  const root = new THREE.Group();
  scene.add(root);

  root.add(createStudioFloorShadow(THREE, 8.2, 3.4, disposables, themeCallbacks));

  const plinthMat = new THREE.MeshStandardMaterial({
    color: COLORS.plinthDark,
    roughness: 0.26,
    metalness: 0.28,
    transparent: true,
    opacity: 0.88,
  });
  const tileMat = new THREE.MeshStandardMaterial({
    color: COLORS.tileDark,
    roughness: 0.24,
    metalness: 0.28,
  });
  disposables.push(plinthMat, tileMat);

  const plinth = createIsoPlinth(
    THREE,
    5.0,
    1.95,
    0.2,
    plinthMat,
    COLORS.primary,
    disposables,
  );
  plinth.position.set(-0.78, -0.96, 0);
  root.add(plinth);

  const scanGeo = new THREE.BoxGeometry(0.06, 1.8, 1.65);
  const scanMat = new THREE.MeshBasicMaterial({
    color: COLORS.primary,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const scanPlane = new THREE.Mesh(scanGeo, scanMat);
  scanPlane.position.set(-3.0, 0.05, 0);
  root.add(scanPlane);
  disposables.push(scanGeo, scanMat);

  // Volumetric 3D Translucent TP & SL Glass Prisms
  const zoneW = 2.6;
  const tpGeo = new THREE.BoxGeometry(zoneW, 0.94, 0.88);
  tpGeo.translate(zoneW / 2, 0, 0);
  const tpMat = new THREE.MeshStandardMaterial({
    color: COLORS.emerald,
    emissive: COLORS.emerald,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const tpEdgeGeo = new THREE.EdgesGeometry(tpGeo);
  const tpEdgeMat = new THREE.LineBasicMaterial({
    color: COLORS.emerald,
    transparent: true,
    opacity: 0.56,
  });
  const tpZone = new THREE.Group();
  tpZone.add(
    new THREE.Mesh(tpGeo, tpMat),
    new THREE.LineSegments(tpEdgeGeo, tpEdgeMat),
  );
  tpZone.position.set(-1.26, 0.36, 0);
  root.add(tpZone);

  const slGeo = new THREE.BoxGeometry(zoneW, 0.44, 0.88);
  slGeo.translate(zoneW / 2, 0, 0);
  const slMat = new THREE.MeshStandardMaterial({
    color: COLORS.rose,
    emissive: COLORS.rose,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
  });
  const slEdgeGeo = new THREE.EdgesGeometry(slGeo);
  const slEdgeMat = new THREE.LineBasicMaterial({
    color: COLORS.rose,
    transparent: true,
    opacity: 0.52,
  });
  const slZone = new THREE.Group();
  slZone.add(
    new THREE.Mesh(slGeo, slMat),
    new THREE.LineSegments(slEdgeGeo, slEdgeMat),
  );
  slZone.position.set(-1.26, -0.34, 0);
  root.add(slZone);
  disposables.push(
    tpGeo,
    tpMat,
    tpEdgeGeo,
    tpEdgeMat,
    slGeo,
    slMat,
    slEdgeGeo,
    slEdgeMat,
  );

  // 10 Chunky Glossy 3D Capsule Candlesticks + Volume Cubes
  const candleSpecs = [
    { x: -2.84, y: 0.16, h: 0.28, w: 0.52, v: 0.18, tone: "rose" as const },
    { x: -2.4, y: 0.0, h: 0.24, w: 0.46, v: 0.15, tone: "rose" as const },
    { x: -1.96, y: -0.18, h: 0.16, w: 0.38, v: 0.12, tone: "slate" as const },
    { x: -1.52, y: -0.02, h: 0.3, w: 0.54, v: 0.26, tone: "emerald" as const },
    { x: -1.08, y: 0.16, h: 0.34, w: 0.58, v: 0.3, tone: "emerald" as const },
    { x: -0.64, y: 0.34, h: 0.36, w: 0.62, v: 0.34, tone: "emerald" as const },
    { x: -0.2, y: 0.26, h: 0.18, w: 0.4, v: 0.16, tone: "rose" as const },
    { x: 0.24, y: 0.46, h: 0.36, w: 0.62, v: 0.36, tone: "emerald" as const },
    { x: 0.68, y: 0.64, h: 0.38, w: 0.64, v: 0.38, tone: "emerald" as const },
    { x: 1.12, y: 0.78, h: 0.32, w: 0.56, v: 0.28, tone: "emerald" as const },
  ];

  const wickGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
  const volGeo = new THREE.BoxGeometry(0.16, 1, 0.16);
  volGeo.translate(0, 0.5, 0);
  disposables.push(wickGeo, volGeo);

  const candles = candleSpecs.map((spec) => {
    const color =
      spec.tone === "emerald"
        ? COLORS.emerald
        : spec.tone === "rose"
          ? COLORS.rose
          : COLORS.slateDark;
    const bodyGeo = new THREE.CapsuleGeometry(0.095, spec.h, 8, 16);
    const bodyMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: spec.tone === "emerald" ? 0.34 : 0.22,
      roughness: 0.18,
      metalness: 0.24,
    });
    const wickMat = new THREE.MeshStandardMaterial({
      color: COLORS.slateDark,
      roughness: 0.32,
      metalness: 0.58,
    });
    const volMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0.55,
    });
    disposables.push(bodyGeo, bodyMat, wickMat, volMat);

    const g = new THREE.Group();
    g.add(new THREE.Mesh(bodyGeo, bodyMat));
    const wick = new THREE.Mesh(wickGeo, wickMat);
    wick.scale.y = spec.w;
    g.add(wick);
    g.position.set(spec.x, spec.y, 0.1);
    root.add(g);

    const vol = new THREE.Mesh(volGeo, volMat);
    vol.position.set(spec.x, -0.84, 0.56);
    root.add(vol);

    return {
      g,
      vol,
      vHeight: spec.v,
      isSlate: spec.tone === "slate",
      bodyMat,
      volMat,
    };
  });

  // Entry Rail + Dynamic 2-Step Trailing Stop Beam + Sculpted 3D Lock Shield Prism
  const railGeo = new THREE.CylinderGeometry(0.024, 0.024, zoneW, 12);
  railGeo.rotateZ(Math.PI / 2);
  railGeo.translate(zoneW / 2, 0, 0);
  const entryRailMat = new THREE.MeshStandardMaterial({
    color: COLORS.primary,
    emissive: COLORS.primary,
    emissiveIntensity: 0.58,
  });
  const entryRail = new THREE.Mesh(railGeo, entryRailMat);
  entryRail.position.set(-1.26, -0.12, 0.5);
  root.add(entryRail);

  const stopRailMat = new THREE.MeshStandardMaterial({
    color: COLORS.rose,
    emissive: COLORS.rose,
    emissiveIntensity: 0.58,
  });
  const stopRail = new THREE.Mesh(railGeo, stopRailMat);
  stopRail.position.set(-1.26, -0.56, 0.52);
  root.add(stopRail);

  const shieldGeo = createRoundedSlabGeo(THREE, 0.34, 0.4, 0.1, 0.14);
  const shieldMat = new THREE.MeshStandardMaterial({
    color: COLORS.rose,
    emissive: COLORS.rose,
    emissiveIntensity: 0.42,
    roughness: 0.18,
    metalness: 0.45,
  });
  const shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.position.set(1.38, -0.56, 0.52);
  root.add(shield);
  disposables.push(railGeo, entryRailMat, stopRailMat, shieldGeo, shieldMat);

  const entryPill = createHudPlate(
    THREE,
    1.04,
    0.3,
    260,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "LONG", "#863bff", "#863bff"),
    disposables,
    themeCallbacks,
  );
  entryPill.position.set(-1.82, -0.12, 0.72);
  root.add(entryPill);

  const tp1Pill = createHudPlate(
    THREE,
    0.66,
    0.28,
    170,
    (ctx, w, h, isDark) => drawPillHud(ctx, w, h, isDark, "TP1", "#10b981"),
    disposables,
    themeCallbacks,
  );
  tp1Pill.position.set(-0.64, 0.88, 0.5);
  root.add(tp1Pill);

  const tp2Pill = createHudPlate(
    THREE,
    0.66,
    0.28,
    170,
    (ctx, w, h, isDark) => drawPillHud(ctx, w, h, isDark, "TP2", "#10b981"),
    disposables,
    themeCallbacks,
  );
  tp2Pill.position.set(0.68, 1.16, 0.5);
  root.add(tp2Pill);

  const trailPill = createHudPlate(
    THREE,
    1.24,
    0.28,
    300,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "TRAIL LOCK", "#10b981"),
    disposables,
    themeCallbacks,
  );
  trailPill.position.set(1.42, 0.24, 0.72);
  root.add(trailPill);

  const hitGeo = new THREE.TorusGeometry(0.24, 0.02, 12, 36);
  const hit1Mat = new THREE.MeshBasicMaterial({
    color: COLORS.emerald,
    transparent: true,
    opacity: 0,
  });
  const hit2Mat = new THREE.MeshBasicMaterial({
    color: COLORS.emerald,
    transparent: true,
    opacity: 0,
  });
  const hit1 = new THREE.Mesh(hitGeo, hit1Mat);
  hit1.position.set(-0.64, 0.34, 0.34);
  const hit2 = new THREE.Mesh(hitGeo, hit2Mat);
  hit2.position.set(0.68, 0.64, 0.34);
  root.add(hit1, hit2);
  disposables.push(hitGeo, hit1Mat, hit2Mat);

  // Right Flank: Stacked 3D Glossy Auto-Journal Ledger Tray
  const ledgerGroup = new THREE.Group();
  ledgerGroup.position.set(2.74, -0.78, 0.12);
  root.add(ledgerGroup);

  const ledgerGeo = createRoundedSlabGeo(THREE, 1.38, 1.04, 0.14, 0.16);
  ledgerGeo.rotateX(Math.PI / 2);
  disposables.push(ledgerGeo);

  for (let k = 0; k < 3; k++) {
    const tMesh = new THREE.Mesh(ledgerGeo, tileMat);
    tMesh.position.y = k * 0.26;
    ledgerGroup.add(tMesh);
  }

  const freshTileMat = new THREE.MeshStandardMaterial({
    color: COLORS.emerald,
    emissive: 0x065f46,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.32,
  });
  const freshTile = new THREE.Mesh(ledgerGeo, freshTileMat);
  freshTile.position.y = 0.78;
  ledgerGroup.add(freshTile);
  disposables.push(freshTileMat);

  const profitPill = createHudPlate(
    THREE,
    1.48,
    0.32,
    360,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "+3.2R LOGGED", "#10b981", "#10b981"),
    disposables,
    themeCallbacks,
  );
  profitPill.position.set(0, 1.36, 0.34);
  ledgerGroup.add(profitPill);

  const arcCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(1.12, 0.8, 0.16),
    new THREE.Vector3(1.74, 1.24, 0.34),
    new THREE.Vector3(2.38, 0.78, 0.26),
    new THREE.Vector3(2.74, 0.08, 0.12),
  );
  const arcGeo = new THREE.TubeGeometry(arcCurve, 28, 0.022, 8, false);
  const arcMat = new THREE.MeshBasicMaterial({
    color: COLORS.emerald,
    transparent: true,
    opacity: 0.84,
  });
  const arcCount = arcGeo.index ? arcGeo.index.count : 0;
  root.add(new THREE.Mesh(arcGeo, arcMat));

  const orbGeo = new THREE.SphereGeometry(0.068, 12, 12);
  const orbMat = new THREE.MeshBasicMaterial({ color: COLORS.emerald });
  const arcOrb = new THREE.Mesh(orbGeo, orbMat);
  root.add(arcOrb);
  disposables.push(arcGeo, arcMat, orbGeo, orbMat);

  return {
    id: "terminal_suite",
    scene,
    camera,
    update: (elapsedSec, pointer) => {
      const cycle = loopCycle(elapsedSec);
      const fitZ = computeFitZ(camera, 7.6, 2.7, 0.9);
      applyCameraParallax(camera, 0.68, fitZ, -0.04, pointer);
      applyEntranceScale(root, elapsedSec);

      root.position.y = Math.sin(elapsedSec * 0.95) * 0.04;

      const scanT = easeInOutQuint(segment(cycle, 0.04, 1.05));
      scanPlane.position.x = -3.0 + scanT * 4.35;
      scanMat.opacity =
        cycle < 1.15
          ? 0.24
          : Math.max(0, 0.24 * (1 - segment(cycle, 1.15, 1.45)));

      candles.forEach((c, idx) => {
        const pop = staggeredPop(cycle, 0.06, idx, 0.075, 0.34);
        c.g.visible = pop > 0.01;
        c.g.scale.set(1, Math.max(0.001, pop), 1);
        c.vol.visible = pop > 0.01;
        c.vol.scale.y = Math.max(0.001, c.vHeight * Math.min(1, pop));
      });

      const entryReveal = easeOutBack(segment(cycle, 0.78, 1.28));
      const zScale = Math.max(0.001, Math.min(1, entryReveal));
      const showEntry = entryReveal > 0.01;
      tpZone.visible = showEntry;
      slZone.visible = showEntry;
      entryRail.visible = showEntry;
      entryPill.visible = showEntry;
      tpZone.scale.set(zScale, 1, 1);
      slZone.scale.set(zScale, 1, 1);
      entryRail.scale.set(zScale, 1, 1);
      entryPill.scale.setScalar(Math.max(0.001, entryReveal));

      const tp1Pop = staggeredPop(cycle, 1.48, 0, 0.1, 0.34);
      tp1Pill.visible = tp1Pop > 0.01;
      tp1Pill.scale.setScalar(tp1Pop);
      const tp2Pop = staggeredPop(cycle, 2.18, 0, 0.1, 0.34);
      tp2Pill.visible = tp2Pop > 0.01;
      tp2Pill.scale.setScalar(tp2Pop);

      const p1 = easeOutCubic(segment(cycle, 1.48, 2.04));
      hit1.visible = cycle >= 1.48 && cycle <= 2.08;
      hit1.scale.setScalar(0.55 + p1 * 1.55);
      hit1Mat.opacity = hit1.visible ? (1 - p1) * 0.85 : 0;

      const p2 = easeOutCubic(segment(cycle, 2.18, 2.74));
      hit2.visible = cycle >= 2.18 && cycle <= 2.78;
      hit2.scale.setScalar(0.55 + p2 * 1.55);
      hit2Mat.opacity = hit2.visible ? (1 - p2) * 0.85 : 0;

      const j1 = easeOutBack(segment(cycle, 1.62, 2.04));
      const j2 = easeOutBack(segment(cycle, 2.3, 2.72));
      const stopY = -0.56 + j1 * 0.44 + j2 * 0.4;
      stopRail.visible = showEntry;
      stopRail.scale.set(zScale, 1, 1);
      stopRail.position.y = stopY;
      shield.visible = showEntry;
      shield.position.y = stopY;
      shield.scale.setScalar(Math.max(0.001, entryReveal));

      const trailing = cycle >= 1.76;
      const railHex = trailing ? COLORS.emerald : COLORS.rose;
      stopRailMat.color.setHex(railHex);
      stopRailMat.emissive.setHex(railHex);
      shieldMat.color.setHex(railHex);
      shieldMat.emissive.setHex(railHex);
      trailPill.visible = trailing && j1 > 0.01;
      trailPill.position.y = stopY + 0.42;
      trailPill.scale.setScalar(trailing ? Math.max(0.001, j1) : 0.001);

      const aProg = easeInOutQuint(segment(cycle, 2.4, 2.9));
      arcGeo.setDrawRange(0, Math.floor(arcCount * aProg));
      if (cycle >= 2.45) {
        arcOrb.visible = true;
        const u = (elapsedSec * 0.88) % 1;
        arcOrb.position.copy(arcCurve.getPointAt(u));
        arcOrb.scale.setScalar(0.75 + Math.sin(u * Math.PI) * 0.48);
      } else {
        arcOrb.visible = false;
      }

      const fPop = easeOutBack(segment(cycle, 2.68, 3.16));
      freshTile.visible = fPop > 0.01;
      freshTile.scale.setScalar(Math.max(0.001, Math.min(1, fPop)));
      freshTile.position.y = 0.78 + (1 - Math.min(1, fPop)) * 0.75;
      const pPop = staggeredPop(cycle, 2.95, 0, 0.1, 0.36);
      profitPill.visible = pPop > 0.01;
      profitPill.scale.setScalar(pPop);
    },
    setTheme: (isDark) => {
      plinthMat.color.setHex(isDark ? COLORS.plinthDark : COLORS.plinthLight);
      plinthMat.opacity = isDark ? 0.88 : 0.94;
      tileMat.color.setHex(isDark ? COLORS.tileDark : COLORS.tileLight);
      const slateHex = isDark ? COLORS.slateDark : COLORS.slateLight;
      for (const c of candles) {
        if (c.isSlate) {
          c.bodyMat.color.setHex(slateHex);
          c.bodyMat.emissive.setHex(slateHex);
          c.volMat.color.setHex(slateHex);
        }
      }
      themeCallbacks.forEach((cb) => cb(isDark));
    },
  };
}

/**
 * Scene 2: Arus Dana Multi Aset (Uniform Straight Studio Angle)
 * Rear Liquidity Prism Hub + 5 sweeping comet conduits + 5 rich neutral
 * multi-symbol 3D clusters (Kripto: BTC/ETH/SOL coins, Saham AS: AAPL/NVDA/MSFT
 * towers, Saham ID: BBCA/BBRI/TLKM towers, Komoditas: Gold ingots + Oil barrel +
 * Silver bar, Valas: USD/EUR/JPY discs) with dynamic Terminal asset labels.
 */
function buildCapitalFlowScene(
  THREE: ThreeLib,
  disposables: { dispose: () => void }[],
): FeatureSceneHandle {
  const scene = new THREE.Scene();
  const camera = createCamera(THREE);
  addStudioLighting(THREE, scene, COLORS.primary);
  const themeCallbacks: ((isDark: boolean) => void)[] = [];

  const root = new THREE.Group();
  scene.add(root);

  root.add(createStudioFloorShadow(THREE, 8.8, 3.6, disposables, themeCallbacks));

  let isDarkState = true;
  const activeLabels = ["Kripto", "Saham AS", "Saham ID", "Komoditas", "Valas"];

  const plinthMat = new THREE.MeshStandardMaterial({
    color: COLORS.plinthDark,
    roughness: 0.26,
    metalness: 0.28,
    transparent: true,
    opacity: 0.88,
  });
  disposables.push(plinthMat);

  // Rear Sculpted 3D Liquidity Crystal Reactor (Opsi B2)
  const hubGroup = new THREE.Group();
  hubGroup.position.set(0, 0.88, -0.32);
  root.add(hubGroup);

  const dishGeo = new THREE.CylinderGeometry(0.76, 0.92, 0.16, 32);
  const dishMesh = new THREE.Mesh(dishGeo, plinthMat);
  dishMesh.position.y = -0.18;
  hubGroup.add(dishMesh);

  const recessGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.175, 28);
  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x0d0d18,
    roughness: 0.34,
    metalness: 0.32,
  });
  const recessMesh = new THREE.Mesh(recessGeo, recessMat);
  recessMesh.position.y = -0.16;
  hubGroup.add(recessMesh);

  const reactorRingGeo = new THREE.TorusGeometry(0.84, 0.036, 12, 42);
  const reactorRingMat = new THREE.MeshStandardMaterial({
    color: COLORS.emerald,
    emissive: COLORS.emerald,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.5,
  });
  const reactorRing = new THREE.Mesh(reactorRingGeo, reactorRingMat);
  reactorRing.rotation.x = Math.PI / 2;
  reactorRing.position.y = -0.14;
  hubGroup.add(reactorRing);

  const nozzleGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.12, 12);
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: COLORS.slateDark,
    roughness: 0.26,
    metalness: 0.65,
  });
  [-0.72, -0.36, 0, 0.36, 0.72].forEach((nx) => {
    const noz = new THREE.Mesh(nozzleGeo, nozzleMat);
    noz.position.set(nx, -0.28, 0.08);
    hubGroup.add(noz);
  });

  // Hero-style Floating Octahedron Core whose color morphs with active regime
  const reactorCoreGroup = new THREE.Group();
  reactorCoreGroup.position.set(0, 0.28, 0);
  hubGroup.add(reactorCoreGroup);

  const reactorCoreGeo = new THREE.OctahedronGeometry(0.36, 0);
  const reactorCoreMat = new THREE.MeshStandardMaterial({
    color: COLORS.emerald,
    emissive: 0x065f46,
    emissiveIntensity: 0.48,
    roughness: 0.14,
    metalness: 0.42,
  });
  const reactorCoreMesh = new THREE.Mesh(reactorCoreGeo, reactorCoreMat);
  reactorCoreMesh.scale.set(0.88, 1.24, 0.88);
  const reactorEdgeGeo = new THREE.EdgesGeometry(reactorCoreGeo);
  const reactorEdgeMat = new THREE.LineBasicMaterial({
    color: COLORS.white,
    transparent: true,
    opacity: 0.56,
  });
  const reactorEdge = new THREE.LineSegments(reactorEdgeGeo, reactorEdgeMat);
  reactorEdge.scale.set(0.88, 1.24, 0.88);
  reactorCoreGroup.add(reactorCoreMesh, reactorEdge);

  disposables.push(
    dishGeo,
    recessGeo,
    recessMat,
    reactorRingGeo,
    reactorRingMat,
    nozzleGeo,
    nozzleMat,
    reactorCoreGeo,
    reactorCoreMat,
    reactorEdgeGeo,
    reactorEdgeMat,
  );

  const regimeSpecs = [
    {
      label: "RISK ON",
      accent: "#10b981",
      hex: COLORS.emerald,
      emissive: 0x065f46,
    },
    {
      label: "BALANCED",
      accent: "#f59e0b",
      hex: COLORS.amber,
      emissive: 0x78350f,
    },
    {
      label: "RISK OFF",
      accent: "#863bff",
      hex: COLORS.primary,
      emissive: COLORS.primaryDeep,
    },
  ];
  const regimePills = regimeSpecs.map((spec) => {
    const plate = createHudPlate(
      THREE,
      1.56,
      0.34,
      360,
      (ctx, w, h, isDark) =>
        drawPillHud(ctx, w, h, isDark, spec.label, spec.accent, spec.accent),
      disposables,
      themeCallbacks,
    );
    plate.position.set(0, -0.22, 0.96);
    hubGroup.add(plate);
    return plate;
  });

  // 5 Panoramic Multi-Symbol Asset Stations synced to Terminal asset_types
  const assetSpecs = [
    { x: -3.28, z: 0.38, kind: "crypto" as const },
    { x: -1.64, z: 0.12, kind: "us_stock" as const },
    { x: 0, z: -0.04, kind: "id_stock" as const },
    { x: 1.64, z: 0.12, kind: "commodity" as const },
    { x: 3.28, z: 0.38, kind: "forex" as const },
  ];

  const regimes: readonly (readonly number[])[] = [
    [0.96, 0.85, 0.54, 0.28, 0.24],
    [0.56, 0.58, 0.54, 0.56, 0.54],
    [0.24, 0.28, 0.44, 0.96, 0.85],
  ];

  const podiumGeo = createRoundedSlabGeo(THREE, 1.32, 0.92, 0.14, 0.2);
  podiumGeo.rotateX(Math.PI / 2);
  const glassTubeGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.88, 24, 1, true);
  const glassTubeMat = new THREE.MeshStandardMaterial({
    color: COLORS.lavender,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const colGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.82, 20);
  colGeo.translate(0, 0.41, 0);
  const pearlGeo = new THREE.SphereGeometry(0.062, 12, 12);
  const arrRippleGeo = new THREE.TorusGeometry(0.32, 0.018, 10, 36);
  disposables.push(
    podiumGeo,
    glassTubeGeo,
    glassTubeMat,
    colGeo,
    pearlGeo,
    arrRippleGeo,
  );

  const channels = assetSpecs.map((spec, idx) => {
    const startX = spec.x * 0.22;
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(startX, 0.56, -0.24),
      new THREE.Vector3(startX * 1.4, 0.28, spec.z * 0.32),
      new THREE.Vector3(spec.x, 0.26, spec.z * 0.85),
      new THREE.Vector3(spec.x, -0.04, spec.z),
    );
    const pipeGeo = new THREE.TubeGeometry(curve, 36, 0.022, 8, false);
    const pipeMat = new THREE.MeshBasicMaterial({
      color: COLORS.primary,
      transparent: true,
      opacity: 0.46,
    });
    const pipeCount = pipeGeo.index ? pipeGeo.index.count : 0;
    root.add(new THREE.Mesh(pipeGeo, pipeMat));

    const pearls = [0, 0.33, 0.66].map((offset) => {
      const pMat = new THREE.MeshBasicMaterial({
        color: COLORS.lavender,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(pearlGeo, pMat);
      root.add(mesh);
      disposables.push(pMat);
      return { mesh, mat: pMat, offset };
    });

    const station = new THREE.Group();
    station.position.set(spec.x, -1.04, spec.z);
    root.add(station);

    station.add(new THREE.Mesh(podiumGeo, plinthMat));

    const fillMat = new THREE.MeshStandardMaterial({
      color: COLORS.emerald,
      emissive: COLORS.emerald,
      emissiveIntensity: 0.38,
      roughness: 0.2,
      metalness: 0.24,
    });

    const glassHousing = new THREE.Mesh(glassTubeGeo, glassTubeMat);
    glassHousing.position.y = 0.54;
    station.add(glassHousing);

    const col = new THREE.Mesh(colGeo, fillMat);
    col.position.y = 0.12;
    station.add(col);

    const arrRippleMat = new THREE.MeshBasicMaterial({
      color: COLORS.emerald,
      transparent: true,
      opacity: 0,
    });
    const arrRipple = new THREE.Mesh(arrRippleGeo, arrRippleMat);
    arrRipple.rotation.x = Math.PI / 2;
    arrRipple.position.y = 0.15;
    station.add(arrRipple);
    disposables.push(arrRippleMat);

    // Rich Neutral Multi-Symbol 3D Asset Cluster (always readable forward)
    const cluster = new THREE.Group();
    if (spec.kind === "crypto") {
      // Multi-crypto coin cluster (Opsi C1): authentic BTC orange, ETH indigo, solid SOL green
      const eth = createAssetCoin(
        THREE,
        0.22,
        COLORS.ethIndigo,
        "ETH",
        disposables,
        themeCallbacks,
      );
      eth.position.set(-0.26, -0.06, -0.06);
      const sol = createAssetCoin(
        THREE,
        0.22,
        COLORS.solGreen,
        "SOL",
        disposables,
        themeCallbacks,
        "#09090b",
      );
      sol.position.set(0.26, -0.08, -0.04);
      const btc = createAssetCoin(
        THREE,
        0.24,
        COLORS.btcOrange,
        "BTC",
        disposables,
        themeCallbacks,
      );
      btc.position.set(0, 0.16, 0.12);
      const miniGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 18);
      const miniMat = new THREE.MeshStandardMaterial({
        color: COLORS.silver,
        roughness: 0.2,
        metalness: 0.7,
      });
      const m1 = new THREE.Mesh(miniGeo, miniMat);
      m1.rotation.x = Math.PI / 2;
      m1.position.set(-0.34, 0.22, -0.14);
      const m2 = new THREE.Mesh(miniGeo, miniMat);
      m2.rotation.x = Math.PI / 2;
      m2.position.set(0.34, 0.18, -0.14);
      disposables.push(miniGeo, miniMat);
      cluster.add(eth, sol, btc, m1, m2);
    } else if (spec.kind === "us_stock") {
      // US Stock multi-ticker 3D towers: AAPL, NVDA, MSFT
      const t1 = createTickerTower(
        THREE,
        0.24,
        0.38,
        0.18,
        COLORS.emerald,
        0x065f46,
        "AAPL",
        disposables,
        themeCallbacks,
      );
      t1.position.set(-0.28, -0.06, -0.04);
      const t2 = createTickerTower(
        THREE,
        0.26,
        0.58,
        0.2,
        COLORS.blue,
        0x1e3a8a,
        "NVDA",
        disposables,
        themeCallbacks,
      );
      t2.position.set(0, 0.08, 0.08);
      const t3 = createTickerTower(
        THREE,
        0.24,
        0.44,
        0.18,
        COLORS.emerald,
        0x065f46,
        "MSFT",
        disposables,
        themeCallbacks,
      );
      t3.position.set(0.28, -0.02, -0.04);
      cluster.add(t1, t2, t3);
    } else if (spec.kind === "id_stock") {
      // IDX blue-chip 3D towers: BBCA, BBRI, TLKM
      const t1 = createTickerTower(
        THREE,
        0.24,
        0.42,
        0.18,
        COLORS.primary,
        COLORS.primaryDeep,
        "BBCA",
        disposables,
        themeCallbacks,
      );
      t1.position.set(-0.28, -0.04, -0.04);
      const t2 = createTickerTower(
        THREE,
        0.26,
        0.58,
        0.2,
        COLORS.emerald,
        0x065f46,
        "BBRI",
        disposables,
        themeCallbacks,
      );
      t2.position.set(0, 0.08, 0.08);
      const t3 = createTickerTower(
        THREE,
        0.24,
        0.36,
        0.18,
        COLORS.primary,
        COLORS.primaryDeep,
        "TLKM",
        disposables,
        themeCallbacks,
      );
      t3.position.set(0.28, -0.08, -0.04);
      cluster.add(t1, t2, t3);
    } else if (spec.kind === "commodity") {
      // Multi-commodity 3D cluster: 2 Gold Ingots + Dark Oil Barrel + Silver Bar
      const gold1 = createIngot(
        THREE,
        1.0,
        1.0,
        1.0,
        COLORS.goldBright,
        0x78350f,
        disposables,
      );
      gold1.position.set(-0.2, -0.08, 0.04);
      const gold2 = createIngot(
        THREE,
        0.92,
        0.92,
        0.92,
        COLORS.goldBright,
        0x78350f,
        disposables,
      );
      gold2.position.set(-0.14, 0.1, 0.06);
      gold2.rotation.y = 0.16;

      const oilGroup = new THREE.Group();
      const barrelGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.42, 20);
      const barrelMat = new THREE.MeshStandardMaterial({
        color: COLORS.oilDark,
        roughness: 0.3,
        metalness: 0.65,
      });
      const ribGeo = new THREE.TorusGeometry(0.155, 0.014, 8, 24);
      const ribMat = new THREE.MeshStandardMaterial({
        color: COLORS.slateDark,
        roughness: 0.25,
        metalness: 0.72,
      });
      oilGroup.add(new THREE.Mesh(barrelGeo, barrelMat));
      [-0.1, 0.1].forEach((ry) => {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        rib.rotation.x = Math.PI / 2;
        rib.position.y = ry;
        oilGroup.add(rib);
      });
      oilGroup.position.set(0.28, 0.02, -0.02);
      disposables.push(barrelGeo, barrelMat, ribGeo, ribMat);

      const silver = createIngot(
        THREE,
        0.82,
        0.72,
        0.82,
        COLORS.silver,
        0x334155,
        disposables,
      );
      silver.position.set(0.06, -0.14, 0.22);
      silver.rotation.y = -0.18;

      cluster.add(gold1, gold2, oilGroup, silver);
    } else {
      // Forex multi-currency disc cluster: USD, EUR, JPY
      const usd = createAssetCoin(
        THREE,
        0.22,
        COLORS.emerald,
        "USD",
        disposables,
        themeCallbacks,
      );
      usd.position.set(-0.26, -0.06, -0.04);
      const eur = createAssetCoin(
        THREE,
        0.22,
        COLORS.primary,
        "EUR",
        disposables,
        themeCallbacks,
      );
      eur.position.set(0.26, -0.06, -0.02);
      const jpy = createAssetCoin(
        THREE,
        0.23,
        COLORS.slateDark,
        "JPY",
        disposables,
        themeCallbacks,
      );
      jpy.position.set(0, 0.16, 0.12);
      cluster.add(usd, eur, jpy);
    }
    cluster.position.y = 1.24;
    station.add(cluster);

    // Dynamic Terminal Asset Label Plate (redrawn on theme or locale change)
    const plate = createHudPlate(
      THREE,
      1.42,
      0.3,
      320,
      (ctx, w, h, isDark) => {
        ctx.font = `700 30px ${HUD_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b";
        ctx.fillText(activeLabels[idx] ?? "", w / 2, h / 2);
      },
      disposables,
      themeCallbacks,
    );
    plate.position.set(0, -0.24, 0.56);
    station.add(plate);

    disposables.push(pipeGeo, pipeMat, fillMat);
    return {
      curve,
      pipeGeo,
      pipeCount,
      pipeMat,
      pearls,
      col,
      fillMat,
      arrRipple,
      arrRippleMat,
      cluster,
      idx,
    };
  });

  return {
    id: "capital_flow",
    scene,
    camera,
    update: (elapsedSec, pointer) => {
      const cycle = loopCycle(elapsedSec);
      const fitZ = computeFitZ(camera, 8.2, 3.05, 0.92);
      applyCameraParallax(camera, 0.68, fitZ, -0.04, pointer);
      applyEntranceScale(root, elapsedSec);

      root.position.y = Math.sin(elapsedSec * 0.95) * 0.04;
      reactorCoreGroup.rotation.y = elapsedSec * 0.9;
      reactorCoreGroup.position.y = 0.28 + Math.sin(elapsedSec * 2.1) * 0.045;

      // Act 0 (0..1): Risk On reactor ignites & conduits stream down toward podiums
      // Act 1 (1..2): Arrival ripples fire, liquid columns fill & asset clusters emerge
      // Act 2 (2..3): Balanced reactor shifts amber -> surge wave travels down -> columns rebalance
      // Act 3 (3..4): Risk Off reactor shifts violet -> defensive wave travels down -> safe-havens surge
      const segIdx = cycle < 2.0 ? 0 : cycle < 3.0 ? 1 : 2;
      const activeRegime = regimeSpecs[segIdx];
      reactorCoreMat.color.setHex(activeRegime.hex);
      reactorCoreMat.emissive.setHex(activeRegime.emissive);
      reactorRingMat.color.setHex(activeRegime.hex);
      reactorRingMat.emissive.setHex(activeRegime.hex);

      const pillTriggers = [0.06, 2.0, 3.0];
      regimePills.forEach((pill, i) => {
        if (i !== segIdx) {
          pill.visible = false;
          pill.scale.setScalar(0.001);
          return;
        }
        const pop = easeOutBack(
          segment(cycle, pillTriggers[i], pillTriggers[i] + 0.34),
        );
        pill.visible = pop > 0.01;
        pill.scale.setScalar(Math.max(0.001, pop));
      });

      const wave2Prog = easeInOutQuint(segment(cycle, 2.06, 2.4));
      const wave3Prog = easeInOutQuint(segment(cycle, 3.06, 3.4));
      const blendToBalanced = easeInOutQuint(segment(cycle, 2.36, 2.86));
      const blendToRiskOff = easeInOutQuint(segment(cycle, 3.36, 3.86));

      channels.forEach((ch) => {
        // Stagger from center (Saham ID) outward so pipelines draw symmetrically
        const distFromCenter = Math.abs(ch.idx - 2);
        const flowStart = 0.18 + distFromCenter * 0.12;
        const flowEnd = flowStart + 0.5;
        const pipeProg = easeInOutQuint(segment(cycle, flowStart, flowEnd));
        ch.pipeGeo.setDrawRange(0, Math.floor(ch.pipeCount * pipeProg));

        // Target regime level shifts only AFTER each regime wave travels down the pipe
        const lvl0 = regimes[0][ch.idx];
        const lvl1 = regimes[1][ch.idx];
        const lvl2 = regimes[2][ch.idx];
        let targetLevel = lvl0 + (lvl1 - lvl0) * blendToBalanced;
        targetLevel = targetLevel + (lvl2 - targetLevel) * blendToRiskOff;

        // Results (liquid column & multi-symbol cluster) emerge ONLY after flow arrives at podium
        const arrivalStart = flowEnd - 0.02;
        const fillPop = easeOutBack(
          segment(cycle, arrivalStart, arrivalStart + 0.44),
        );
        const clusterPop = easeOutBack(
          segment(cycle, arrivalStart + 0.08, arrivalStart + 0.52),
        );

        const activeScale =
          cycle < arrivalStart
            ? 0.001
            : Math.max(0.001, Math.min(1.06, fillPop) * Math.max(0.2, targetLevel));
        ch.col.visible = cycle >= arrivalStart && activeScale > 0.01;
        ch.col.scale.set(1, activeScale, 1);

        const topY = 0.14 + Math.min(1, activeScale) * 0.82;
        const showCluster = cycle >= arrivalStart + 0.06 && clusterPop > 0.01;
        ch.cluster.visible = showCluster;
        ch.cluster.scale.setScalar(showCluster ? Math.max(0.001, clusterPop) : 0.001);
        ch.cluster.position.y =
          topY + 0.42 + Math.sin(elapsedSec * 2.0 + ch.idx) * 0.05;
        ch.cluster.rotation.y = Math.sin(elapsedSec * 1.1 + ch.idx * 0.7) * 0.2;

        const toneHex =
          targetLevel >= 0.66
            ? COLORS.emerald
            : targetLevel <= 0.36
              ? COLORS.rose
              : COLORS.amber;
        ch.fillMat.color.setHex(toneHex);
        ch.fillMat.emissive.setHex(toneHex);

        // Local impact ripple at podium base upon initial arrival and regime wave arrivals
        const r1 = easeOutCubic(
          segment(cycle, arrivalStart, arrivalStart + 0.52),
        );
        const r2 = easeOutCubic(segment(cycle, 2.36, 2.86));
        const r3 = easeOutCubic(segment(cycle, 3.36, 3.86));
        const ripActive =
          cycle >= arrivalStart && cycle <= arrivalStart + 0.56
            ? r1
            : cycle >= 2.36 && cycle <= 2.9
              ? r2
              : cycle >= 3.36 && cycle <= 3.9
                ? r3
                : -1;
        if (ripActive >= 0) {
          ch.arrRipple.visible = true;
          ch.arrRipple.scale.setScalar(0.65 + ripActive * 1.35);
          ch.arrRippleMat.color.setHex(toneHex);
          ch.arrRippleMat.opacity = (1 - ripActive) * 0.82;
        } else {
          ch.arrRipple.visible = false;
          ch.arrRippleMat.opacity = 0;
        }

        // Comet pearls lead the initial conduit draw, fire synchronized regime surge waves, then stream continuously
        const inWave2 = cycle >= 2.06 && cycle <= 2.4;
        const inWave3 = cycle >= 3.06 && cycle <= 3.4;
        ch.pearls.forEach((p, pIdx) => {
          if (pipeProg <= 0.04) {
            p.mesh.visible = false;
            p.mat.opacity = 0;
            return;
          }
          if (pipeProg < 0.99) {
            if (pIdx === 0) {
              p.mesh.visible = true;
              p.mesh.position.copy(ch.curve.getPointAt(pipeProg));
              p.mesh.scale.setScalar(1.08);
              p.mat.color.setHex(COLORS.lavender);
              p.mat.opacity = 0.96;
            } else {
              p.mesh.visible = false;
              p.mat.opacity = 0;
            }
            return;
          }
          p.mesh.visible = true;
          if ((inWave2 || inWave3) && pIdx === 0) {
            const wPos = inWave2 ? wave2Prog : wave3Prog;
            p.mesh.position.copy(ch.curve.getPointAt(wPos));
            p.mesh.scale.setScalar(1.12);
            p.mat.color.setHex(inWave2 ? COLORS.amber : COLORS.primary);
            p.mat.opacity = 0.98;
            return;
          }
          const u =
            (elapsedSec * (0.44 + targetLevel * 0.5) +
              ch.idx * 0.17 +
              p.offset) %
            1;
          p.mesh.position.copy(ch.curve.getPointAt(u));
          p.mesh.scale.setScalar(0.6 + targetLevel * 0.52);
          p.mat.color.setHex(
            targetLevel >= 0.66 ? COLORS.emerald : COLORS.lavender,
          );
          p.mat.opacity = Math.sin(u * Math.PI) * (0.35 + targetLevel * 0.65);
        });
      });
    },
    setTheme: (isDark) => {
      isDarkState = isDark;
      plinthMat.color.setHex(isDark ? COLORS.plinthDark : COLORS.plinthLight);
      plinthMat.opacity = isDark ? 0.88 : 0.94;
      recessMat.color.setHex(isDark ? 0x0d0d18 : 0xd4d4e4);
      for (const ch of channels) {
        ch.pipeMat.color.setHex(isDark ? COLORS.primary : COLORS.primaryLight);
      }
      themeCallbacks.forEach((cb) => cb(isDark));
    },
    setLabels: (labels) => {
      for (let i = 0; i < Math.min(labels.length, activeLabels.length); i++) {
        activeLabels[i] = labels[i];
      }
      themeCallbacks.forEach((cb) => cb(isDarkState));
    },
  };
}

/**
 * Scene 3: Kalender Ekonomi WIB (Centered Desk Calendar + Balanced Left/Right Streams)
 * Centered chunky 3D Desk Calendar Block (5x3 extruded mechanical keycap cubes) +
 * hovering thick 3D Cylindrical WIB Clock (3 hands) + gliding sweeper pistoning up
 * 4 catalyst cubes that stream symmetrically to BOTH left and right 3D impact
 * pillar clusters (Left: FOMC 01:00, NFP 19:30 | Right: CPI 19:30, MSCI 04:00).
 */
function buildCalendarScene(
  THREE: ThreeLib,
  disposables: { dispose: () => void }[],
): FeatureSceneHandle {
  const scene = new THREE.Scene();
  const camera = createCamera(THREE);
  addStudioLighting(THREE, scene, COLORS.primary);
  const themeCallbacks: ((isDark: boolean) => void)[] = [];

  const root = new THREE.Group();
  scene.add(root);

  root.add(createStudioFloorShadow(THREE, 8.6, 3.4, disposables, themeCallbacks));

  const plinthMat = new THREE.MeshStandardMaterial({
    color: COLORS.plinthDark,
    roughness: 0.26,
    metalness: 0.28,
    transparent: true,
    opacity: 0.88,
  });
  const baseTileMat = new THREE.MeshStandardMaterial({
    color: COLORS.tileDark,
    roughness: 0.3,
    metalness: 0.22,
  });
  disposables.push(plinthMat, baseTileMat);

  // Dead-center 3D Desk Calendar Monolith
  const board = new THREE.Group();
  board.position.set(0, -0.02, 0.04);
  root.add(board);

  const calGeo = createRoundedSlabGeo(THREE, 3.16, 1.96, 0.18, 0.28);
  board.add(new THREE.Mesh(calGeo, plinthMat));
  const calEdgeGeo = new THREE.EdgesGeometry(calGeo, 30);
  const calEdgeMat = new THREE.LineBasicMaterial({
    color: COLORS.primary,
    transparent: true,
    opacity: 0.42,
  });
  board.add(new THREE.LineSegments(calEdgeGeo, calEdgeMat));
  disposables.push(calGeo, calEdgeGeo, calEdgeMat);

  const claspGeo = new THREE.TorusGeometry(0.088, 0.022, 10, 24);
  const claspMat = new THREE.MeshStandardMaterial({
    color: COLORS.lavender,
    roughness: 0.2,
    metalness: 0.78,
  });
  [-0.96, 0, 0.96].forEach((cx) => {
    const clasp = new THREE.Mesh(claspGeo, claspMat);
    clasp.position.set(cx, 0.99, 0.1);
    clasp.rotation.y = Math.PI / 2;
    board.add(clasp);
  });
  disposables.push(claspGeo, claspMat);

  const headerPlate = createHudPlate(
    THREE,
    2.92,
    0.36,
    580,
    (ctx, w, h, isDark) => {
      ctx.fillStyle = isDark
        ? "rgba(134, 59, 255, 0.9)"
        : "rgba(124, 58, 237, 0.94)";
      fillRoundRect(ctx, 2, 2, w - 4, h - 4, 16);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 28px ${HUD_FONT}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("KALENDER WIB", 24, h / 2 + 1);
    },
    disposables,
    themeCallbacks,
  );
  headerPlate.position.set(0, 0.7, 0.175);
  board.add(headerPlate);

  // Hovering Thick 3D Cylindrical WIB Clock on top-right shoulder
  const clockGroup = new THREE.Group();
  clockGroup.position.set(1.34, 0.88, 0.44);
  board.add(clockGroup);

  const clockBodyGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.12, 28);
  const clockBodyMat = new THREE.MeshStandardMaterial({
    color: COLORS.plinthDark,
    roughness: 0.24,
    metalness: 0.34,
  });
  const clockBody = new THREE.Mesh(clockBodyGeo, clockBodyMat);
  clockBody.rotation.x = Math.PI / 2;
  clockGroup.add(clockBody);

  const bezelGeo = new THREE.TorusGeometry(0.28, 0.032, 12, 36);
  const bezelMat = new THREE.MeshStandardMaterial({
    color: COLORS.primary,
    emissive: COLORS.primaryDeep,
    emissiveIntensity: 0.48,
    roughness: 0.18,
    metalness: 0.58,
  });
  clockGroup.add(new THREE.Mesh(bezelGeo, bezelMat));

  const minGeo = new THREE.BoxGeometry(0.022, 0.16, 0.022);
  const hrGeo = new THREE.BoxGeometry(0.026, 0.11, 0.026);
  const secGeo = new THREE.BoxGeometry(0.014, 0.18, 0.014);
  const handMat = new THREE.MeshBasicMaterial({ color: COLORS.white });
  const secMat = new THREE.MeshBasicMaterial({ color: COLORS.rose });
  const minHand = new THREE.Group();
  const minMesh = new THREE.Mesh(minGeo, handMat);
  minMesh.position.set(0, 0.064, 0.08);
  minHand.add(minMesh);
  const hrHand = new THREE.Group();
  const hrMesh = new THREE.Mesh(hrGeo, handMat);
  hrMesh.position.set(0, 0.042, 0.086);
  hrHand.add(hrMesh);
  const secHand = new THREE.Group();
  const secMesh = new THREE.Mesh(secGeo, secMat);
  secMesh.position.set(0, 0.072, 0.092);
  secHand.add(secMesh);
  clockGroup.add(minHand, hrHand, secHand);
  disposables.push(
    clockBodyGeo,
    clockBodyMat,
    bezelGeo,
    bezelMat,
    minGeo,
    hrGeo,
    secGeo,
    handMat,
    secMat,
  );

  // 5x3 Extruded 3D Keycap Date Cubes + 4 Balanced Catalyst Triggers (2 Left, 2 Right)
  const tileGeo = createRoundedSlabGeo(THREE, 0.44, 0.32, 0.06, 0.12);
  disposables.push(tileGeo);

  const catalystDefs = [
    {
      idx: 0,
      side: -1 as const,
      label: "FOMC 01:00",
      accent: "#f43f5e",
      hex: COLORS.rose,
      bars: 3,
      trigger: 0.45,
      feedY: 0.48,
    },
    {
      idx: 11,
      side: -1 as const,
      label: "NFP 19:30",
      accent: "#f59e0b",
      hex: COLORS.amber,
      bars: 3,
      trigger: 1.05,
      feedY: -0.48,
    },
    {
      idx: 3,
      side: 1 as const,
      label: "CPI 19:30",
      accent: "#f59e0b",
      hex: COLORS.amber,
      bars: 3,
      trigger: 1.72,
      feedY: 0.48,
    },
    {
      idx: 14,
      side: 1 as const,
      label: "MSCI 04:00",
      accent: "#10b981",
      hex: COLORS.emerald,
      bars: 2,
      trigger: 2.34,
      feedY: -0.48,
    },
  ];
  const catalystByIdx = new Map(catalystDefs.map((d) => [d.idx, d]));

  const rippleGeo = new THREE.TorusGeometry(0.26, 0.018, 10, 36);
  const sparkGeo = new THREE.SphereGeometry(0.056, 12, 12);
  disposables.push(rippleGeo, sparkGeo);

  const catalystNodes: {
    tile: ThreeNamespace.Mesh;
    ripple: ThreeNamespace.Mesh;
    rippleMat: ThreeNamespace.MeshBasicMaterial;
    curve: ThreeNamespace.CubicBezierCurve3;
    filamentGeo: ThreeNamespace.TubeGeometry;
    filamentCount: number;
    spark: ThreeNamespace.Mesh;
    trigger: number;
  }[] = [];

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      const idx = row * 5 + col;
      const x = -1.14 + col * 0.57;
      const y = 0.16 - row * 0.44;
      const cat = catalystByIdx.get(idx);
      if (cat) {
        const evMat = new THREE.MeshStandardMaterial({
          color: cat.hex,
          emissive: cat.hex,
          emissiveIntensity: 0.48,
          roughness: 0.2,
          metalness: 0.28,
        });
        const tile = new THREE.Mesh(tileGeo, evMat);
        tile.position.set(x, y, 0.2);
        board.add(tile);

        const rMat = new THREE.MeshBasicMaterial({
          color: cat.hex,
          transparent: true,
          opacity: 0,
        });
        const ripple = new THREE.Mesh(rippleGeo, rMat);
        ripple.position.set(x, y, 0.3);
        board.add(ripple);

        const s = cat.side;
        const curve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(s * 1.54, y, 0.2),
          new THREE.Vector3(s * 1.84, y + 0.12, 0.38),
          new THREE.Vector3(s * 2.04, cat.feedY + 0.06, 0.36),
          new THREE.Vector3(s * 2.24, cat.feedY, 0.22),
        );
        const fGeo = new THREE.TubeGeometry(curve, 24, 0.018, 8, false);
        const fMat = new THREE.MeshBasicMaterial({
          color: cat.hex,
          transparent: true,
          opacity: 0.78,
        });
        const fCount = fGeo.index ? fGeo.index.count : 0;
        root.add(new THREE.Mesh(fGeo, fMat));

        const sMat = new THREE.MeshBasicMaterial({ color: cat.hex });
        const spark = new THREE.Mesh(sparkGeo, sMat);
        root.add(spark);

        disposables.push(evMat, rMat, fGeo, fMat, sMat);
        catalystNodes.push({
          tile,
          ripple,
          rippleMat: rMat,
          curve,
          filamentGeo: fGeo,
          filamentCount: fCount,
          spark,
          trigger: cat.trigger,
        });
      } else {
        const tile = new THREE.Mesh(tileGeo, baseTileMat);
        tile.position.set(x, y, 0.18);
        board.add(tile);
      }
    }
  }

  const beamGeo = new THREE.BoxGeometry(0.08, 1.32, 0.1);
  const beamMat = new THREE.MeshBasicMaterial({
    color: COLORS.lavender,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const sweeper = new THREE.Mesh(beamGeo, beamMat);
  sweeper.position.set(-1.26, -0.28, 0.3);
  board.add(sweeper);
  disposables.push(beamGeo, beamMat);

  // Symmetric Left & Right Physical 3D Impact Pillar Clusters + Micro-Chips
  const feedClusters = catalystDefs.map((spec) => {
    const s = spec.side;
    const holder = new THREE.Group();
    holder.position.set(s * 3.06, spec.feedY, 0.22);
    root.add(holder);

    const barMat = new THREE.MeshStandardMaterial({
      color: spec.hex,
      emissive: spec.hex,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.3,
    });
    const dimMat = new THREE.MeshStandardMaterial({
      color: COLORS.slateDark,
      transparent: true,
      opacity: 0.28,
    });
    disposables.push(barMat, dimMat);

    // Place 3D impact bars near the inner filament edge, micro-chip cleanly outside with breathing room
    for (let b = 0; b < 3; b++) {
      const bh = 0.15 + b * 0.1;
      const bGeo = new THREE.BoxGeometry(0.12, bh, 0.14);
      disposables.push(bGeo);
      const bMesh = new THREE.Mesh(bGeo, b < spec.bars ? barMat : dimMat);
      bMesh.position.set(-s * (0.78 - b * 0.16), -0.15 + bh / 2, 0);
      holder.add(bMesh);
    }

    const chip = createHudPlate(
      THREE,
      1.34,
      0.32,
      340,
      (ctx, w, h, isDark) =>
        drawPillHud(ctx, w, h, isDark, spec.label, spec.accent, spec.accent),
      disposables,
      themeCallbacks,
    );
    chip.position.set(s * 0.42, 0, 0.1);
    holder.add(chip);

    return { holder, baseX: s * 3.06, side: s, trigger: spec.trigger + 0.36 };
  });

  return {
    id: "calendar",
    scene,
    camera,
    update: (elapsedSec, pointer) => {
      const cycle = loopCycle(elapsedSec);
      const fitZ = computeFitZ(camera, 8.6, 2.7, 0.9);
      applyCameraParallax(camera, 0.68, fitZ, -0.04, pointer);
      applyEntranceScale(root, elapsedSec);

      root.position.y = Math.sin(elapsedSec * 0.95) * 0.04;
      minHand.rotation.z = -elapsedSec * 1.2;
      hrHand.rotation.z = -elapsedSec * 0.2;
      secHand.rotation.z = -elapsedSec * 3.8;

      const sweep = easeInOutQuint(segment(cycle, 0.08, 2.95));
      sweeper.position.x = -1.26 + sweep * 2.52;

      catalystNodes.forEach((node) => {
        const pop = easeOutBack(segment(cycle, node.trigger, node.trigger + 0.4));
        node.tile.position.z = 0.2 + Math.min(1.12, pop) * 0.28;

        const ripProg = easeOutCubic(
          segment(cycle, node.trigger, node.trigger + 0.7),
        );
        if (cycle >= node.trigger && cycle <= node.trigger + 0.74) {
          node.ripple.scale.setScalar(0.6 + ripProg * 1.45);
          node.rippleMat.opacity = (1 - ripProg) * 0.84;
        } else {
          node.rippleMat.opacity = 0;
        }

        const fProg = easeInOutQuint(
          segment(cycle, node.trigger, node.trigger + 0.42),
        );
        node.filamentGeo.setDrawRange(0, Math.floor(node.filamentCount * fProg));
        if (fProg <= 0.04) {
          node.spark.visible = false;
        } else if (fProg < 0.99) {
          node.spark.visible = true;
          node.spark.position.copy(node.curve.getPointAt(fProg));
          node.spark.scale.setScalar(1.04);
        } else {
          node.spark.visible = true;
          const u = ((elapsedSec - node.trigger) * 0.84) % 1;
          const safeU = u < 0 ? u + 1 : u;
          node.spark.position.copy(node.curve.getPointAt(safeU));
          node.spark.scale.setScalar(0.75 + Math.sin(safeU * Math.PI) * 0.45);
        }
      });

      feedClusters.forEach((fc) => {
        const pop = easeOutBack(segment(cycle, fc.trigger, fc.trigger + 0.42));
        fc.holder.visible = pop > 0.01;
        fc.holder.scale.setScalar(Math.max(0.001, pop));
        fc.holder.position.x = fc.baseX + fc.side * (1 - Math.min(1, pop)) * 0.3;
      });
    },
    setTheme: (isDark) => {
      plinthMat.color.setHex(isDark ? COLORS.plinthDark : COLORS.plinthLight);
      plinthMat.opacity = isDark ? 0.88 : 0.94;
      clockBodyMat.color.setHex(isDark ? COLORS.plinthDark : COLORS.plinthLight);
      baseTileMat.color.setHex(isDark ? COLORS.tileDark : COLORS.tileLight);
      themeCallbacks.forEach((cb) => cb(isDark));
    },
  };
}

/**
 * Scene 4: Akademi Risiko Sensei (Completely Distinct, Zero Candlesticks, Zero Clipping!)
 * Left: 3 sculpted 3D interactive learning module books (01 POLA, 02 RISIKO, 03 KUIS).
 * Center: Mechanical 3D Risk-Reward Balance Scale tipping cleanly from Ruby 1R
 * to 3 stacked Emerald 3R reward blocks with counter-rotating level pans.
 * Right: Hero-style Sensei AI violet octahedron + 3 physical streaming holographic
 * reply bars + synapse conduit + elevated VALID 3R badge and confirmation ripple.
 */
function buildLearnSenseiScene(
  THREE: ThreeLib,
  disposables: { dispose: () => void }[],
): FeatureSceneHandle {
  const scene = new THREE.Scene();
  const camera = createCamera(THREE);
  addStudioLighting(THREE, scene, COLORS.primary);
  const themeCallbacks: ((isDark: boolean) => void)[] = [];

  const root = new THREE.Group();
  scene.add(root);

  root.add(createStudioFloorShadow(THREE, 8.2, 3.4, disposables, themeCallbacks));

  const baseMat = new THREE.MeshStandardMaterial({
    color: COLORS.plinthDark,
    roughness: 0.26,
    metalness: 0.32,
  });
  const bookMat = new THREE.MeshStandardMaterial({
    color: COLORS.tileDark,
    roughness: 0.24,
    metalness: 0.24,
  });
  disposables.push(baseMat, bookMat);

  // Left Zone: 3 Floating Sculpted 3D Interactive Module Books
  const leftGroup = new THREE.Group();
  leftGroup.position.set(-2.65, 0.02, 0.14);
  root.add(leftGroup);

  const bookGeo = createRoundedSlabGeo(THREE, 1.56, 0.42, 0.08, 0.26);
  const spineGeo = new THREE.BoxGeometry(0.1, 0.42, 0.28);
  const orbGeo = new THREE.SphereGeometry(0.068, 14, 14);
  disposables.push(bookGeo, spineGeo, orbGeo);

  const modSpecs = [
    { y: 0.56, label: "01 POLA", hex: COLORS.primary, trig: 0.34 },
    { y: 0.0, label: "02 RISIKO", hex: COLORS.rose, trig: 0.6 },
    { y: -0.56, label: "03 KUIS", hex: COLORS.emerald, trig: 0.86 },
  ];

  const orbGrayColor = new THREE.Color(COLORS.slateDark);
  const orbGreenColor = new THREE.Color(COLORS.emerald);

  const moduleBooks = modSpecs.map((spec, idx) => {
    const holder = new THREE.Group();
    holder.position.set(0, spec.y, 0);
    leftGroup.add(holder);

    holder.add(new THREE.Mesh(bookGeo, bookMat));

    const spineMat = new THREE.MeshStandardMaterial({
      color: spec.hex,
      emissive: spec.hex,
      emissiveIntensity: 0.42,
      roughness: 0.22,
    });
    const spine = new THREE.Mesh(spineGeo, spineMat);
    spine.position.set(-0.75, 0, 0.01);
    holder.add(spine);

    const orbMat = new THREE.MeshStandardMaterial({
      color: COLORS.slateDark,
      emissive: COLORS.slateDark,
      emissiveIntensity: 0.16,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(0.6, 0, 0.17);
    holder.add(orb);
    disposables.push(spineMat, orbMat);

    const plate = createHudPlate(
      THREE,
      1.18,
      0.3,
      280,
      (ctx, _w, h, isDark) => {
        ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b";
        ctx.font = `700 28px ${HUD_FONT}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(spec.label, 8, h / 2 + 1);
      },
      disposables,
      themeCallbacks,
    );
    plate.position.set(-0.04, 0, 0.165);
    holder.add(plate);

    return { holder, orbMat, idx, trig: spec.trig };
  });

  // Center Zone: Sculpted 3D Mechanical Risk-Reward Balance Scale (1R vs 3R)
  const scaleGroup = new THREE.Group();
  scaleGroup.position.set(0, 0, 0);
  root.add(scaleGroup);

  const fulcrumBaseGeo = new THREE.CylinderGeometry(0.64, 0.78, 0.18, 24);
  const fulcrumBase = new THREE.Mesh(fulcrumBaseGeo, baseMat);
  fulcrumBase.position.y = -0.96;
  scaleGroup.add(fulcrumBase);

  const pillarGeo = new THREE.CylinderGeometry(0.11, 0.2, 0.88, 16);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: COLORS.primary,
    emissive: COLORS.primaryDeep,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.52,
  });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.y = -0.44;
  scaleGroup.add(pillar);

  const axleGeo = new THREE.SphereGeometry(0.13, 16, 16);
  const axleMat = new THREE.MeshStandardMaterial({
    color: COLORS.lavender,
    roughness: 0.18,
    metalness: 0.74,
  });
  const axle = new THREE.Mesh(axleGeo, axleMat);
  axle.position.y = 0.02;
  scaleGroup.add(axle);
  disposables.push(
    fulcrumBaseGeo,
    pillarGeo,
    pillarMat,
    axleGeo,
    axleMat,
  );

  // Pivoting Metallic 3D Balance Beam + Level Counter-Rotating Pans
  const beamPivot = new THREE.Group();
  beamPivot.position.set(0, 0.02, 0);
  scaleGroup.add(beamPivot);

  const beamGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.08, 14);
  beamGeo.rotateZ(Math.PI / 2);
  beamPivot.add(new THREE.Mesh(beamGeo, axleMat));

  const panGeo = new THREE.CylinderGeometry(0.46, 0.42, 0.08, 24);
  disposables.push(beamGeo, panGeo);

  // Left Pan: 1R Ruby Risk Cube (cleanly elevated above floor!)
  const leftPan = new THREE.Group();
  leftPan.position.set(-0.96, 0.06, 0);
  beamPivot.add(leftPan);
  leftPan.add(new THREE.Mesh(panGeo, baseMat));

  const riskGeo = new THREE.BoxGeometry(0.5, 0.42, 0.46);
  riskGeo.translate(0, 0.21, 0);
  const riskMat = new THREE.MeshStandardMaterial({
    color: COLORS.rose,
    emissive: COLORS.rose,
    emissiveIntensity: 0.34,
    roughness: 0.18,
    metalness: 0.24,
    transparent: true,
    opacity: 0.86,
  });
  const riskEdgeGeo = new THREE.EdgesGeometry(riskGeo);
  const riskEdgeMat = new THREE.LineBasicMaterial({ color: COLORS.rose });
  const riskCube = new THREE.Group();
  riskCube.add(
    new THREE.Mesh(riskGeo, riskMat),
    new THREE.LineSegments(riskEdgeGeo, riskEdgeMat),
  );
  riskCube.position.y = 0.04;
  leftPan.add(riskCube);

  const pill1R = createHudPlate(
    THREE,
    0.94,
    0.28,
    240,
    (ctx, w, h, isDark) => drawPillHud(ctx, w, h, isDark, "1R RISK", "#f43f5e"),
    disposables,
    themeCallbacks,
  );
  pill1R.position.set(0, 0.72, 0.28);
  leftPan.add(pill1R);

  // Right Pan: 3 Stacked Emerald 3R Reward Blocks
  const rightPan = new THREE.Group();
  rightPan.position.set(0.96, 0.06, 0);
  beamPivot.add(rightPan);
  rightPan.add(new THREE.Mesh(panGeo, baseMat));

  const rewardGeo = new THREE.BoxGeometry(0.52, 0.28, 0.46);
  const rewardMat = new THREE.MeshStandardMaterial({
    color: COLORS.emerald,
    emissive: COLORS.emerald,
    emissiveIntensity: 0.34,
    roughness: 0.18,
    metalness: 0.26,
    transparent: true,
    opacity: 0.86,
  });
  const rewardEdgeGeo = new THREE.EdgesGeometry(rewardGeo);
  const rewardEdgeMat = new THREE.LineBasicMaterial({ color: COLORS.emerald });
  disposables.push(
    riskGeo,
    riskMat,
    riskEdgeGeo,
    riskEdgeMat,
    rewardGeo,
    rewardMat,
    rewardEdgeGeo,
    rewardEdgeMat,
  );

  const rewardTiers = [0, 1, 2].map((idx) => {
    const tGroup = new THREE.Group();
    tGroup.add(
      new THREE.Mesh(rewardGeo, rewardMat),
      new THREE.LineSegments(rewardEdgeGeo, rewardEdgeMat),
    );
    tGroup.position.y = 0.18 + idx * 0.32;
    rightPan.add(tGroup);
    return tGroup;
  });

  const pill3R = createHudPlate(
    THREE,
    1.14,
    0.28,
    280,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "3R REWARD", "#10b981"),
    disposables,
    themeCallbacks,
  );
  pill3R.position.set(0, 1.24, 0.28);
  rightPan.add(pill3R);

  // Right Zone (Opsi A2): Sensei AI Header + Volumetric 3D Risk Score Gauge (A+) + VALID 3R
  const senseiGroup = new THREE.Group();
  senseiGroup.position.set(2.68, 0.88, 0.18);
  root.add(senseiGroup);

  const senseiCore = createHeroCrystal(THREE, 0.3, disposables);
  senseiCore.position.set(-0.56, 0, 0);
  senseiGroup.add(senseiCore);

  const senseiPill = createHudPlate(
    THREE,
    1.16,
    0.28,
    290,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "SENSEI AI", "#863bff", "#863bff"),
    disposables,
    themeCallbacks,
  );
  senseiPill.position.set(0.24, 0, 0.08);
  senseiGroup.add(senseiPill);

  // Volumetric 3D 3-Zone Semicircle Gauge Dial (Rose -> Amber -> Emerald A+)
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(2.68, -0.32, 0.18);
  root.add(gaugeGroup);

  const gaugeSegDefs = [
    { start: 2.18, color: COLORS.rose },
    { start: 1.11, color: COLORS.amber },
    { start: 0.04, color: COLORS.emerald },
  ];
  const gaugeArcGeo = new THREE.TorusGeometry(0.66, 0.068, 14, 24, 0.92);
  disposables.push(gaugeArcGeo);
  gaugeSegDefs.forEach((seg) => {
    const segMat = new THREE.MeshStandardMaterial({
      color: seg.color,
      emissive: seg.color,
      emissiveIntensity: 0.36,
      roughness: 0.2,
      metalness: 0.32,
    });
    const arcMesh = new THREE.Mesh(gaugeArcGeo, segMat);
    arcMesh.rotation.z = seg.start;
    gaugeGroup.add(arcMesh);
    disposables.push(segMat);
  });

  const hubCollarGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.12, 22);
  const hubCollar = new THREE.Mesh(hubCollarGeo, baseMat);
  hubCollar.rotation.x = Math.PI / 2;
  const hubCapGeo = new THREE.SphereGeometry(0.095, 16, 16);
  const hubCapMat = new THREE.MeshStandardMaterial({
    color: COLORS.primary,
    emissive: COLORS.primary,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.52,
  });
  const hubCap = new THREE.Mesh(hubCapGeo, hubCapMat);
  hubCap.position.z = 0.06;
  gaugeGroup.add(hubCollar, hubCap);

  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, 0, 0.08);
  gaugeGroup.add(needlePivot);
  const needleGeo = new THREE.ConeGeometry(0.046, 0.56, 12);
  needleGeo.translate(0, 0.28, 0);
  const needleMat = new THREE.MeshStandardMaterial({
    color: COLORS.white,
    emissive: COLORS.lavender,
    emissiveIntensity: 0.35,
    roughness: 0.16,
    metalness: 0.55,
  });
  needlePivot.add(new THREE.Mesh(needleGeo, needleMat));

  const gradePlate = createHudPlate(
    THREE,
    0.58,
    0.34,
    180,
    (ctx, w, h) => {
      ctx.font = `800 ${Math.round(h * 0.72)}px ${HUD_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#10b981";
      ctx.fillText("A+", w / 2, h / 2 + 1);
    },
    disposables,
    themeCallbacks,
  );
  gradePlate.position.set(0, 0.3, 0.16);
  gaugeGroup.add(gradePlate);

  disposables.push(hubCollarGeo, hubCapGeo, hubCapMat, needleGeo, needleMat);

  // Curved Lavender Synapse Conduit from 3R Top into Sensei AI Core
  const synCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(1.26, 0.72, 0.12),
    new THREE.Vector3(1.62, 1.02, 0.26),
    new THREE.Vector3(1.88, 0.96, 0.24),
    new THREE.Vector3(2.04, 0.88, 0.18),
  );
  const synGeo = new THREE.TubeGeometry(synCurve, 26, 0.02, 8, false);
  const synMat = new THREE.MeshBasicMaterial({
    color: COLORS.lavender,
    transparent: true,
    opacity: 0.84,
  });
  const synCount = synGeo.index ? synGeo.index.count : 0;
  root.add(new THREE.Mesh(synGeo, synMat));

  const sparkGeo = new THREE.SphereGeometry(0.06, 12, 12);
  const sparkMat = new THREE.MeshBasicMaterial({ color: COLORS.white });
  const synSpark = new THREE.Mesh(sparkGeo, sparkMat);
  root.add(synSpark);
  disposables.push(synGeo, synMat, sparkGeo, sparkMat);

  // Elevated VALID 3R Confirmation Badge + Expanding Ripple (plenty of clearance!)
  const validPill = createHudPlate(
    THREE,
    1.28,
    0.32,
    310,
    (ctx, w, h, isDark) =>
      drawPillHud(ctx, w, h, isDark, "VALID 3R", "#10b981", "#10b981"),
    disposables,
    themeCallbacks,
  );
  validPill.position.set(2.68, -0.78, 0.24);
  root.add(validPill);

  const validRingGeo = new THREE.TorusGeometry(0.3, 0.02, 10, 36);
  const validRingMat = new THREE.MeshBasicMaterial({
    color: COLORS.emerald,
    transparent: true,
    opacity: 0,
  });
  const validRing = new THREE.Mesh(validRingGeo, validRingMat);
  validRing.position.set(2.68, -0.78, 0.2);
  root.add(validRing);
  disposables.push(validRingGeo, validRingMat);

  return {
    id: "learn_sensei",
    scene,
    camera,
    update: (elapsedSec, pointer) => {
      const cycle = loopCycle(elapsedSec);
      const fitZ = computeFitZ(camera, 8.0, 2.8, 0.9);
      applyCameraParallax(camera, 0.68, fitZ, -0.04, pointer);
      applyEntranceScale(root, elapsedSec);

      root.position.y = Math.sin(elapsedSec * 0.95) * 0.04;

      // Act 1: 3 Curriculum Module Books appear with locked size & fixed Z; only orb color smoothly turns emerald
      moduleBooks.forEach((m) => {
        const appear = easeOutCubic(
          segment(cycle, 0.04 + m.idx * 0.1, 0.34 + m.idx * 0.1),
        );
        m.holder.visible = appear > 0.01;
        m.holder.scale.setScalar(Math.max(0.001, appear));
        m.holder.position.z = 0;

        const doneProg = easeOutCubic(segment(cycle, m.trig, m.trig + 0.22));
        m.orbMat.color.lerpColors(orbGrayColor, orbGreenColor, doneProg);
        m.orbMat.emissive.lerpColors(orbGrayColor, orbGreenColor, doneProg);
        m.orbMat.emissiveIntensity = 0.16 + doneProg * 0.56;
      });

      // Act 2: Left Pan 1R Ruby Cube drops on, slightly tipping left first
      const riskPop = easeOutBack(segment(cycle, 0.9, 1.4));
      riskCube.visible = riskPop > 0.01;
      riskCube.scale.set(1, Math.max(0.001, riskPop), 1);
      pill1R.visible = riskPop > 0.01;
      pill1R.scale.setScalar(Math.max(0.001, riskPop));

      // Act 3: 3 Stacked Emerald 3R Blocks stack onto Right Pan & tip scale right!
      rewardTiers.forEach((tier, idx) => {
        const tPop = easeOutBack(
          segment(cycle, 1.38 + idx * 0.28, 1.8 + idx * 0.28),
        );
        tier.visible = tPop > 0.01;
        tier.scale.setScalar(Math.max(0.001, tPop));
      });
      const p3Pop = staggeredPop(cycle, 2.08, 0, 0.1, 0.36);
      pill3R.visible = p3Pop > 0.01;
      pill3R.scale.setScalar(p3Pop);

      const leftDip = easeInOutQuint(segment(cycle, 0.95, 1.35)) * 0.1;
      const rightTip = easeInOutQuint(segment(cycle, 1.48, 2.42)) * 0.3;
      const beamAngle = leftDip - rightTip;
      beamPivot.rotation.z = beamAngle;
      // Keep pans horizontally level while beam pivots!
      leftPan.rotation.z = -beamAngle;
      rightPan.rotation.z = -beamAngle;

      // Act 4: Sensei AI Core, Synapse Conduit, 3D Risk Gauge Dial (A+) & VALID 3R
      const sPop = staggeredPop(cycle, 1.95, 0, 0.1, 0.42);
      senseiGroup.visible = sPop > 0.01;
      senseiGroup.scale.setScalar(sPop);
      senseiGroup.position.y = 0.88 + Math.sin(elapsedSec * 1.7) * 0.05;
      senseiCore.rotation.y = elapsedSec * 0.92;

      const sProg = easeInOutQuint(segment(cycle, 2.08, 2.52));
      synGeo.setDrawRange(0, Math.floor(synCount * sProg));
      if (sProg <= 0.04) {
        synSpark.visible = false;
      } else if (sProg < 0.99) {
        synSpark.visible = true;
        synSpark.position.copy(synCurve.getPointAt(sProg));
        synSpark.scale.setScalar(1.04);
      } else {
        synSpark.visible = true;
        const u = (elapsedSec * 0.9) % 1;
        synSpark.position.copy(synCurve.getPointAt(u));
        synSpark.scale.setScalar(0.75 + Math.sin(u * Math.PI) * 0.46);
      }

      const gPop = staggeredPop(cycle, 2.18, 0, 0.1, 0.4);
      gaugeGroup.visible = gPop > 0.01;
      gaugeGroup.scale.setScalar(gPop);

      // Needle sweeps smoothly from Rose left (+1.12 rad) to Emerald A+ right (-0.96 rad)
      const sweepProg = easeOutBack(segment(cycle, 2.34, 2.9), 1.2);
      needlePivot.rotation.z = 1.12 - sweepProg * 2.08;

      const gradePop = staggeredPop(cycle, 2.62, 0, 0.1, 0.34);
      gradePlate.visible = gradePop > 0.01;
      gradePlate.scale.setScalar(gradePop);

      const vPop = staggeredPop(cycle, 2.68, 0, 0.1, 0.36);
      validPill.visible = vPop > 0.01;
      validPill.scale.setScalar(vPop);

      const vRip = easeOutCubic(segment(cycle, 2.72, 3.36));
      if (cycle >= 2.72 && cycle <= 3.4) {
        validRing.visible = true;
        validRing.scale.setScalar(0.65 + vRip * 1.45);
        validRingMat.opacity = (1 - vRip) * 0.8;
      } else {
        validRing.visible = false;
        validRingMat.opacity = 0;
      }
    },
    setTheme: (isDark) => {
      baseMat.color.setHex(isDark ? COLORS.plinthDark : COLORS.plinthLight);
      bookMat.color.setHex(isDark ? COLORS.tileDark : COLORS.tileLight);
      themeCallbacks.forEach((cb) => cb(isDark));
    },
  };
}

/**
 * Builds all 4 uniform straight-angle volumetric Three.js simulations rendered
 * on the Opsi 1 Cinema Stage.
 */
export function createFeature3DScenes(THREE: ThreeLib): Feature3DSceneSuite {
  const disposables: { dispose: () => void }[] = [];
  const handles: FeatureSceneHandle[] = [
    buildTerminalSuiteScene(THREE, disposables),
    buildCapitalFlowScene(THREE, disposables),
    buildCalendarScene(THREE, disposables),
    buildLearnSenseiScene(THREE, disposables),
  ];

  return {
    handles,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
