import * as THREE from "three";
import { Botany } from "./botany";
import { Masonry } from "./masonry";
import { frameFor, finishes } from "./frames";
import { FrameMounts } from "./frameMount";
import { buildHolidays, holidayTrees } from "./holiday";
import { buildPerson } from "./people";
import { buildMascot } from "./mascot";
import { buildTownhouse, townhouseDesign } from "./townhouses";
import { decorateLandmark, LANDMARK_WALL, landmarks, type Landmark } from "./landmarks";
import { arcadeHeight, corsoElevation, corsoRows } from "./corso";
import { exhibitPlacements, familyIn, registerFamilySizes } from "./placements";
import { CityLife } from "./ambient";
import { addToyRoads } from "./toyRoads";
import { addToyBoats } from "./toyBoats";
import { addWalkers } from "./walkers";
import type { Neighbour, Speaker, Utterance } from "./useGreetings";
import { buildGift } from "./gifts";
import { walkingSpeed } from "./movement";
import { ENCOUNTER_DISTANCE, RESIDENTS, nearbyResident, type Resident } from "./residents";
import type { SceneGame } from "./games";
import type { PlaceState } from "./progress";
import { translate } from "./i18n";
import { assetUrl, partOfSpeech, type Exhibit, type Room } from "./types";
import {
  CITY,
  CITY_ROADS,
  houseLocal,
  lanePoint,
  DISTRICTS,
  ENTRY,
  GUIDE_STAND,
  ROOT_START,
  ROOT_COUNT,
  ROOT_ROOM,
  LANE_ZS,
  LANE_HALF,
  LANE_COUNT,
  MAX_LANES,
  HOUSES_PER_LANE,
  OUTER_EDGE,
  MARKET_CENTER,
  areaAt,
  displayPlacement,
  displayScale,
  districtFor,
  freestanding,
  isRootRoom,
  laneHouseCount,
  laneRow,
  roomPose,
  rootRoomTransform,
  STREETS_INDEX,
  withinGrounds,
} from "./layout";

export type Pose = { x: number; z: number; yaw: number; room: number };
type CityOptions = {
  locale: string;
  exhibits: Exhibit[];
  rooms: Room[];
  checked: string[];
  onToggleChecked: (exhibit: Exhibit) => void;
  onVideo: (exhibit: Exhibit) => void;
  onSelect: (exhibit: Exhibit, area?: number) => void;
  onHover: (exhibit: Exhibit | null, action?: ExhibitHit["action"]) => void;
  onMove: (pose: Pose) => void;
  onResident: (resident: Resident) => void;
  /** A street challenge tile was answered (or "gone" once the visitor walks away). */
  onChallenge?: (id: string) => void;
  /** The guide scroll on the quay was clicked. */
  onGuide?: () => void;
  onReady: () => void;
  onError: (message: string) => void;
};
const EYE_HEIGHT = 1.78;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
// After dusk, learned words glow warmly in their frames: the city shines with what you know.
const LEARNED_GLOW = 0.5;

export { exhibitPlacement, exhibitPlacements, familyIn, registerFamilySizes } from "./placements";

type ExhibitHit = {
  exhibit: Exhibit;
  action: "open" | "check" | "video";
  area: number;
};
type DisplayFrame = {
  id: string;
  material: THREE.MeshStandardMaterial;
  checkedColor: string;
  halo?: boolean;
  checkbox: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  position: THREE.Vector3;
  phase: number;
};
// Root rooms are built when the visitor comes near and released again when far away,
// so only a handful of the 93 rooms hold canvases and paintings at any time.
type Zone = {
  room: number;
  x: number;
  z: number;
  group: THREE.Group | null;
  textures: THREE.Texture[];
  localized: (() => void)[];
  frames: DisplayFrame[];
  paintings: string[];
  marks?: { glass: THREE.MeshStandardMaterial[]; stars: THREE.Object3D[] };
};
const ZONE_BUILD_DISTANCE = 64;
const ZONE_RELEASE_DISTANCE = 104;

export class City {
  private scene = new THREE.Scene();
  private life = new CityLife(this.scene);
  private lastLife = 0;
  private camera = new THREE.PerspectiveCamera(68, 1, 0.08, 330);
  private renderer: THREE.WebGLRenderer;
  private keys = new Set<string>();
  private forwardSeconds = 0;
  private game: SceneGame | null = null;
  private gameGroup: THREE.Group | null = null;
  private residentsEnabled = false;
  private neighbourStops: (() => void)[] = [];
  private gameTextures: THREE.Texture[] = [];
  private gameMasks: { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; map: THREE.Texture | null }[] = [];
  private hiddenFloor: THREE.Object3D[] = [];
  private standingTile: { id: string; since: number; answered: boolean } | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private botany: Botany;
  private textures: THREE.Texture[] = [];
  private paintingTextures = new Map<string, THREE.Texture>();
  private localizedTextures: (() => void)[] = [];
  private resizeObserver: ResizeObserver;
  private yaw = ENTRY.yaw;
  private pitch = 0.055;
  private dragging = false;
  private dragDistance = 0;
  private lastPointer = { x: 0, y: 0 };
  private blocked = false;
  private disposed = false;
  private lastTime = 0;
  private lastReport = 0;
  private needsRender = true;
  private reportedPose: Pose | null = null;
  private hoverId: string | null = null;
  private checked = new Set<string>();
  private displayFrames: DisplayFrame[] = [];
  private frameMounts = new FrameMounts();
  private zones: Zone[] = [];
  private activeZone: Zone | null = null;
  private paintingUses = new Map<string, number>();
  private lastZoneCheck = 0;
  private videoTexture!: THREE.Texture;
  private checkTextures: THREE.Texture[] = [];
  private lastPulse = 0;
  private transition: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromYaw: number;
    toYaw: number;
    fromPitch: number;
    toPitch: number;
    start: number;
    duration: number;
  } | null = null;
  private sun: THREE.DirectionalLight;
  private water: THREE.Mesh | null = null;
  private hemisphere: THREE.HemisphereLight;
  private reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    .matches;
  private touchDevice = window.matchMedia("(pointer: coarse)").matches;
  // Round things (fountains, towers, the pond) collide as ellipses so you can walk right up to them.
  private obstacles: { x: number; z: number; rx: number; rz: number; round?: boolean }[] = [];
  private placeStates: PlaceState[] = [];
  private friendship: Record<string, number> = {};
  private residentBadges = new Map<string, { sign: THREE.Sprite; redraw: () => void }>();
  private residentGroups = new Map<string, THREE.Group>();
  private passers: ReturnType<typeof addWalkers>;
  private sightWalls: THREE.Box3[] = [];
  speech: Utterance | null = null;
  private mascot = new THREE.Group();
  saluteAt: number | null = null;
  private cheers = new Map<string, { pending: boolean; from: number }>();
  private walkMarkers: { sprite: THREE.Sprite; stop: () => void }[] = [];
  private walkStar: THREE.Texture | null = null;
  private lostLabels = new Set<string>();
  private lostTexture: THREE.Texture | null = null;
  private lampBulbs: THREE.MeshStandardMaterial[] = [];
  private golden: { id: string; sprites: THREE.Sprite[]; stops: (() => void)[] } | null = null;
  private starDome!: THREE.Points;
  private skyWords: THREE.Group | null = null;
  private challenge: {
    group: THREE.Group; textures: THREE.Texture[]; redraw: (() => void)[];
    wrong: string[]; solved: boolean; standing: { id: string; since: number; answered: boolean } | null; stop: () => void;
  } | null = null;
  private eveningOnly: THREE.Object3D[] = [];
  private lampHalo: THREE.Texture | null = null;
  private festiveGlow!: THREE.PointsMaterial;
  private evening = false;

  constructor(
    private host: HTMLElement,
    private options: CityOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Architecture and trees are static: bake their shadows once, not per frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.updateCanvasLabel();
    this.renderer.domElement.tabIndex = 0;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color("#cfe0e6");
    this.scene.fog = new THREE.Fog("#d9e4de", 110, 300);
    this.camera.position.set(ENTRY.x, EYE_HEIGHT, ENTRY.z);
    this.camera.rotation.order = "YXZ";
    this.hemisphere = new THREE.HemisphereLight("#fcf4e5", "#b6a084", 2.3);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight("#fff4db", 3.5);
    this.sun.position.set(-30, 40, -60);
    this.sun.target.position.set(0, 0, -90);
    this.scene.add(this.sun.target);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, {
      left: -140,
      right: 140,
      top: 220,
      bottom: -220,
      far: 420,
    });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun);
    this.checked = new Set(options.checked);
    registerFamilySizes(options.rooms);
    this.botany = new Botany((w, h, draw) => this.canvasTexture(w, h, draw));
    this.buildCity();
    this.buildExhibits();
    this.starDome = this.life.addStars(() => this.evening);
    this.eveningOnly.push(this.starDome, this.life.addFireflies(CITY.park, 60, () => this.evening));
    this.buildResidents();
    addToyRoads(this.scene, this.life);
    addToyBoats(this.scene, this.life);
    this.passers = addWalkers(this.scene, this.life, {
      camera: this.camera, walls: this.sightWalls, speech: () => this.speech,
    });
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(host);
    this.resize();
    this.updateZones(true);
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("pointerup", this.pointerUp);
    canvas.addEventListener("pointercancel", this.pointerCancel);
    canvas.addEventListener("dragover", this.gameDragOver);
    canvas.addEventListener("drop", this.gameDrop);
    canvas.addEventListener("contextmenu", this.preventContext);
    canvas.addEventListener("webglcontextlost", this.contextLost);
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("blur", this.clearInput);
    this.renderer.setAnimationLoop(this.animate);
    if (import.meta.env.DEV) (window as unknown as { __city?: City }).__city = this;
    options.onReady();
  }

  private material(color: string, roughness = 0.8, metalness = 0) {
    const key = `${color}-${roughness}-${metalness}`;
    if (!this.materials.has(key))
      this.materials.set(
        key,
        new THREE.MeshStandardMaterial({ color, roughness, metalness }),
      );
    return this.materials.get(key)!;
  }

  private box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    parent: THREE.Object3D = this.scene,
    shadow = false,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      this.material(color),
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private canvasTexture(
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
    localized = false,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d")!);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    (this.activeZone?.textures ?? this.textures).push(texture);
    if (localized)
      (this.activeZone?.localized ?? this.localizedTextures).push(() => {
        const ctx = canvas.getContext("2d")!;
        ctx.clearRect(0, 0, width, height);
        draw(ctx);
        texture.needsUpdate = true;
      });
    return texture;
  }

  private wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    width: number,
    lineHeight: number,
  ) {
    let line = "";
    const isCjk = /[\u3000-\u9fff]/.test(text);
    for (const word of isCjk ? Array.from(text) : text.split(" ")) {
      const test = line ? `${line}${isCjk ? "" : " "}${word}` : word;
      if (ctx.measureText(test).width > width && line) {
        ctx.fillText(line, x, y);
        line = word;
        y += lineHeight;
      } else line = test;
    }
    ctx.fillText(line, x, y);
    return y + lineHeight;
  }

  private panel(
    texture: THREE.Texture,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = this.scene,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        toneMapped: false,
      }),
    );
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  // ---- Vocab City -------------------------------------------------------------
  private cobbles!: THREE.MeshStandardMaterial;
  private stone!: THREE.MeshStandardMaterial;
  private tiles!: THREE.MeshStandardMaterial;

  private cityMaterials() {
    const cobbleTexture = this.canvasTexture(512, 512, (ctx) => {
      let seed = 41;
      const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
      ctx.fillStyle = "#b9b1a0"; ctx.fillRect(0, 0, 512, 512);
      for (let row = 0; row < 16; row++) for (let col = 0; col < 16; col++) {
        const x = col * 32 + (row % 2) * 16, y = row * 32, shade = 60 + rnd() * 14;
        ctx.fillStyle = `hsl(36 ${14 + rnd() * 10}% ${shade}%)`;
        ctx.beginPath(); ctx.roundRect(x + 2, y + 2, 29, 28, 7); ctx.fill();
      }
    });
    cobbleTexture.wrapS = cobbleTexture.wrapT = THREE.RepeatWrapping;
    cobbleTexture.repeat.set(6, 6);
    this.cobbles = new THREE.MeshStandardMaterial({ map: cobbleTexture, roughness: 0.9 });
    const stoneTexture = this.canvasTexture(512, 512, (ctx) => {
      let seed = 163;
      const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
      ctx.fillStyle = "#d9cdb4"; ctx.fillRect(0, 0, 512, 512);
      for (let row = 0; row < 10; row++) for (let col = 0; col < 6; col++) {
        const x = col * 88 + (row % 2) * 44 - 44, y = row * 52;
        ctx.fillStyle = `hsl(37 ${22 + rnd() * 10}% ${72 + rnd() * 10}%)`;
        ctx.fillRect(x + 2, y + 2, 84, 48);
      }
      for (let i = 0; i < 3000; i++) { ctx.fillStyle = `rgba(90,70,40,${rnd() * 0.12})`; ctx.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
    });
    stoneTexture.wrapS = stoneTexture.wrapT = THREE.RepeatWrapping;
    stoneTexture.repeat.set(3, 1.5);
    this.stone = new THREE.MeshStandardMaterial({ map: stoneTexture, roughness: 0.95 });
    const tileTexture = this.canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#b8653f"; ctx.fillRect(0, 0, 256, 256);
      for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (row + col) % 3 ? "#c4744b" : "#a95a37";
        ctx.beginPath(); ctx.arc(col * 32 + 16 + (row % 2) * 16, row * 32 + 16, 14, 0, Math.PI); ctx.fill();
      }
    });
    tileTexture.wrapS = tileTexture.wrapT = THREE.RepeatWrapping;
    tileTexture.repeat.set(8, 4);
    this.tiles = new THREE.MeshStandardMaterial({ map: tileTexture, roughness: 0.85 });
  }

  private ground(x0: number, x1: number, z0: number, z1: number, material: THREE.Material, y = 0.005, parent: THREE.Object3D = this.scene) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  private wall(x0: number, x1: number, z0: number, z1: number, height: number, color: string, y0 = 0, shadow = true) {
    if (y0 === 0 && height >= 2.45) {
      this.sightWalls.push(new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, height, z1)));
    }
    return this.box(Math.max(x1 - x0, 0.01), height, Math.max(z1 - z0, 0.01), (x0 + x1) / 2, y0 + height / 2, (z0 + z1) / 2, color, this.scene, shadow);
  }
  private roof(x0: number, x1: number, z0: number, z1: number, y: number, ridge = 2.2) {
    // A hipped terracotta roof: a low box under a shallow pyramid cap.
    const w = x1 - x0, d = z1 - z0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.35, d + 1.2), this.tiles);
    base.position.set((x0 + x1) / 2, y + 0.17, (z0 + z1) / 2); base.castShadow = true; this.scene.add(base);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, ridge, 4), this.tiles);
    cap.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    cap.geometry.rotateY(Math.PI / 4);
    cap.position.set((x0 + x1) / 2, y + 0.35 + ridge / 2, (z0 + z1) / 2); cap.castShadow = true; this.scene.add(cap);
  }
  private column(x: number, z: number, height: number, radius = 0.32, color = "#e6dcc5", parent: THREE.Object3D = this.scene) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.12, height, 16), this.material(color));
    shaft.position.set(x, height / 2, z); shaft.castShadow = true; parent.add(shaft);
    this.box(radius * 3, 0.22, radius * 3, x, height + 0.11, z, "#cbbb9c", parent);
    this.box(radius * 3.2, 0.2, radius * 3.2, x, 0.1, z, "#bfae8d", parent);
    this.obstacles.push({ x, z, rx: radius + 0.35, rz: radius + 0.35 });
  }
  private lamp(x: number, z: number, height = 3.6) {
    this.box(0.12, height, 0.12, x, height / 2, z, "#5f7773");
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), this.material("#ffe8ba").clone());
    (bulb.material as THREE.MeshStandardMaterial).emissive.set("#ffe8ba");
    (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 1;
    bulb.position.set(x, height + 0.15, z); this.scene.add(bulb);
    this.lampBulbs.push(bulb.material as THREE.MeshStandardMaterial);
    // A soft halo that only shows after dusk.
    this.lampHalo ??= this.canvasTexture(64, 64, (ctx) => {
      const glow = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      glow.addColorStop(0, "rgba(255,226,160,.9)"); glow.addColorStop(0.35, "rgba(255,210,130,.35)"); glow.addColorStop(1, "rgba(255,200,120,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 64, 64);
    });
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.lampHalo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.position.copy(bulb.position); halo.scale.setScalar(2.6); halo.visible = false;
    this.scene.add(halo); this.eveningOnly.push(halo);
    this.obstacles.push({ x, z, rx: 0.3, rz: 0.3 });
  }
  private bench(x: number, z: number, yaw: number) {
    const bench = new THREE.Group();
    bench.position.set(x, 0, z); bench.rotation.y = yaw; this.scene.add(bench);
    this.box(2.2, 0.1, 0.6, 0, 0.48, 0, "#9b7d58", bench, true);
    this.box(2.2, 0.5, 0.08, 0, 0.8, -0.28, "#9b7d58", bench, true);
    for (const dx of [-0.9, 0.9]) this.box(0.1, 0.48, 0.55, dx, 0.24, 0, "#5a6660", bench, true);
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    this.obstacles.push({ x, z, rx: c * 1.25 + s * 0.5, rz: s * 1.25 + c * 0.5 });
  }
  private tree(x: number, z: number, size: number, seed: number, distant = false) {
    const tree = this.botany.tree(size, seed, distant);
    tree.position.set(x, 0, z);
    this.scene.add(tree);
    this.shadow(x, z, 5 * size, 5 * size);
    this.obstacles.push({ x, z, rx: 0.5 * size, rz: 0.5 * size });
  }
  private sign(text: string | (() => string), detail: string, x: number, y: number, z: number, yaw: number, width = 6.6, colors = ["#385c49", "#b9aa7b", "#f7f0da", "#c7cfb0"]) {
    const texture = this.canvasTexture(1024, 250, (ctx) => {
      ctx.fillStyle = colors[0]; ctx.fillRect(0, 0, 1024, 250);
      ctx.strokeStyle = colors[1]; ctx.lineWidth = 3; ctx.strokeRect(18, 18, 988, 214);
      ctx.fillStyle = colors[2]; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = '44px "DM Sans", sans-serif'; ctx.fillText(typeof text === "string" ? translate(text, this.options.locale) : text(), 512, 96, 950);
      ctx.fillStyle = colors[3]; ctx.font = '26px "DM Sans", sans-serif'; ctx.fillText(translate(detail, this.options.locale), 512, 172, 950);
    }, true);
    const panel = this.panel(texture, width, width * 250 / 1024, x, y, z);
    panel.rotation.y = yaw;
    return panel;
  }
  // A building sign names the district after its collection room.
  private districtSign(room: number, x: number, y: number, z: number, yaw: number, width = 6) {
    const district = districtFor(room);
    this.sign(() => translate(this.options.rooms[room].name, this.options.locale), district.landmark.toUpperCase(), x, y, z, yaw, width);
  }

  private buildCity() {
    this.cityMaterials();
    this.buildHarbour();
    this.buildRamparts();
    this.buildGateSquare();
    this.buildTownHallAndInn();
    this.buildCorso();
    this.buildPark();
    this.buildMarket();
    this.buildCathedralSquare();
    this.buildCathedral();
    this.buildCistern();
    this.buildOldTown();
    this.buildLandmarks();
    this.buildBoundaries();
    this.festiveGlow = buildHolidays(this.scene, this.lampHalo!);
    for (const { x, z, scale } of holidayTrees) {
      this.shadow(x, z, 7 * scale, 7 * scale);
      this.obstacles.push({ x, z, rx: 2.68 * scale, rz: 2.68 * scale, round: true });
    }
  }

  // Wherever walking stops, something should show why: ground under the whole old core so there
  // are no holes, and garden walls closing the open edges between the landmarks.
  private buildBoundaries() {
    const c = CITY, stone = "#d5c6a6", h = 2.4;
    this.ground(-c.wallX, c.wallX, c.promenade.z1, c.wallSouth, this.material("#acb990"), -0.02);
    for (const side of [-1, 1]) {
      // The promenade's south side, from the side lanes out to the city walls.
      const lane = c.sideLanes.x1;
      this.wall(side < 0 ? -c.wallX : lane, side < 0 ? -lane : c.wallX, c.promenade.z1 - 0.3, c.promenade.z1 + 0.3, h, stone);
      // The outer side of each side lane (the cistern fills most of the east one).
      const x = side * lane;
      const spans = side < 0 ? [[c.promenade.z1, c.cathedralSquare.z0 + 2]] : [[c.promenade.z1, c.cistern.z0], [c.cistern.z1, c.cathedralSquare.z0 + 2]];
      for (const [z0, z1] of spans) this.wall(x - 0.3, x + 0.3, z0, z1, h, stone);
      // Cathedral Square's south corners, between the Corso arcades and the palazzo and guildhall.
      this.wall(Math.min(side * c.corso.arcade, x), Math.max(side * c.corso.arcade, x), c.cathedralSquare.z1 + 2, c.cathedralSquare.z1 + 2.6, h, stone);
      this.wall(x - 0.3, x + 0.3, c.palazzo.z1, c.cathedralSquare.z1 + 2.6, h, stone);
      // Between the Gate Square and the Town Hall / Inn, south and north of them.
      const hall = side * c.square.x;
      this.wall(hall - 0.3, hall + 0.3, c.square.z0 - 2, c.townHall.z0, h, stone);
      this.wall(hall - 0.3, hall + 0.3, c.townHall.z1, c.wallSouth - 0.6, h, stone);
      // The far ends of the quay.
      this.wall(side * c.wallX - 0.6, side * c.wallX + 0.6, c.wallSouth, c.quay.south, h + 1, stone);
    }
  }

  // The visitor's guide: a scroll on a reading stand beside the landing, facing new arrivals.
  private buildGuideStand(x: number, z: number) {
    const stand = new THREE.Group();
    stand.position.set(x, 0, z);
    stand.rotation.y = Math.atan2(ENTRY.x - x, ENTRY.z - z);
    this.scene.add(stand);
    const wood = "#6f4a2c";
    this.box(0.62, 0.06, 0.62, 0, 0.03, 0, "#5b3d25", stand);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.02, 10), this.material(wood));
    post.position.y = 0.54; post.castShadow = true; stand.add(post);
    const top = new THREE.Group();
    top.position.set(0, 1.08, 0); top.rotation.x = 0.5; stand.add(top);
    this.box(0.86, 0.05, 0.6, 0, 0, 0, wood, top, true);
    const page = this.canvasTexture(512, 340, (ctx) => {
      const tint = ctx.createRadialGradient(256, 170, 60, 256, 170, 300);
      tint.addColorStop(0, "#f8eccb"); tint.addColorStop(1, "#dcc38f");
      ctx.fillStyle = tint; ctx.fillRect(0, 0, 512, 340);
      ctx.fillStyle = "#5a3b1f"; ctx.textAlign = "center";
      ctx.font = '600 44px "Cormorant Garamond", "Songti TC", Georgia, serif';
      ctx.fillText(translate("The Visitor's Guide", this.options.locale), 256, 92, 460);
      ctx.fillStyle = "#9a7a4c"; ctx.fillRect(176, 118, 160, 2);
      ctx.fillStyle = "#7b5a35"; ctx.font = '24px "DM Sans", sans-serif';
      this.wrapText(ctx, translate("Everything the city can do, unrolled in one place.", this.options.locale), 256, 168, 420, 34);
      ctx.fillStyle = "#b08a57";
      for (let i = 0; i < 3; i++) ctx.fillRect(116, 250 + i * 22, 280 - i * 50, 3);
    }, true);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.44), new THREE.MeshStandardMaterial({ map: page, roughness: 0.9 }));
    sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.03; top.add(sheet);
    for (const side of [-1, 1]) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.74, 12), this.material("#e9dab4"));
      roller.rotation.z = Math.PI / 2; roller.position.set(0, 0.06, side * 0.24); top.add(roller);
      for (const end of [-1, 1]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), this.material("#8a5a2e"));
        knob.position.set(end * 0.4, 0.06, side * 0.24); top.add(knob);
      }
    }
    // A small floating label invites a click, bobbing gently over the stand.
    const tag = this.canvasTexture(512, 128, (ctx) => {
      ctx.fillStyle = "#f7f0dc"; ctx.beginPath(); ctx.roundRect(4, 4, 504, 96, 48); ctx.fill();
      ctx.strokeStyle = "#b08a57"; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = "#5a3b1f"; ctx.textAlign = "center"; ctx.font = '600 38px "DM Sans", sans-serif';
      ctx.fillText(translate("Read the guide", this.options.locale), 256, 66, 460);
    }, true);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag, transparent: true, depthWrite: false }));
    label.scale.set(1.1, 0.275, 1); label.position.y = 1.85; stand.add(label);
    stand.traverse((object) => { object.userData.guide = true; });
    this.obstacles.push({ x, z, rx: 0.55, rz: 0.55 });
    this.life.add({ x, z, reach: 30, update: (t) => { label.position.y = 1.85 + Math.sin(t * 1.6) * 0.05; } });
  }

  private buildHarbour() {
    const c = CITY;
    // Sea to the south, with the quay, the mole and the lighthouse.
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 700), new THREE.MeshStandardMaterial({ color: "#6f9fa4", metalness: 0.25, roughness: 0.32 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.6, c.seaEdge + 330); this.scene.add(sea);
    const ripples = new THREE.Group(); this.scene.add(ripples);
    for (let i = 0; i < 160; i++) {
      const x = Math.sin(i * 6.7) * 300, z = c.seaEdge + 8 + (i * 13.7) % 260;
      if (x > c.mole.x0 - 3 && x < c.mole.x1 + 3 && z < c.mole.z1 + 4) continue;
      this.box(1 + i % 4, 0.008, 0.04, x, -0.55, z, i % 3 ? "#a6cac4" : "#5f9598", ripples);
    }
    // The ripples drift with a slow swell; the sea surface rises and falls a few centimetres.
    this.life.add({ x: 0, z: c.seaEdge, reach: 100, update: (t) => {
      ripples.position.set(Math.sin(t * 0.21) * 1.6, Math.sin(t * 0.8) * 0.03, Math.sin(t * 0.33) * 0.9);
      sea.position.y = -0.6 + Math.sin(t * 0.8) * 0.03;
    } });
    this.ground(-c.wallX - 2, c.wallX + 2, c.quay.north - 2, c.quay.south, this.cobbles, 0.002);
    this.box(c.wallX * 2 + 4, 1.3, 0.5, 0, -0.65, c.quay.south + 0.25, "#a99a7c");
    // Railing along the sea edge, leaving the mole open.
    for (let x = -c.wallX + 1; x <= c.wallX; x += 2) {
      if (x > c.mole.x0 - 0.5 && x < c.mole.x1 + 0.5) continue;
      this.box(0.09, 1.1, 0.09, x, 0.55, c.quay.south - 0.3, "#687c78");
    }
    for (const [x0, x1] of [[-c.wallX + 1, c.mole.x0 - 0.3], [c.mole.x1 + 0.3, c.wallX]] as const) {
      this.box(x1 - x0, 0.08, 0.08, (x0 + x1) / 2, 1.13, c.quay.south - 0.3, "#8b947f");
    }
    for (let x = -80; x <= 80; x += 20) {
      if (x + 3 > c.mole.x0 - 1 && x + 3 < c.mole.x1 + 1) continue; // keep the way onto the mole clear
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 12), this.material("#4d5551"));
      bollard.position.set(x + 3, 0.45, c.quay.south - 1); this.scene.add(bollard);
      this.obstacles.push({ x: x + 3, z: c.quay.south - 1, rx: 0.4, rz: 0.4 });
      if (x % 40 === 0) this.lamp(x, c.quay.south - 2.2);
    }
    // The mole and the lighthouse.
    this.ground(c.mole.x0, c.mole.x1, c.mole.z0 - 1, c.mole.z1, this.cobbles, 0.004);
    this.box(c.mole.x1 - c.mole.x0 + 0.6, 1.6, c.mole.z1 - c.mole.z0 + 1, (c.mole.x0 + c.mole.x1) / 2, -0.8, (c.mole.z0 + c.mole.z1) / 2, "#a99a7c");
    for (let z = c.mole.z0 + 1; z <= c.mole.z1; z += 2) for (const x of [c.mole.x0 + 0.3, c.mole.x1 - 0.3]) this.box(0.09, 1.1, 0.09, x, 0.55, z, "#687c78");
    for (const x of [c.mole.x0 + 0.3, c.mole.x1 - 0.3]) this.box(0.08, 0.08, c.mole.z1 - c.mole.z0, x, 1.13, (c.mole.z0 + c.mole.z1) / 2, "#8b947f");
    this.box(c.mole.x1 - c.mole.x0, 1.1, 0.4, (c.mole.x0 + c.mole.x1) / 2, 0.55, c.mole.z1, "#a99a7c");
    const light = c.lighthouse;
    this.box(8, 1.6, 8, light.x, -0.8, light.z, "#9d927a");
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 18, 24), this.material("#f4efe3"));
    tower.position.set(light.x, 9, light.z); tower.castShadow = true; this.scene.add(tower);
    const gallery = new Masonry(), rail = "#233f53";
    for (const y of [3, 9, 15]) {
      // Follow the shaft taper so the red bands sit outside the plaster.
      const r = 2.34 - y / 30;
      gallery.add(new THREE.CylinderGeometry(r - .04, r + .04, 2.4, 24), 0, y, 0, "#d94133");
    }
    gallery.add(new THREE.CylinderGeometry(2.4, 2.4, .4, 24), 0, 18, 0, rail);
    gallery.add(new THREE.TorusGeometry(2.26, .07, 6, 24), 0, 19.12, 0, rail, 0, Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      gallery.box(.08, .96, .08, 2.26 * Math.sin(a), 18.66, 2.26 * Math.cos(a), rail);
      if (i % 2 === 0) gallery.box(.11, 2.4, .11, 1.2 * Math.sin(a), 19.4, 1.2 * Math.cos(a), rail);
    }
    gallery.finish(this.scene).position.set(light.x, 0, light.z);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 12), this.material("#fff0c2").clone());
    (lantern.material as THREE.MeshStandardMaterial).emissive.set("#ffe39a"); (lantern.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.4;
    lantern.position.set(light.x, 19.4, light.z); this.scene.add(lantern);
    // After dusk the lighthouse sweeps two soft beams across the sea.
    const beams = new THREE.Group(); beams.position.set(light.x, 19.4, light.z); beams.visible = false;
    // Bright at the lamp, fading to nothing along the beam.
    const fade = this.canvasTexture(4, 128, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#fff"); g.addColorStop(0.4, "#666"); g.addColorStop(1, "#000");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
    });
    fade.colorSpace = THREE.NoColorSpace;
    const beamMaterial = new THREE.MeshBasicMaterial({ color: "#fff2c4", alphaMap: fade, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const side of [0, Math.PI]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4.5, 70, 20, 1, true), beamMaterial);
      beam.rotation.z = Math.PI / 2; beam.position.x = 35; const arm = new THREE.Group(); arm.rotation.y = side; arm.add(beam); beams.add(arm);
    }
    this.scene.add(beams); this.eveningOnly.push(beams);
    this.life.add({ x: light.x, z: light.z, reach: 260, active: () => this.evening, update: (t) => { beams.rotation.y = t * 0.45; } });
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.4, 12), this.material("#b8453a"));
    cap.position.set(light.x, 21.3, light.z); this.scene.add(cap);
    // Moored boats and a distant sail.
    for (const [i, [x, z, color]] of ([[-30, 68, "#b37661"], [30, 69, "#73959e"], [-70, 72, "#c9a55a"], [110, 110, "#f3e7cc"]] as const).entries()) {
      const boat = new THREE.Group(); boat.position.set(x, 0, z); this.scene.add(boat);
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.material(color));
      hull.scale.set(1.4, 0.75, 3.2); hull.position.set(0, -0.9, 0); boat.add(hull);
      this.box(2.1, 0.12, 4.8, 0, -0.36, 0, "#d6ba87", boat);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 7, 8), this.material("#a8926a"));
      mast.position.set(0, 3.05, 0); boat.add(mast);
      const sailGeometry = new THREE.BufferGeometry();
      sailGeometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 6.2, 0, 0, 0.7, 0, 0, 0.7, 3.1], 3)); sailGeometry.computeVertexNormals();
      const sail = new THREE.Mesh(sailGeometry, new THREE.MeshStandardMaterial({ color: "#f3e7cc", side: THREE.DoubleSide })); sail.position.set(0, -0.6, 0); boat.add(sail);
      // Moored boats rock gently; the distant sail drifts along the horizon. Once Luca the
      // sailor is a friend, the boat nearest him slips its mooring and loops round the harbour.
      const distant = i === 3, lucas = i === 1;
      this.life.add({ x, z, reach: lucas ? 160 : 110, update: (t) => {
        boat.position.y = Math.sin(t * 0.9 + i * 1.7) * 0.12;
        boat.rotation.z = Math.sin(t * 0.7 + i) * 0.045;
        boat.rotation.x = Math.sin(t * 0.55 + i * 2.3) * 0.02;
        if (distant) boat.position.x = x + Math.sin(t * 0.02) * 60;
        if (lucas && (this.friendship.sailor ?? 0) > 0) {
          const a = (t * Math.PI * 2) / 80, sx = -Math.sin(a) * 34, sz = (1 - Math.cos(a)) * 30;
          boat.position.x = x + sx; boat.position.z = z + sz;
          boat.rotation.y = Math.atan2(-Math.cos(a) * 34, Math.sin(a) * 30);
        }
      } });
    }
    this.life.addGulls({ x: 0, z: c.quay.south + 16 }, 7);
    this.buildGuideStand(GUIDE_STAND.x, GUIDE_STAND.z);
    // Belvedere: a pergola and benches at the western end of the quay.
    const pergola = new Masonry();
    // Put posts between the paintings and carry the trellis above their banners.
    for (const x of [-82, -74, -66]) for (const z of [52, 60]) {
      pergola.box(.24, 6.15, .24, x, 3.075, z, "#32618a");
      pergola.box(.38, .65, .38, x, .325, z, "#fcf1cf");
      // Flowering vines gather at the posts, away from the displays on the wall.
      for (let i = -4; i <= 4; i++) {
        const y = 6.34 - .1 * (i % 3);
        pergola.add(new THREE.DodecahedronGeometry(.4), x + i * .42, y, z, i % 2 ? "#447649" : "#729347");
        pergola.add(new THREE.IcosahedronGeometry(.26), x + i * .42, y - .16, z + .24, i % 3 ? "#cf337a" : "#f694aa");
      }
      this.obstacles.push({ x, z, rx: .45, rz: .45 });
    }
    for (const z of [52, 60]) pergola.box(26, .25, .3, -74, 6.1, z, "#32618a");
    for (let x = -87; x <= -61; x += 1.3) pergola.box(.15, .2, 9, x, 6.27, 56, "#fcf1cf");
    pergola.finish(this.scene).castShadow = true;
    this.bench(-80, 56, 0); this.bench(-68, 56, 0);
    this.plant(-58, 60, 1.6); this.plant(-88, 60, 1.6);
  }

  private buildRamparts() {
    const c = CITY;
    const stone = "#d5c6a6";
    // South wall with the sea gate, then the long side walls and the north wall.
    for (const [x0, x1] of [[-c.wallX, -c.gate.halfWidth - 2.2], [c.gate.halfWidth + 2.2, c.wallX]] as const) {
      this.wall(x0, x1, c.wallSouth - 0.6, c.wallSouth + 0.6, 9, stone);
      for (let x = x0 + 1; x < x1; x += 2.4) this.box(1.2, 1, 1.4, x, 9.5, c.wallSouth, stone);
    }
    const navy = "#173e60", brass = "#e7a64a", ivory = "#ffebc5";
    this.box(c.gate.halfWidth * 2 + 4.4, 3.5, 2.6, 0, 8.75, c.wallSouth, "#d39761", this.scene, true);
    this.box(12, .38, 3.1, 0, 10.52, c.wallSouth, navy);
    this.box(11.32, 2.93, .28, 0, 6.2, c.wallSouth + 1.22, brass);
    for (const side of [-1, 1]) {
      const x = side * (c.gate.halfWidth + 2.2);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 15, 20), this.material("#e8ad70"));
      this.sightWalls.push(new THREE.Box3(new THREE.Vector3(x - 1.7, 0, 46.3), new THREE.Vector3(x + 1.7, 15, 49.7)));
      tower.position.set(x, 7.5, c.wallSouth); tower.castShadow = true; this.scene.add(tower);
      const trim = new Masonry();
      for (const [r, y, h, color] of [[2.9, .45, .9, navy], [2.85, 1, .21, ivory], [2.72, 6.1, .2, brass],
        [2.75, 6.44, .46, navy], [2.64, 10.42, .32, ivory], [2.9, 15.4, 1, navy]] as const)
        trim.add(new THREE.CylinderGeometry(r, r, h, 20), 0, y, 0, color);
      trim.add(new THREE.ConeGeometry(3.18, 3.6, 20), 0, 17.7, 0, "#177e83");
      trim.add(new THREE.SphereGeometry(.34, 10, 6), 0, 19.53, 0, brass);
      trim.finish(this.scene).position.set(x, 0, c.wallSouth);
      // Compass pennants face the approaching visitor on the quay.
      const flag = new Masonry();
      flag.box(2.51, .1, .14, 0, 1.77, 0, brass);
      for (const dx of [-.82, .82]) flag.box(.14, .14, .5, dx, 1.77, -.22, navy);
      flag.box(2, 3.22, .08, 0, .12, 0, navy);
      flag.box(Math.SQRT2, Math.SQRT2, .06, 0, -1.47, 0, navy, Math.PI / 4);
      for (const offset of [-.9, .9]) flag.box(.044, 3.11, .05, offset, .14, .03, brass);
      flag.add(new THREE.TorusGeometry(.63, .043, 5, 32), 0, .08, .06, brass);
      for (let i = 0; i < 4; i++) {
        const needle = new THREE.CircleGeometry(1, 4).scale(.145, i % 2 ? .72 : .96, 1);
        flag.add(needle, 0, .08, .08 + i * .01, i % 2 ? brass : ivory, i * Math.PI / 4);
      }
      flag.add(new THREE.CircleGeometry(.16, 12), 0, .08, .14, "#da543c");
      const banner = flag.finish(this.scene);
      banner.rotation.y = -side * .63;
      banner.position.set(x - side * 1.67, 3.82, c.wallSouth + 2.29);
      this.obstacles.push({ x, z: c.wallSouth, rx: 2.9, rz: 2.9, round: true });
    }
    for (const side of [-1, 1]) {
      this.wall(side * c.wallX - 0.6, side * c.wallX + 0.6, c.wallNorth, c.wallSouth, 8, stone);
      for (let z = c.wallSouth - 40; z > c.wallNorth; z -= 60) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 12, 16), this.material(stone));
        tower.position.set(side * c.wallX, 6, z); tower.castShadow = true; this.scene.add(tower);
        const capRoof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.4, 16), this.tiles);
        capRoof.position.set(side * c.wallX, 13.2, z); this.scene.add(capRoof);
      }
      for (let z = c.promenade.z1 - 14; z > c.wallNorth + 6; z -= 24) this.lamp(side * (c.wallX - 1.6), z, 3.2);
    }
    for (const [x0, x1] of [[-c.wallX, -5], [5, c.wallX]] as const) this.wall(x0, x1, c.wallNorth - 0.6, c.wallNorth + 0.6, 8, stone);
    this.box(12, 3, 2, 0, 7.5, c.wallNorth, stone, this.scene, true);
  }

  private buildGateSquare() {
    const c = CITY, sq = c.square;
    this.ground(-sq.x, sq.x, sq.z0 - 2, c.wallSouth - 0.5, this.cobbles, 0.003);
    this.ground(-c.gate.halfWidth, c.gate.halfWidth, c.gate.z0 - 1, c.gate.z1 + 1, this.cobbles, 0.004);
    // Fountain at the centre.
    const f = sq.fountain;
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(f.r, f.r + 0.2, 0.9, 32), this.material("#d9d0b8"));
    basin.position.set(f.x, 0.45, f.z); basin.castShadow = true; this.scene.add(basin);
    const water = new THREE.Mesh(new THREE.CircleGeometry(f.r - 0.3, 32), new THREE.MeshStandardMaterial({ color: "#739e9b", roughness: 0.25, metalness: 0.28 }));
    water.rotation.x = -Math.PI / 2; water.position.set(f.x, 0.8, f.z); this.scene.add(water);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 16), this.material("#cfc4a6"));
    stem.position.set(f.x, 2, f.z); this.scene.add(stem);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.6, 0.4, 24), this.material("#d9d0b8"));
    bowl.position.set(f.x, 3.2, f.z); this.scene.add(bowl);
    this.life.addFountain(f.x, f.z, 3.4, 0.95, f.r);
    this.life.addPigeons([[-6, 19], [-5, 20.5], [-7, 21.2], [7, 35], [6.1, 36], [8, 36.4], [3, 16.5], [-9, 38]].map(([x, z]) => ({ x, z })));
    this.obstacles.push({ x: f.x, z: f.z, rx: f.r + 0.3, rz: f.r + 0.3, round: true });
    // Arcades along both sides of the square carry the Gate Square paintings.
    for (const side of [-1, 1]) {
      // Put supports in the gaps between paintings, never across their viewing bays.
      for (const z of [13, 23, 33, 43]) this.column(side * 18.2, z, arcadeHeight - .26, 0.3);
      this.box(0.6, 0.35, sq.z1 - sq.z0, side * 18.2, arcadeHeight - .06, (sq.z0 + sq.z1) / 2, "#c9b691", this.scene, true);
      this.box(4.2, 0.28, sq.z1 - sq.z0, side * 20, arcadeHeight + .14, (sq.z0 + sq.z1) / 2, "#a9906a", this.scene, true);
      const roofStrip = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, sq.z1 - sq.z0), this.tiles);
      roofStrip.position.set(side * 20.1, arcadeHeight + .44, (sq.z0 + sq.z1) / 2); roofStrip.rotation.z = side * 0.12; roofStrip.castShadow = true; this.scene.add(roofStrip);
    }
    this.lamp(-8, 16); this.lamp(8, 16); this.lamp(-8, 40); this.lamp(13.8, 40);
    for (const x of [-14, 14]) this.bench(x, 22, x < 0 ? Math.PI / 2 : -Math.PI / 2);
    // Greeting at the gate.
    const mascot = this.mascot;
    mascot.name = "mascot";
    mascot.position.set(9.5, 0, 41);
    mascot.rotation.y = -.8;
    this.scene.add(mascot);
    const greeting = buildMascot(mascot);
    this.shadow(9.5, 41, 3.9, 2.4);
    this.obstacles.push({ x: 9.5, z: 41, rx: 1.36, rz: 1.36, round: true });
    const hello = this.canvasTexture(768, 190, (ctx) => {
      ctx.fillStyle = "#f7f3e7"; ctx.beginPath(); ctx.roundRect(0, 0, 768, 160, 32); ctx.fill();
      ctx.beginPath(); ctx.moveTo(345, 158); ctx.lineTo(377, 188); ctx.lineTo(407, 158); ctx.fill();
      ctx.fillStyle = "#385c49"; ctx.textAlign = "center"; ctx.font = '34px "DM Sans", sans-serif';
      ctx.fillText(translate("Hello! Welcome to Vocab City.", this.options.locale), 384, 69, 704);
      ctx.font = '25px "DM Sans", sans-serif';
      ctx.fillText(translate("Take your time. Follow your curiosity.", this.options.locale), 384, 116, 704);
    }, true);
    const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: hello }));
    bubble.position.set(0, 4.25, 0);
    bubble.scale.set(4.9, 1.21, 1);
    mascot.add(bubble);
    this.life.add({ x: mascot.position.x, z: mascot.position.z, reach: 45, update: (t, dt, viewer) => {
      const dx = viewer.x - mascot.position.x, dz = viewer.z - mascot.position.z;
      const near = Math.hypot(dx, dz) < 14;
      const facing = near ? Math.atan2(dx, dz) : -.8;
      const delta = facing - mascot.rotation.y;
      mascot.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 3);
      const elapsed = this.saluteAt === null ? Infinity : (performance.now() - this.saluteAt) / 1000;
      const voice = this.speech?.id === "mascot" ? this.speech.level() : undefined;
      greeting.update(t, dt, near, elapsed < 1.65 ? elapsed : undefined, voice);
      bubble.visible = elapsed >= 1.65 && voice === undefined;
    } });
    this.sign("VOCAB CITY · A CITY OF WORDS", "THROUGH THE SEA GATE, EVERY STREET TEACHES", 0, 6.2, c.wallSouth + 1.4, 0, 11);
    this.sign("GATE SQUARE · CORSO AHEAD", "TOWN HALL EAST · INN COURTYARD WEST", 0, 5.4, sq.z0 - 0.4, 0, 8);
  }

  private buildTownHallAndInn() {
    const c = CITY;
    // Town Hall: a civic hall with a coffered ceiling, entered from the square.
    const th = c.townHall;
    this.building("townHall", th, { side: "west", z: th.door.z, width: 6 });
    this.districtSign(6, th.x0 - 0.95, 7.8, th.door.z, -Math.PI / 2, 5.4);
    // Inn: an open courtyard with an arcade on three sides and a well.
    const inn = c.inn;
    this.building("inn", inn, { side: "east", z: inn.door.z, width: 6 });
    this.districtSign(8, inn.x1 + 0.95, 7.1, inn.door.z, Math.PI / 2, 5.4);
    for (const x of [inn.x0 + 6, inn.x0 + 14, inn.x0 + 22]) {
      this.column(x, inn.z0 + 3.4, 4.6, 0.26, "#e8dcc4"); this.column(x, inn.z1 - 3.4, 4.6, 0.26, "#e8dcc4");
    }
    for (const z of [inn.z0 + 3.4, inn.z1 - 3.4]) this.box(inn.x1 - inn.x0 - 4, 0.3, 0.3, (inn.x0 + inn.x1) / 2, 4.85, z, "#a68d64", this.scene, true);
    for (const z of [inn.z0 + 12, inn.z0 + 16]) this.column(inn.x0 + 3.4, z, 4.6, 0.26, "#e8dcc4");
    this.box(0.3, 0.3, inn.z1 - inn.z0 - 4, inn.x0 + 3.4, 4.85, (inn.z0 + inn.z1) / 2, "#a68d64", this.scene, true);
    const well = inn.well;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 1, 20), this.stone);
    ring.position.set(well.x, 0.5, well.z); ring.castShadow = true; this.scene.add(ring);
    for (const dx of [-0.9, 0.9]) this.box(0.12, 2.4, 0.12, well.x + dx, 1.5, well.z, "#7c6a4c");
    this.box(2.2, 0.1, 0.9, well.x, 2.7, well.z, "#8f6f4d");
    this.obstacles.push({ x: well.x, z: well.z, rx: 1.4, rz: 1.4, round: true });
    for (const [x, z] of [[-45, 20], [-27, 20], [-45, 36], [-27, 36]] as const) this.plant(x, z, 1.4);
    this.bench(-36, 19, 0); this.bench(-36, 37, Math.PI);
  }

  // Generic building shell: walls with a door gap, floor, an optional ceiling and roof.
  private building(
    name: Landmark,
    box: { x0: number; x1: number; z0: number; z1: number },
    door: { side: "west" | "east"; z: number; width: number } | { side: "south"; x: number; width: number },
  ) {
    const { height, wall: color, roof, trim } = landmarks[name];
    const t = LANDMARK_WALL, { x0, x1, z0, z1 } = box;
    this.ground(x0, x1, z0, z1, this.stone, 0.006);
    const gap = (a: number, b: number, at: number, w: number) => [[a, at - w / 2], [at + w / 2, b]] as const;
    // West and east walls run the full depth; north and south walls sit between them.
    const westParts = door.side === "west" ? gap(z0, z1, door.z, door.width) : [[z0, z1]] as const;
    const eastParts = door.side === "east" ? gap(z0, z1, door.z, door.width) : [[z0, z1]] as const;
    const southParts = door.side === "south" ? gap(x0, x1, door.x, door.width) : [[x0, x1]] as const;
    for (const [a, b] of westParts) this.wall(x0 - t, x0, a, b, height, color);
    for (const [a, b] of eastParts) this.wall(x1, x1 + t, a, b, height, color);
    for (const [a, b] of southParts) this.wall(a, b, z1, z1 + t, height, color);
    this.wall(x0, x1, z0 - t, z0, height, color);
    // Colour the lintel to match the doorposts.
    if (door.side !== "south") {
      const x = door.side === "west" ? x0 - t / 2 : x1 + t / 2;
      this.box(t, height - 4.6, door.width + 0.4, x, 4.6 + (height - 4.6) / 2, door.z, color, this.scene, true);
      this.box(t + 0.3, 0.4, door.width + 1.2, x, 4.55, door.z, trim);
    } else {
      const z = z1 + t / 2;
      this.box(door.width + 0.4, height - 4.6, t, door.x, 4.6 + (height - 4.6) / 2, z, color, this.scene, true);
      this.box(door.width + 1.2, 0.4, t + 0.3, door.x, 4.55, z, trim);
    }
    if (roof === "open") {
      for (const [a, b, zz] of [[x0, x1, z0 - t / 2], [x0, x1, z1 + t / 2]] as const) this.box(b - a + 2 * t, 0.3, t + 0.6, (a + b) / 2, height + 0.15, zz, "#b8653f");
      for (const xx of [x0 - t / 2, x1 + t / 2]) this.box(t + 0.6, 0.3, z1 - z0, xx, height + 0.15, (z0 + z1) / 2, "#b8653f");
    } else {
      const vaulted = name === "cistern" || name === "cathedral";
      this.box(x1 - x0, 0.3, z1 - z0, (x0 + x1) / 2, height + 0.15, (z0 + z1) / 2, vaulted ? trim : "#f3efe2");
      if (!vaulted) {
        const sky = this.box(8, 0.06, 10, (x0 + x1) / 2, height - 0.04, (z0 + z1) / 2, "#dbe9e5");
        sky.material = this.material("#dbe9e5").clone(); sky.material.emissive.set("#dbe9e5"); sky.material.emissiveIntensity = 0.5;
      }
      if (roof === "tiles") this.roof(x0, x1, z0, z1, height + 0.3, 2.6);
    }
    const details = new Masonry();
    const south = door.side === "south";
    decorateLandmark(details, name, south ? x1 - x0 : z1 - z0, south ? z1 - z0 : x1 - x0, door.width);
    const facade = details.finish(this.scene);
    if (door.side === "south") facade.position.set(door.x, 0, z1 + t);
    else {
      const west = door.side === "west";
      facade.position.set(west ? x0 - t : x1 + t, 0, door.z);
      facade.rotation.y = west ? -Math.PI / 2 : Math.PI / 2;
    }
    for (const side of [x0 - t, x1 + t]) this.box(0.1, 0.2, z1 - z0, side + (side < (x0 + x1) / 2 ? t + 0.05 : -t - 0.05), 0.1, (z0 + z1) / 2, "#b5a07e");
  }

  private buildCorso() {
    const c = CITY, k = c.corso;
    this.ground(-k.arcade - 0.5, k.arcade + 0.5, k.z0 - 2, k.z1 + 2, this.cobbles, 0.003);
    this.box(4, 0.012, k.z1 - k.z0, 0, 0.012, (k.z0 + k.z1) / 2, "#e4dccb");
    const rear = k.arcade + 10;
    for (const side of [-1, 1]) {
      for (const z of [10, 1, -9, -19, -29, -39, -49, -59, -69]) {
        if (Math.abs(z - k.passageZ) < 4) continue;
        this.column(side * k.x, z, arcadeHeight - .45, .3);
      }
      const row = corsoRows[side < 0 ? 0 : 1];
      const width = (k.z1 - k.z0) / row.length;
      const center = side * (k.x + rear) / 2, yaw = -side * Math.PI / 2;
      for (const [i, house] of row.entries()) {
        const z1 = k.z1 - i * width, z0 = z1 - width, zc = (z0 + z1) / 2;
        // The upper floor overhangs the square pavements and the arcade. Keep
        // the plaster behind the example sentences pale on both sides.
        const tint = new THREE.Color(house.plaster).lerp(new THREE.Color("#fff2da"), .7);
        const groundWall = (a: number, b: number) => {
          const x = side * (k.arcade + rear) / 2, z = (a + b) / 2;
          this.wall(x - 5, x + 5, a, b, arcadeHeight, `#${tint.getHexString()}`);
          this.box(.06, .34, b - a, side * k.arcade, .17, z, house.paint);
        };
        if (z0 < k.passageZ && z1 > k.passageZ) {
          groundWall(z0, k.passageZ - 3);
          groundWall(k.passageZ + 3, z1);
          const lintel = arcadeHeight - 3.8;
          this.box(rear - k.arcade, lintel, 6, side * (k.arcade + rear) / 2, arcadeHeight - lintel / 2, k.passageZ, house.plaster, this.scene, true);
        } else groundWall(Math.max(z0, k.z0 + 2.1), Math.min(z1, k.z1 - 2.1));

        this.box(rear - k.x, house.height - arcadeHeight, width, center, (house.height + arcadeHeight) / 2, zc, house.plaster, this.scene, true);
        if (house.roof === "tiles")
          this.roof(center - (rear - k.x) / 2, center + (rear - k.x) / 2, z0, z1, house.height, 2);
        corsoElevation(this.scene, house, width, side * k.x, zc, yaw, "street");
        corsoElevation(this.scene, house, width, side * rear, zc, -yaw, "rear");
        if (i === 0) corsoElevation(this.scene, house, rear - k.x, center, z1, 0, "end");
        if (i === row.length - 1) corsoElevation(this.scene, house, rear - k.x, center, z0, Math.PI, "end");
      }
      for (const z of [k.z1 - 12, k.z1 - 32, k.z1 - 52, k.z1 - 72]) this.lamp(side * 6.6, z, 4.2);
    }
    for (const side of [-1, 1]) this.plant(side * 6.2, k.passageZ + 8, 1.1);
    this.sign("CATHEDRAL SQUARE AHEAD", "PARK WEST · MARKET EAST · PASSAGES HALFWAY", 0, 6, k.z0 + 1.2, 0, 8);
  }

  private buildPark() {
    const c = CITY, p = c.park;
    this.ground(p.x0, p.x1, p.z0, p.z1, this.material("#8a9c72"), 0.002);
    // Gravel paths in a cross and around the pond.
    this.box(6, 0.02, p.z1 - p.z0, (p.x0 + p.x1) / 2, 0.012, (p.z0 + p.z1) / 2, "#e0d9c3");
    this.box(p.x1 - p.x0, 0.02, 6, (p.x0 + p.x1) / 2, 0.014, c.corso.passageZ, "#e0d9c3");
    this.ground(p.x1 - 2, -c.corso.arcade, c.corso.passageZ - 3, c.corso.passageZ + 3, this.cobbles, 0.004);
    for (const side of [-1, 1]) this.wall(p.x1 - 0.3, p.x1 + 0.3, side > 0 ? c.corso.passageZ + 3 : p.z0, side > 0 ? p.z1 : c.corso.passageZ - 3, 2.4, "#d5c6a6");
    for (const [x0, x1] of [[p.x0, p.x1]] as const) { this.wall(x0, x1, p.z0 - 0.3, p.z0 + 0.3, 2.4, "#d5c6a6"); this.wall(x0, x1, p.z1 - 0.3, p.z1 + 0.3, 2.4, "#d5c6a6"); }
    this.wall(p.x0 - 0.3, p.x0 + 0.3, p.z0, p.z1, 2.4, "#d5c6a6");
    const pond = p.pond;
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: "#739e9b", roughness: 0.25, metalness: 0.28, transparent: true, opacity: 0.9 }));
    water.rotation.x = -Math.PI / 2; water.scale.set(pond.rx, pond.rz, 1); water.position.set(pond.x, 0.05, pond.z); this.scene.add(water);
    const rim = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 40), this.material("#bfbca1"));
    rim.rotation.x = -Math.PI / 2; rim.scale.set(pond.rx, pond.rz, 1); rim.position.set(pond.x, 0.06, pond.z); this.scene.add(rim);
    this.obstacles.push({ x: pond.x, z: pond.z, rx: pond.rx + 0.5, rz: pond.rz + 0.5, round: true });
    for (let i = 0; i < 8; i++) {
      const lily = this.botany.lily(i);
      // Lilies grow around the bank, outside the pedal boats' turning circle.
      const angle = i * Math.PI / 4;
      lily.position.set(pond.x + Math.sin(angle) * (pond.rx - .65), .07, pond.z + Math.cos(angle) * (pond.rz - .65));
      lily.rotation.y = i * 2.4; this.scene.add(lily);
    }
    // Bandstand landmark on the south lawn.
    const b = p.bandstand;
    const gazebo = new Masonry(), jade = "#16675e", gilt = "#ebad4f";
    gazebo.add(new THREE.CylinderGeometry(b.r, b.r + .3, .5, 8), 0, .25, 0, "#fff0cd");
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4, radius = b.r - .4;
      gazebo.add(new THREE.CylinderGeometry(.12, .16, 4, 8), Math.sin(angle) * radius, 2.5, Math.cos(angle) * radius, jade);
      const a = angle + Math.PI / 8;
      const arch = new THREE.TorusGeometry(radius * Math.sin(Math.PI / 8), .095, 5, 12, Math.PI).scale(1, .68, 1);
      gazebo.add(arch, Math.sin(a) * 2.96, 3.57, Math.cos(a) * 2.96, gilt, 0, 0, a);
    }
    gazebo.add(new THREE.CylinderGeometry(b.r + .46, b.r + .46, .24, 8), 0, 4.5, 0, gilt);
    gazebo.add(new THREE.CylinderGeometry(.72, b.r + .4, 1.88, 8), 0, 5.55, 0, jade);
    gazebo.add(new THREE.CylinderGeometry(.58, .58, .65, 8), 0, 6.8, 0, "#fff0cd");
    gazebo.add(new THREE.ConeGeometry(.98, .87, 8), 0, 7.54, 0, jade);
    gazebo.add(new THREE.SphereGeometry(.22, 8, 6), 0, 8, 0, gilt);
    gazebo.finish(this.scene).position.set(b.x, 0, b.z);
    this.obstacles.push({ x: b.x, z: b.z, rx: b.r + 0.3, rz: b.r + 0.3, round: true });
    // Trees, beds and benches keep clear of the display sightlines.
    const spots: [number, number, number][] = [[-58, -14, 1.2], [-26, -14, 1.1], [-58, -58, 1.3], [-24.5, -59, 1.2], [-34, -50, 1.1], [-56, -34, 1.0], [-26, -40, 1.1], [-50, -20, 1.0]];
    spots.forEach(([x, z, size], i) => this.tree(x, z, size, i + 3));
    const beds = this.botany.flowerBeds();
    beds.position.set(-42 + 0, 0, -36 + 92); beds.scale.setScalar(0.6); this.scene.add(beds);
    this.bench(-36, -20, Math.PI); this.bench(-48, -20, Math.PI); this.bench(-42, -54, 0);
    this.lamp(-38, -30); this.lamp(-46, -30); this.lamp(-42, -46);
    this.districtSign(4, p.x1 - 0.5, 3.4, c.corso.passageZ - 5.5, Math.PI / 2, 4.4);
    this.districtSign(9, p.x1 - 0.5, 3.4, c.corso.passageZ + 5.5, Math.PI / 2, 4.4);
  }

  private buildMarket() {
    const c = CITY, mk = c.market, center = MARKET_CENTER;
    this.ground(mk.x0, mk.x1, mk.z0, mk.z1, this.cobbles, 0.002);
    this.ground(c.corso.arcade, mk.x0 + 2, c.corso.passageZ - 3, c.corso.passageZ + 3, this.cobbles, 0.004);
    for (const side of [-1, 1]) this.wall(mk.x0 - 0.3, mk.x0 + 0.3, side > 0 ? c.corso.passageZ + 3 : mk.z0, side > 0 ? mk.z1 : c.corso.passageZ - 3, 2.4, "#d5c6a6");
    this.wall(mk.x0, mk.x1, mk.z0 - 0.3, mk.z0 + 0.3, 2.4, "#d5c6a6"); this.wall(mk.x0, mk.x1, mk.z1 - 0.3, mk.z1 + 0.3, 2.4, "#d5c6a6");
    this.wall(mk.x1 - 0.3, mk.x1 + 0.3, mk.z0, mk.z1, 2.4, "#d5c6a6");
    const stallColors = ["#217d48", "#c65127", "#176b99", "#825583", "#cc384b", "#0c8983"];
    const slots = DISTRICTS[12].slots;
    slots.forEach((p, slot) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw; this.scene.add(g);
      const color = stallColors[slot];
      // The stall's goods and posts are behind its painting, never across its view.
      this.box(7.2, 0.2, 3, 0.85, 0.1, -1.5, "#b7a181", g);
      this.box(7.2, 1.15, 0.8, 0.85, 0.65, -2.2, "#95734e", g);
      for (const x of [-2.6, 4.3]) for (const z of [-0.6, -2.8]) this.box(0.11, 6.2, 0.11, x, 3.1, z, "#8d7050", g);
      // Mount each maker's wares above the canvas. Match by exhibit, since
      // the order of the market missions differs from the order of the stalls.
      const word = this.options.exhibits.find(e => e.room === 12 && e.slot === slot)?.word;
      const crest = new Masonry(), cream = "#ffedbc", gold = "#ffb32e";
      for (let stripe = 0; stripe < 12; stripe++) {
        const x = (stripe - 5.5) * .62, cloth = stripe % 2 ? cream : color;
        crest.box(.62, .09, 3.7, x, -.15, -1.15, cloth, 0, .09);
        crest.box(.62, .3, .08, x, -.44, .69, cloth);
      }
      crest.box(3.2, .29, 1.3, 0, -.16, 0, color);
      crest.box(3.3, .1, 1.4, 0, 0, 0, gold);
      if (word === "mineral") {
        for (const i of [-1, 1, 0]) {
          crest.add(new THREE.SphereGeometry(1, 12, 8).scale(.48, 1.12, .28), i * .65, i ? .88 : 1.12, i ? 0 : .27, i ? "#378037" : "#89bd35", -i * .81);
          crest.box(.07, 1.44, .07, i * .65, i ? .88 : 1.12, i ? .22 : .49, "#d9e971", -i * .81);
        }
      } else if (word === "texture") {
        crest.add(new THREE.SphereGeometry(1, 16, 10).scale(1.58, .79, .66), 0, .76, 0, "#ed8a22");
        for (const x of [-.71, 0, .71]) crest.add(new THREE.SphereGeometry(1, 8, 6).scale(.12, .44, .13), x, 1.07, x ? .46 : .55, cream, -.47);
      } else if (word === "surface") {
        for (const x of [-.91, .91]) crest.add(new THREE.TorusGeometry(.4, .11, 6, 16), x, 1.27, 0, gold);
        crest.add(new THREE.SphereGeometry(.95, 16, 10), 0, .95, 0, color);
        crest.add(new THREE.CylinderGeometry(.96, .96, .22, 16), 0, .95, 0, cream);
        crest.add(new THREE.CylinderGeometry(.48, .41, .56, 16), 0, 1.88, 0, color);
        crest.add(new THREE.CylinderGeometry(.6, .6, .16, 16), 0, 2.16, 0, gold);
      } else if (word === "formation") {
        for (const x of [-1.12, 1.12]) crest.box(.67, .84, .84, x, .45, 0, "#bf896d");
        for (let i = -3; i <= 3; i++) {
          const a = i * Math.PI / 7;
          crest.box(.51, i ? .68 : .88, .86, Math.sin(a) * 1.13, .86 + Math.cos(a) * 1.13, 0, i % 2 ? "#d09a73" : cream, -a);
        }
      } else if (word === "structure") {
        for (const x of [-.69, .69]) crest.box(1.04, 1, .91, x, .54, 0, x < 0 ? "#2285b8" : color);
        crest.box(2.74, .46, .95, 0, 1.25, 0, gold);
        crest.add(new THREE.ConeGeometry(1.39, 1, 4), 0, 1.98, 0, color, 0, 0, Math.PI / 4);
      } else if (word === "durable") {
        for (const x of [-.76, .76]) for (const z of [-.42, .42]) crest.box(.24, 1.62, .24, x, .81, z, "#934928", x * .25);
        crest.box(1.65, .19, .19, 0, .64, .42, gold);
        crest.add(new THREE.CylinderGeometry(1.22, 1.22, .38, 18), 0, 1.66, 0, color);
        crest.add(new THREE.CylinderGeometry(1.14, 1.23, .15, 18), 0, 1.9, 0, gold);
      }
      crest.finish(g).position.set(.85, 6.3, -.4);
      for (let crate = 0; crate < 3; crate++) {
        const x = -1.65 + crate * 2.3;
        this.box(1.7, 0.45, 0.7, x, 1.35, -2.2, "#b18b54", g);
        for (let slat = 0; slat < 4; slat++) this.box(0.08, 0.5, 0.77, x - 0.7 + slat * 0.46, 1.35, -2.2, "#775d3a", g);
        for (let fruit = 0; fruit < 8; fruit++) {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), this.material(["#c68244", "#7c9957", "#b8624e"][(slot + crate) % 3]));
          ball.position.set(x - 0.55 + (fruit % 4) * 0.36, 1.63 + (fruit > 3 ? 0.07 : 0), -2.38 + Math.floor(fruit / 4) * 0.34); g.add(ball);
        }
      }
      const obstacleCenter = new THREE.Vector3(0.85, 0, -1.6).applyAxisAngle(Y_AXIS, p.yaw);
      const cs = Math.abs(Math.cos(p.yaw)), sn = Math.abs(Math.sin(p.yaw));
      this.obstacles.push({ x: p.x + obstacleCenter.x, z: p.z + obstacleCenter.z, rx: cs * 3.8 + sn * 1.7, rz: sn * 3.8 + cs * 1.7 });
    });
    // Bunting spans the square well above the stalls.
    for (const offset of [-9, 9]) {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) points.push(new THREE.Vector3(mk.x0 + 1 + i * ((mk.x1 - mk.x0 - 2) / 24), 8.8 - Math.sin(i / 24 * Math.PI) * 1.3, center.z + offset));
      const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.025, 4, false), this.material("#756b50")); this.scene.add(cord);
      for (let i = 1; i < 24; i++) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.38, 0, 0, 0.38, 0, 0, 0, -0.75, 0], 3)); geometry.computeVertexNormals();
        const flag = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: stallColors[i % 6], side: THREE.DoubleSide }));
        flag.position.copy(points[i]); this.scene.add(flag);
      }
      for (const x of [mk.x0 + 1, mk.x1 - 1]) this.box(0.16, 9, 0.16, x, 4.5, center.z + offset, "#807157");
    }
    for (const [x, z] of [[mk.x0 + 4, mk.z0 + 4], [mk.x1 - 4, mk.z0 + 4], [mk.x0 + 4, mk.z1 - 4], [mk.x1 - 4, mk.z1 - 4]] as const) this.tree(x, z, 1.4, x + z);
    this.districtSign(12, mk.x0 + 0.5, 3.4, c.corso.passageZ - 5.5, -Math.PI / 2, 4.4);
  }

  private buildCathedralSquare() {
    const c = CITY, sq = c.cathedralSquare;
    this.ground(-sq.x, sq.x, sq.z0, sq.z1 + 2, this.cobbles, 0.003);
    this.ground(-c.sideLanes.x1, c.sideLanes.x1, c.cathedral.z0 - 2, sq.z0, this.cobbles, 0.004);
    const st = sq.statue;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 2.2, 8), this.material("#cfc4a6"));
    plinth.position.set(st.x, 1.1, st.z); plinth.castShadow = true; this.scene.add(plinth);
    const figure = new THREE.Group(); figure.position.set(st.x, 2.2, st.z); this.scene.add(figure);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.6, 12), this.material("#7c8773", 0.4, 0.3)); body.position.y = 1.3; figure.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), this.material("#7c8773", 0.4, 0.3)); head.position.y = 3; figure.add(head);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 1.6, 8), this.material("#7c8773", 0.4, 0.3)); arm.position.set(0.5, 2.2, -0.3); arm.rotation.z = -1.1; arm.rotation.x = 0.6; figure.add(arm);
    this.obstacles.push({ x: st.x, z: st.z, rx: st.r, rz: st.r, round: true });
    for (const x of [-22, 22]) for (const z of [-78, -102]) this.lamp(x, z, 4.4);
    for (const x of [-12, 12]) { this.bench(x, -76, Math.PI); this.bench(x, -104, 0); }
    for (const side of [-1, 1]) this.tree(side * 26, -104, 1.6, 40 + side, false);
    this.building("palazzo", c.palazzo, { side: "east", z: c.palazzo.door.z, width: 6 });
    this.building("guildhall", c.guildhall, { side: "west", z: c.guildhall.door.z, width: 6 });
    this.districtSign(10, c.palazzo.x1 + 0.95, 6.4, c.palazzo.door.z, Math.PI / 2, 5.4);
    this.districtSign(2, c.guildhall.x0 - 0.95, 6.4, c.guildhall.door.z, -Math.PI / 2, 5.4);
    // Chandeliers in the two grand halls.
    for (const hall of [c.palazzo, c.guildhall]) {
      const x = (hall.x0 + hall.x1) / 2, z = (hall.z0 + hall.z1) / 2;
      const ceiling = hall === c.palazzo ? landmarks.palazzo.height : landmarks.guildhall.height;
      this.box(.1, ceiling - 7.6, .1, x, (ceiling + 7.6) / 2, z, "#9b7b40");
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.055, 6, 24), this.material("#b08a44", 0.3, 0.5));
      ring.rotation.x = Math.PI / 2; ring.position.set(x, 7.6, z); this.scene.add(ring);
      for (let i = 0; i < 10; i++) {
        const glow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), this.material("#fff3cf").clone());
        (glow.material as THREE.MeshStandardMaterial).emissive.set("#ffe8ae"); (glow.material as THREE.MeshStandardMaterial).emissiveIntensity = 1;
        glow.position.set(x + Math.sin(i * Math.PI / 5) * 1.65, 7.95, z + Math.cos(i * Math.PI / 5) * 1.65); this.scene.add(glow);
      }
    }
  }

  private buildCathedral() {
    const c = CITY, ca = c.cathedral, x0 = -ca.x, x1 = ca.x;
    this.building("cathedral", { x0, x1, z0: ca.z0, z1: ca.z1 }, { side: "south", x: 0, width: ca.door * 2 });
    // Nave columns, tall windows, and the dome over the crossing.
    for (const x of [-12, 12]) for (const z of [-118, -126, -134, -142]) this.column(x, z, 12, 0.5, "#eadeca");
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 4, 32), this.material("#e9dcc4"));
    drum.position.set(0, 16.3, -130); drum.castShadow = true; this.scene.add(drum);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), this.material("#238789", 0.5, 0.2));
    dome.position.set(0, 18.3, -130); dome.castShadow = true; this.scene.add(dome);
    const lanternTop = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3, 12), this.material("#e9dcc4"));
    lanternTop.position.set(0, 28.5, -130); this.scene.add(lanternTop);
    const cross = this.box(0.25, 2.2, 0.25, 0, 31.2, -130, "#b08a44"); cross.castShadow = true;
    this.box(1.2, 0.25, 0.25, 0, 31.6, -130, "#b08a44");
    // Inside: an oculus and a ring of light under the dome.
    const oculus = new THREE.Mesh(new THREE.CircleGeometry(4.5, 32), new THREE.MeshBasicMaterial({ color: "#dbe9e5" }));
    oculus.rotation.x = Math.PI / 2; oculus.position.set(0, 13.9, -130); this.scene.add(oculus);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 1.8, 12), this.material("#b08a44", 0.35, 0.6));
    bell.position.set(0, 26, -130); this.scene.add(bell);
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 22, 5), this.material("#e9dcc4"));
      tower.position.set(side * 16, 11, ca.z1 - 2); tower.castShadow = true; this.scene.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.92, 4, 4), this.material(landmarks.cathedral.trim));
      cap.rotation.y = Math.PI / 4; cap.position.set(side * 16, 24, ca.z1 - 2); this.scene.add(cap);
    }
    this.districtSign(5, 0, 6.65, ca.z1 + 0.95, 0, 7);
  }

  private buildCistern() {
    const c = CITY, ci = c.cistern;
    this.building("cistern", ci, { side: "west", z: ci.door.z, width: 6 });
    this.districtSign(13, ci.x0 - 0.95, 5.75, ci.door.z, -Math.PI / 2, 5.4);
    this.ground(ci.x0, ci.x1, ci.z0, ci.z1, this.material("#426273"), 0.02);
    for (const x of [ci.x0 + 8, ci.x0 + 20]) for (const z of [ci.z0 + 8, ci.z0 + 16, ci.z0 + 24]) this.column(x, z, 7, 0.45, "#458f99");
    for (const [x, z] of [[ci.x0 + 4, ci.z0 + 4], [ci.x1 - 4, ci.z0 + 4], [ci.x0 + 4, ci.z1 - 4], [ci.x1 - 4, ci.z1 - 4]] as const) {
      this.box(0.32, 1.35, 0.32, x, 0.675, z, "#4d5551");
      const glass = this.box(0.24, 0.35, 0.24, x, 1.32, z, "#efd29a");
      glass.material = this.material("#efd29a").clone(); glass.material.emissive.set("#ffd494"); glass.material.emissiveIntensity = 1.2;
      this.obstacles.push({ x, z, rx: 0.4, rz: 0.4 });
    }
    const light = new THREE.PointLight("#ffd99e", 22, 40, 1.6);
    light.position.set((ci.x0 + ci.x1) / 2, 5, (ci.z0 + ci.z1) / 2); this.scene.add(light);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(6, 10), new THREE.MeshStandardMaterial({ color: "#278e9a", roughness: 0.2, metalness: 0.4 }));
    pool.rotation.x = -Math.PI / 2; pool.position.set((ci.x0 + ci.x1) / 2, 0.03, (ci.z0 + ci.z1) / 2); this.scene.add(pool);
    this.box(6.4, 0.3, 0.3, (ci.x0 + ci.x1) / 2, 0.15, (ci.z0 + ci.z1) / 2 - 5.1, "#5f6058"); this.box(6.4, 0.3, 0.3, (ci.x0 + ci.x1) / 2, 0.15, (ci.z0 + ci.z1) / 2 + 5.1, "#5f6058");
    this.box(0.3, 0.3, 10.4, (ci.x0 + ci.x1) / 2 - 3.1, 0.15, (ci.z0 + ci.z1) / 2, "#5f6058"); this.box(0.3, 0.3, 10.4, (ci.x0 + ci.x1) / 2 + 3.1, 0.15, (ci.z0 + ci.z1) / 2, "#5f6058");
    this.obstacles.push({ x: (ci.x0 + ci.x1) / 2, z: (ci.z0 + ci.z1) / 2, rx: 3.4, rz: 5.4 });
  }

  private streetSurface(points: { x: number; z: number }[], halfWidth: number) {
    const vertices: number[] = [], uv: number[] = [], indices: number[] = [];
    let distance = 0;
    points.forEach((p, i) => {
      const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
      const nx = -(after.z - before.z) / length, nz = (after.x - before.x) / length;
      if (i) distance += Math.hypot(p.x - before.x, p.z - before.z);
      for (const side of [-1, 1]) {
        vertices.push(p.x + nx * halfWidth * side, .008, p.z + nz * halfWidth * side);
        uv.push((side + 1) * halfWidth / 12, distance / 18);
      }
      if (i) { const k = i * 2; indices.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.cobbles); mesh.receiveShadow = true; this.scene.add(mesh);
  }

  private buildOldTown() {
    const c = CITY;
    // Grass separates the houses. Keep the canal open below the bridges.
    for (const side of [-1, 1]) this.ground(side < 0 ? -c.wallX : c.canal.x, side < 0 ? -c.canal.x : c.wallX,
      c.wallNorth, c.promenade.z1, this.material("#acb990"), -.015);
    this.ground(-c.wallX, c.wallX, c.promenade.z0 - 1, c.promenade.z1 + 1, this.cobbles, .003);
    for (const side of [-1, 1]) {
      this.ground(side < 0 ? -c.wallX : OUTER_EDGE, side < 0 ? -OUTER_EDGE : c.wallX, c.wallNorth, c.promenade.z0, this.cobbles, .003);
      this.ground(side < 0 ? -c.canal.street : c.canal.x, side < 0 ? -c.canal.x : c.canal.street,
        c.canal.z0, c.canal.z1, this.cobbles, .003);
    }
    for (const road of CITY_ROADS) if (road.id !== "avenue-0") this.streetSurface(road.points, road.halfWidth);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(c.canal.x * 2, c.canal.z1 - c.canal.z0),
      new THREE.MeshStandardMaterial({ color: "#5f8e93", roughness: .2, metalness: .35 }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, -1.1, (c.canal.z0 + c.canal.z1) / 2); this.scene.add(water);
    for (const side of [-1, 1]) this.box(.3, 1.6, c.canal.z1 - c.canal.z0, side * c.canal.x, -.8, (c.canal.z0 + c.canal.z1) / 2, "#a99a7c");
    for (const z of [...LANE_ZS, c.canal.z1 - 2, c.canal.z0 + 2]) {
      this.box(c.canal.x * 2 + 1.2, .3, LANE_HALF * 2, 0, -.16, z, "#d3c8ad", this.scene, true);
      for (const side of [-1, 1]) this.box(c.canal.x * 2 + 1.2, .7, .2, 0, .45, z + side * (LANE_HALF + .1), "#bfae8d");
    }
    for (let z = c.canal.z1 - 10; z > c.canal.z0; z -= 25) {
      if (LANE_ZS.some(lz => Math.abs(z - lz) < 8)) continue;
      this.lamp(-6.8, z, 3.4); this.lamp(6.8, z, 3.4);
    }
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const center = lanePoint(lane, 0), count = laneHouseCount(lane);
      const marker = this.canvasTexture(512, 256, ctx => {
        ctx.fillStyle = "#ece4ce"; ctx.fillRect(0, 0, 512, 256); ctx.strokeStyle = "#9b8962"; ctx.lineWidth = 4; ctx.strokeRect(10, 10, 492, 236);
        ctx.fillStyle = "#53634d"; ctx.textAlign = "center"; ctx.font = '500 58px "DM Sans"';
        ctx.fillText(`${translate("LANE", this.options.locale)} ${lane + 1}`, 256, 102);
        ctx.font = '30px "DM Sans"'; ctx.fillText(`${count} ${translate("HOUSES", this.options.locale)}`, 256, 183);
      }, true);
      const plaque = this.panel(marker, 4.5, 2.25, center.x, .027, center.z, this.scene); plaque.rotation.x = -Math.PI / 2;
      // Pocket gardens sit between the back walls of successive lanes.
      if (laneRow(lane) < MAX_LANES - 1 && lane + 1 < LANE_COUNT) for (const side of [-1, 1]) {
        const a = lanePoint(lane, side * 64), b = lanePoint(lane + 1, side * 64);
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
        const lawn = new THREE.Mesh(new THREE.CircleGeometry(10, 32), this.material("#91a67c"));
        lawn.rotation.x = -Math.PI / 2; lawn.position.set(x, -.006, z); this.scene.add(lawn);
        this.tree(x - 4, z - 3, 1.25, lane * 7 + side, true);
        this.tree(x + 4, z + 3, 1.1, lane * 7 + 3, true);
        this.bench(x, z + 7, Math.PI / 8 * side);
      }
    }
    for (let i = 0; i < ROOT_COUNT; i++) {
      const origin = rootRoomTransform(ROOT_START + i);
      this.zones.push({ room: ROOT_START + i, x: origin.x, z: origin.z, group: null, textures: [], localized: [], frames: [], paintings: [] });
    }
    const lastLane = LANE_COUNT - 1;
    for (let slot = laneHouseCount(lastLane); slot < HOUSES_PER_LANE; slot++) {
      const h = rootRoomTransform(ROOT_START + lastLane * HOUSES_PER_LANE + slot);
      this.tree(h.x - 3, h.z, 1.2, slot + 60, true); this.tree(h.x + 4, h.z + 3, 1.1, slot + 61, true);
    }
    this.sign("THE OLD TOWN", "ROOT FAMILIES · THEME HOUSES · WORD FAMILIES · LEVEL LANES", 0, 5.6, c.promenade.z1 + .5, 0, 9);
  }

  private buildLandmarks() {
    const c = CITY;
    // Bell tower beyond the last bridge, and the observatory on its hill outside the walls.
    const bt = c.bellTower;
    const stone = "#ffe6bc", copper = "#246a69", brass = "#efa636";
    // Leave the bell chamber open on all four sides above the clock.
    this.box(6, 23, 6, bt.x, 11.5, bt.z, "#bc4d32", this.scene, true);
    const tower = new Masonry();
    for (const dx of [-2.65, 2.65]) for (const dz of [-2.65, 2.65]) {
      tower.box(.85, 30, .85, dx, 15, dz, stone);
      tower.box(1.22, .56, 1.22, dx, 29.3, dz, stone);
    }
    for (const y of [8, 16.8, 23, 29.8]) {
      tower.box(6.9, .46, 6.9, 0, y, 0, stone);
      tower.box(6.45, .2, 6.45, 0, y - .33, 0, copper);
    }
    for (const x of [-.74, .74]) {
      tower.box(.88, 3, .14, x, 12.5, 3, "#452e35");
      tower.add(new THREE.CircleGeometry(.44, 12, 0, Math.PI), x, 14, 3.06, "#452e35");
    }
    tower.add(new THREE.TorusGeometry(1.73, .16, 6, 32), 0, 20, 3.06, brass);
    tower.box(.28, 1.7, .28, 0, 29, 0, "#533226");
    tower.add(new THREE.CylinderGeometry(.74, 1.44, 2.4, 16), 0, 27.1, 0, brass);
    tower.add(new THREE.CylinderGeometry(1.43, 1.74, .43, 16), 0, 25.78, 0, brass);
    tower.add(new THREE.SphereGeometry(.41, 10, 6), 0, 25.36, 0, "#a4632a");
    tower.add(new THREE.ConeGeometry(5.2, 6.6, 4), 0, 33.24, 0, copper, 0, 0, Math.PI / 4);
    tower.add(new THREE.SphereGeometry(.56, 10, 8), 0, 36.67, 0, brass);
    tower.finish(this.scene).position.set(bt.x, 0, bt.z);
    const clock = this.canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#f7f0da"; ctx.beginPath(); ctx.arc(128, 128, 110, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#5b5340"; ctx.lineWidth = 8; ctx.stroke();
      for (let i = 0; i < 12; i++) { ctx.save(); ctx.translate(128, 128); ctx.rotate(i * Math.PI / 6); ctx.fillStyle = "#5b5340"; ctx.fillRect(-4, -100, 8, 18); ctx.restore(); }
      ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128, 60); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(185, 128); ctx.stroke();
    });
    const face = this.panel(clock, 3.6, 3.6, bt.x, 20, bt.z + 3.02); face.rotation.y = 0;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.material("#9ead8d"));
    hill.position.set(c.observatory.x, -14, c.observatory.z); hill.scale.set(70, 34, 60); this.scene.add(hill);
    // A midnight-blue dome with a brass refractor silhouetted against the sky.
    const obs = new Masonry(), enamel = "#263865";
    obs.add(new THREE.CylinderGeometry(5, 5.4, 8, 24), 0, 22, 0, stone);
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      obs.box(1.03, 2.95, .38, Math.sin(angle) * 5.08, 22.9, Math.cos(angle) * 5.08, enamel, 0, 0, angle);
    }
    obs.add(new THREE.CylinderGeometry(5.8, 5.4, .9, 24), 0, 25.32, 0, enamel);
    obs.add(new THREE.CylinderGeometry(5.8, 5.8, .36, 24), 0, 25.93, 0, brass);
    obs.add(new THREE.SphereGeometry(5.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0, 26, 0, enamel);
    obs.add(new THREE.TorusGeometry(5.2, .2, 6, 32, Math.PI), 0, 26, 0, brass);
    const tilt = Math.PI / 3;
    for (const [distance, radius, length, color] of [[6.6, 1.12, 6, brass], [5, 1.69, .85, stone], [9.55, 1.45, 1.12, enamel], [10.14, 1.17, .24, "#7fc8db"]] as const)
      obs.add(new THREE.CylinderGeometry(radius, radius, length, 16), distance * Math.sin(tilt), 26 + distance * Math.cos(tilt), 0, color, -tilt);
    obs.finish(this.scene).position.set(c.observatory.x, 0, c.observatory.z);
    for (let i = 0; i < 14; i++) {
      const hillock = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.material(["#9ead8d", "#899e87", "#b2bca0"][i % 3]));
      hillock.position.set(-160 + i * 26, -8, c.observatory.z - 90 - (i % 3) * 30);
      hillock.scale.set(28 + (i % 3) * 10, 18 + (i % 4) * 6, 26); this.scene.add(hillock);
    }
    // Cypresses along the walls outside, seen over the ramparts.
    for (let z = c.wallSouth - 30; z > c.wallNorth; z -= 36) for (const side of [-1, 1]) {
      const cypress = new THREE.Mesh(new THREE.ConeGeometry(1.4, 12, 8), this.material("#3f5a45"));
      cypress.position.set(side * (c.wallX + 6), 6, z); this.scene.add(cypress);
    }
  }

  private buildExhibits() {
    this.checkTextures = [false, true].map((checked) =>
      this.canvasTexture(128, 128, (ctx) => {
        ctx.fillStyle = checked ? "#42694e" : "#e8b945";
        ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = checked ? "#fff9e8" : "#86621b";
        ctx.lineWidth = 6;
        ctx.strokeRect(18, 18, 92, 92);
        if (checked) {
          ctx.lineWidth = 12;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(36, 63);
          ctx.lineTo(55, 84);
          ctx.lineTo(93, 43);
          ctx.stroke();
        }
      }),
    );
    this.videoTexture = this.canvasTexture(128, 92, (ctx) => {
      ctx.fillStyle = "#cc4336";
      ctx.beginPath();
      ctx.roundRect(4, 4, 120, 84, 20);
      ctx.fill();
      ctx.fillStyle = "#fff9ed";
      ctx.beginPath();
      ctx.moveTo(51, 24);
      ctx.lineTo(51, 68);
      ctx.lineTo(88, 46);
      ctx.fill();
    });
    // Thematic galleries and the garden are built once; root-room displays belong to zones.
    for (const [index, exhibit] of this.options.exhibits.entries())
      for (const placement of exhibitPlacements(exhibit))
        if (!isRootRoom(placement.area)) this.buildDisplay(exhibit, index, placement, this.scene);
  }

  private buildDisplay(
    exhibit: Exhibit,
    index: number,
    placement: { x: number; z: number; yaw: number; area: number },
    parent: THREE.Object3D,
  ) {
    const loader = new THREE.TextureLoader();
    const outdoor = freestanding(placement.area);
    const group = new THREE.Group();
    group.position.set(placement.x, 0, placement.z);
    group.rotation.y = placement.yaw;
    group.scale.setScalar(displayScale(placement.area));
    parent.add(group);
    if (outdoor) {
      // Solid, freestanding display walls face clear paths in the park, market and mole.
      this.box(5.6, 5.1, 0.28, 0.85, 2.55, -0.19, "#ddd9c4", group, true);
      this.box(5.85, 0.16, 0.48, 0.85, 5.18, -0.19, "#b8a078", group, true);
      this.box(5.7, 0.15, 0.65, 0.85, 0.075, -0.19, "#c6bfa6", group);
      const center = new THREE.Vector3(0.85, 0, -0.19).applyAxisAngle(
        Y_AXIS,
        placement.yaw,
      );
      const c = Math.abs(Math.cos(placement.yaw)), s = Math.abs(Math.sin(placement.yaw));
      this.obstacles.push({
        x: placement.x + center.x,
        z: placement.z + center.z,
        rx: c * 3.2 + s * 0.65,
        rz: s * 3.2 + c * 0.65,
      });
    }
    const style = frameFor(exhibit);
    const frameColor = style ? finishes[style][0] : "#9a744f";
    // A mural is painted straight onto the wall: no frame or mat, only a faint halo that glows until the word is checked.
    const mural = !style;
    const frame = mural
      ? this.box(3.0, 3.0, 0.01, 0, 2.85, 0.02, frameColor, group)
      : this.box(2.70, 3.30, 0.13, 0, 3.15, 0.06, frameColor, group, true);
    let texture = this.paintingTextures.get(exhibit.image);
    this.paintingUses.set(exhibit.image, (this.paintingUses.get(exhibit.image) ?? 0) + 1);
    this.activeZone?.paintings.push(exhibit.image);
    if (!texture) {
      texture = loader.load(
        assetUrl(exhibit.image),
        (loaded: THREE.Texture) => {
          if (this.disposed) return;
          const image = loaded.image as HTMLImageElement;
          if (image.width > 768) {
            const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = Math.round(image.height * 768 / image.width);
            canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
            loaded.source = new THREE.Source(canvas); loaded.needsUpdate = true;
          }
          this.needsRender = true;
        },
        undefined,
        () =>
          this.options.onError(
            `The artwork for “${exhibit.word}” could not load. You can still read its exhibit.`,
          ),
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      this.textures.push(texture);
      this.paintingTextures.set(exhibit.image, texture);
    }
    const art = mural
      ? this.panel(texture, 2.84, 2.84, 0, 2.85, 0.03, group)
      : this.panel(texture, 2.16, 2.16, 0, 2.85, 0.177, group);
    const target: ExhibitHit = {
      exhibit,
      action: "open",
      area: placement.area,
    };
    if (style) this.frameMounts.add(group, style, target);
    frame.userData.target = target;
    art.userData.target = target;
    frame.material = this.material(frameColor).clone();
    const isChecked = this.checked.has(exhibit.id);
    if (mural) {
      frame.material.transparent = true;
      frame.material.depthWrite = false;
      frame.material.opacity = isChecked ? 0 : 0.35;
    }
    frame.material.color.set(isChecked ? frameColor : "#daa32e");
    frame.material.emissive.set("#ffc43d");
    frame.material.emissiveIntensity = isChecked ? (this.evening ? LEARNED_GLOW : 0) : 0.32;
    const checkbox = this.panel(
      this.checkTextures[Number(this.checked.has(exhibit.id))],
      0.58,
      0.58,
      1.65,
      4.32,
      0.18,
      group,
    );
    checkbox.userData.target = { ...target, action: "check" };
    (this.activeZone?.frames ?? this.displayFrames).push({
      id: exhibit.id,
      material: frame.material,
      checkedColor: frameColor,
      halo: mural,
      checkbox,
      position: group.position.clone(),
      phase: index * 0.23,
    });
    // The icon occupies only the caption's top row, above all gloss text.
    const video = this.panel(
      this.videoTexture,
      0.24,
      0.1725,
      -1.06,
      1.335,
      0.1,
      group,
    );
    video.userData.target = { ...target, action: "video" };
    const family = isRootRoom(placement.area) ? familyIn(exhibit, placement.area) : undefined;
    const bannerTexture = this.canvasTexture(1024, 260, (ctx) => {
      ctx.fillStyle = "#355d47";
      ctx.fillRect(0, 0, 1024, 260);
      ctx.fillStyle = "#b5bb8d";
      ctx.fillRect(38, 22, 948, 2);
      ctx.fillRect(38, 236, 948, 2);
      let fontSize = 152;
      ctx.font = `500 ${fontSize}px "Cormorant Garamond"`;
      while (ctx.measureText(exhibit.word).width > 908 && fontSize > 80) {
        fontSize -= 2;
        ctx.font = `500 ${fontSize}px "Cormorant Garamond"`;
      }
      ctx.fillStyle = "#faf5e7";
      ctx.textBaseline = "middle";
      if (family) {
        // In a root room the shared root glows gold inside the word.
        const segments = family.pieces.map((piece) => piece.joined);
        let x = 512 - ctx.measureText(exhibit.word).width / 2;
        ctx.textAlign = "left";
        segments.forEach((segment, i) => {
          ctx.fillStyle = i === family.rootIndex ? "#f0c66a" : "#faf5e7";
          ctx.fillText(segment, x, 140);
          x += ctx.measureText(segment).width;
        });
      } else {
        ctx.textAlign = "center";
        ctx.fillText(exhibit.word, 512, 140);
      }
    });
    const banner = this.panel(
      bannerTexture,
      mural ? 2.36 : 2.16,
      0.6,
      0,
      4.32,
      0.177,
      group,
    );
    banner.userData.target = target;
    banner.userData.wordBanner = true;
    this.applyLostLabel(banner);
    const label = this.canvasTexture(
      1024,
      310,
      (ctx) => {
        ctx.fillStyle = "#f5f1e6";
        ctx.fillRect(0, 0, 1024, 310);
        ctx.fillStyle = "#777d66";
        ctx.font = '20px "DM Sans"';
        ctx.fillText(
          `NO. ${String(index + 1).padStart(2, "0")}   /   ${translate(partOfSpeech(exhibit.pos), this.options.locale).toUpperCase()}${
            family ? `   /   ${family.pieces.map((piece) => piece.surface).join(" + ")}` : ""
          }`,
          200,
          46,
        );
        ctx.fillStyle = "#343e31";
        const meaning = exhibit.translations[this.options.locale];
        if (meaning) {
          ctx.font = '42px "DM Sans", sans-serif';
          ctx.fillText(meaning, 45, 123);
        }
        ctx.fillStyle = "#666956";
        ctx.font = '25px "DM Sans"';
        this.wrapText(
          ctx,
          exhibit.definition,
          45,
          meaning ? 183 : 110,
          930,
          37,
        );
      },
      true,
    );
    const plaque = this.panel(label, 2.52, 0.85, 0, 1, 0.05, group);
    plaque.userData.target = target;
    plaque.userData.gameCaption = target.area;
    // In root houses the plaque spells out the word's pieces, so it hides with a lost label.
    plaque.userData.captionFor = exhibit.id;
    this.applyLostLabel(plaque);
    // Examples sit beside the framed sticker, like a curator's note.
    const example = this.canvasTexture(
      500,
      960,
      (ctx) => {
        ctx.fillStyle = "#62674f";
        ctx.font = '20px "DM Sans"';
        ctx.fillText(
          this.options.locale === "zh_TW"
            ? "把單字放進生活"
            : "IN A SENTENCE",
          28,
          68,
        );
        ctx.fillStyle = "#b0a284";
        ctx.fillRect(28, 92, 55, 2);
        ctx.fillStyle = "#505640";
        ctx.font = 'italic 35px "Cormorant Garamond"';
        const end = this.wrapText(
          ctx,
          `“${exhibit.example}”`,
          28,
          150,
          444,
          46,
        );
        const translation =
          exhibit.exampleTranslations[this.options.locale];
        if (translation) {
          ctx.font = '25px "DM Sans", sans-serif';
          ctx.fillStyle = "#69715b";
          this.wrapText(ctx, translation, 28, end + 30, 444, 37);
        }
        ctx.fillStyle = "#6c735e";
        ctx.font = '19px "DM Sans"';
        ctx.fillText(
          this.options.locale === "zh_TW"
            ? "點選畫作，閱讀與聆聽"
            : "Click the artwork to read & listen",
          28,
          915,
        );
      },
      true,
    );
    const note = this.panel(example, 1.45, 2.2, 2.16, 2.76, 0.03, group);
    note.userData.gameCaption = target.area;
    note.userData.captionFor = exhibit.id;
    this.applyLostLabel(note);
  }

  // A lost label shows a question mark on the word banner and hides the curator's note,
  // whose example sentence would give the word away.
  private applyLostLabel(mesh: THREE.Mesh) {
    const id: string | undefined = mesh.userData.captionFor ?? (mesh.userData.wordBanner ? mesh.userData.target.exhibit.id : undefined);
    if (!id) return;
    const lost = this.lostLabels.has(id);
    if (mesh.userData.captionFor) { mesh.visible = !lost; return; }
    const material = mesh.material as THREE.MeshBasicMaterial;
    // While a game covers this banner, work on the texture the game will put back.
    const mask = this.gameMasks.find((m) => m.mesh === mesh);
    const current = () => (mask ? mask.map : material.map);
    const show = (map: THREE.Texture | null) => { if (mask) mask.map = map; else material.map = map; };
    if (lost && !mesh.userData.foundMap) {
      // Shared by every house, so it must not belong to the zone being built.
      const zone = this.activeZone; this.activeZone = null;
      this.lostTexture ??= this.canvasTexture(1024, 256, (ctx) => {
        ctx.fillStyle = "#efe3c4"; ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = "#a8834a"; ctx.lineWidth = 8; ctx.setLineDash([26, 16]); ctx.strokeRect(18, 18, 988, 220);
        ctx.fillStyle = "#8a6a34"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = 'italic 500 150px "Cormorant Garamond", serif'; ctx.fillText("?  ?  ?", 512, 132);
      });
      this.activeZone = zone;
      mesh.userData.foundMap = current();
      show(this.lostTexture);
    } else if (!lost && mesh.userData.foundMap) {
      show(mesh.userData.foundMap);
      delete mesh.userData.foundMap;
    }
  }

  /** Paintings whose word banner blew away today. */
  setLostLabels(ids: string[]) {
    this.lostLabels = new Set(ids);
    this.scene.traverse((object) => { if (object instanceof THREE.Mesh) this.applyLostLabel(object); });
    this.needsRender = true;
  }
  isLostLabel(id: string) { return this.lostLabels.has(id); }

  private shadow(x: number, z: number, w: number, d: number) {
    const texture = this.canvasTexture(128, 128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, "rgba(42,32,16,0.26)");
      gradient.addColorStop(1, "rgba(42,32,16,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });
    const mesh = this.panel(texture, w, d, x, 0.016, z);
    mesh.rotation.x = -Math.PI / 2;
  }

  private plant(x: number, z: number, scale = 1) {
    const group = this.botany.pottedPlant(Math.round(Math.abs(x * 17 + z)));
    group.position.set(x, 0, z);
    group.scale.setScalar(scale);
    this.scene.add(group);
    this.shadow(x, z, 2 * scale, 2 * scale);
    this.obstacles.push({ x, z, rx: 0.55 * scale, rz: 0.55 * scale });
  }

  private buildZone(zone: Zone) {
    const { depth: d } = ROOT_ROOM;
    const index = zone.room, room = this.options.rooms[index], house = room.house!;
    const root = { display: house.display, translations: house.translations, meaning: house.note, origin: house.note, words: house.words };
    const origin = rootRoomTransform(index), design = townhouseDesign(index);
    const { height: h, wood: trim } = design;
    // The zone group sits at the world origin: the house shell is transformed inside it,
    // while displays keep the world placements shared with the map and navigation.
    const zoneGroup = new THREE.Group();
    const hall = new THREE.Group();
    hall.position.set(origin.x, 0, origin.z);
    hall.rotation.y = origin.yaw;
    zoneGroup.add(hall);
    zone.group = zoneGroup;
    this.activeZone = zone;
    buildTownhouse(hall, design, origin.setback);
    if (design.shop) {
      const sky = this.box(6, 0.06, 6, 0, h - 0.03, 0, "#dbe9e5", hall);
      sky.material = this.material("#dbe9e5").clone();
      sky.material.emissive.set("#dbe9e5");
      sky.material.emissiveIntensity = 0.4;
      for (const x of [-5.5, 5.5]) for (const z of [-3.5, 3.5]) {
        const light = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: "#fff2c7" }));
        light.rotation.x = Math.PI / 2;
        light.position.set(x, h - 0.01, z);
        hall.add(light);
      }
    } else {
      for (const [x, z] of [[-6.6, -5.6], [6.6, -5.6]] as const) {
        const vine = this.botany.pottedPlant(index + Math.round(x));
        vine.position.set(x, 0, z); vine.scale.setScalar(1.3); hall.add(vine);
      }
    }
    // A flush floor inlay keeps the house information below every painting sightline.
    const floorInfo = this.canvasTexture(1536, 1024, (ctx) => {
      ctx.fillStyle = "#eee7d5"; ctx.fillRect(0, 0, 1536, 1024);
      ctx.fillStyle = trim; ctx.fillRect(28, 28, 1480, 968);
      ctx.fillStyle = "#eee7d5"; ctx.fillRect(42, 42, 1452, 940);
      ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.strokeRect(60, 60, 1416, 904);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#635f4d"; ctx.font = '500 38px "DM Sans", sans-serif';
      ctx.fillText(translate(house.kind === "root" ? "ROOT FAMILY" : house.kind === "theme" ? "THEME HOUSE" : house.kind === "family" ? "WORD FAMILY HOUSE" : "LEVEL LANE", this.options.locale), 768, 120, 1300);
      ctx.fillStyle = "#354638";
      let fontSize = house.display.length > 12 ? 110 : 220;
      ctx.font = `italic 500 ${fontSize}px "Cormorant Garamond", serif`;
      while (ctx.measureText(root.display).width > 1300 && fontSize > 48) { fontSize -= 6; ctx.font = `italic 500 ${fontSize}px "Cormorant Garamond", serif`; }
      ctx.fillText(root.display, 768, 285, 1300);
      ctx.fillStyle = "#354638"; ctx.font = '500 64px "DM Sans", sans-serif';
      ctx.fillText(root.translations[this.options.locale] || room.root?.meaning || root.meaning, 768, 445, 1290);
      ctx.strokeStyle = trim; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(568, 515); ctx.lineTo(968, 515); ctx.stroke();
      // Origins and the family list wrap instead of squeezing six words onto a line.
      ctx.fillStyle = "#635f4d"; ctx.font = '38px "DM Sans", sans-serif';
      this.wrapText(ctx, house.kind === "root" ? room.root!.origin : root.meaning, 768, 590, 1270, 48);
      ctx.fillStyle = "#354638"; ctx.font = '500 46px "DM Sans", sans-serif';
      this.wrapText(ctx, root.words.join("  ·  "), 768, 760, 1240, 64);
    }, true);
    const floorPlaque = this.panel(floorInfo, 7.2, 4.8, 0, 0.035, 0, hall);
    floorPlaque.rotation.x = -Math.PI / 2;
    floorPlaque.userData.floorInfo = index;
    const sign = this.canvasTexture(1024, 200, (ctx) => {
      ctx.fillStyle = trim; ctx.fillRect(0, 0, 1024, 200);
      ctx.strokeStyle = "#e6dcbd"; ctx.lineWidth = 3; ctx.strokeRect(16, 16, 992, 168);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#faf5e7"; ctx.font = `italic 500 ${house.display.length > 12 ? 44 : 84}px "Cormorant Garamond", serif`;
      ctx.fillText(root.display, 300, 100, 440);
      ctx.fillStyle = "#f2e9cf"; ctx.textAlign = "left"; ctx.font = '500 34px "DM Sans", sans-serif';
      ctx.fillText(root.translations[this.options.locale] || root.meaning, 560, 72, 430);
      ctx.fillStyle = "#dfd6b4"; ctx.font = '24px "DM Sans", sans-serif';
      ctx.fillText(`${translate(house.kind === "root" ? "ROOT FAMILY" : "TOWNHOUSE", this.options.locale)} · ${root.words.length} ${translate("words", this.options.locale)}`, 560, 130, 430);
    }, true);
    this.panel(sign, 6.16, 1.2, 0, h - 1.02, d / 2 + .34, hall);
    zone.marks = this.houseMarks(hall, h, d);
    this.applyPlaceState(zone);
    for (const [exhibitIndex, exhibit] of this.options.exhibits.entries())
      for (const placement of exhibitPlacements(exhibit))
        if (placement.area === index) this.buildDisplay(exhibit, exhibitIndex, placement, zoneGroup);
    this.activeZone = null;
    this.displayFrames.push(...zone.frames);
    this.scene.add(zoneGroup);
    this.renderer.shadowMap.needsUpdate = true;
    this.needsRender = true;
  }

  // Two door lanterns on every house: dark until the house is explored, lit once every
  // painting has been opened, and joined by gold stars beside the sign once it is mastered.
  private houseMarks(hall: THREE.Group, h: number, d: number) {
    const glass: THREE.MeshStandardMaterial[] = [], stars: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      this.box(0.07, 0.07, 0.45, side * 4.9, 3.95, d / 2 + 0.42, "#4d4a3f", hall);
      const material = new THREE.MeshStandardMaterial({ color: "#6f6a5c", roughness: 0.4, emissive: "#ffcf73", emissiveIntensity: 0 });
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.4, 10), material);
      lamp.position.set(side * 4.9, 3.66, d / 2 + 0.62); hall.add(lamp); glass.push(material);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 10), this.material("#4d4a3f"));
      cap.position.set(side * 4.9, 3.95, d / 2 + 0.62); hall.add(cap);
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.14 : 0.34, a = Math.PI / 2 + (i * Math.PI) / 5;
        if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }),
        new THREE.MeshStandardMaterial({ color: "#e0b040", metalness: 0.6, roughness: 0.3, emissive: "#b8871f", emissiveIntensity: 0.35 }));
      star.position.set(side * 3.57, h - 1.02, d / 2 + .33); star.visible = false; hall.add(star); stars.push(star);
    }
    return { glass, stars };
  }

  private applyPlaceState(zone: Zone) {
    if (!zone.marks) return;
    const state = this.placeStates[zone.room] ?? "new";
    const lit = state === "explored" || state === "mastered";
    for (const glass of zone.marks.glass) {
      glass.color.set(lit ? (state === "mastered" ? "#ffd56b" : "#ffdf9a") : "#6f6a5c");
      glass.emissiveIntensity = lit ? (this.evening ? 2.4 : 1.2) : 0;
    }
    for (const star of zone.marks.stars) star.visible = state === "mastered";
  }

  /** After dusk, learned words hang in the sky as constellations; click one to review it. */
  setSkyWords(words: { id: string; word: string }[]) {
    if (this.skyWords) {
      this.skyWords.traverse((object) => {
        if (object instanceof THREE.Sprite || object instanceof THREE.LineSegments || object instanceof THREE.Points) {
          object.geometry.dispose(); const material = object.material as THREE.Material & { map?: THREE.Texture | null };
          material.map?.dispose(); material.dispose();
        }
      });
      this.skyWords.removeFromParent(); this.skyWords = null;
    }
    if (!words.length) { this.needsRender = true; return; }
    const group = new THREE.Group(); group.name = "sky-words";
    // The star dome is centred 80 m behind its origin; place constellations relative to the viewer.
    group.position.set(0, 0, -80);
    const starTexture = new THREE.CanvasTexture((() => {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d")!, g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, "rgba(255,252,235,1)"); g.addColorStop(0.3, "rgba(255,240,190,.8)"); g.addColorStop(1, "rgba(255,230,170,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32); return canvas;
    })());
    words.forEach((word, i) => {
      // Spread the constellations around the horizon, low enough to see without looking up.
      const azimuth = (i / words.length) * Math.PI * 2 + 0.4, elevation = 0.3 + (i % 2) * 0.12, r = 270;
      const centre = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation) * r, Math.sin(elevation) * r, Math.cos(azimuth) * Math.cos(elevation) * r);
      const across = new THREE.Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth)), up = new THREE.Vector3(0, 1, 0);
      let seed = [...word.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const points: THREE.Vector3[] = [];
      for (let k = 0, n = 5 + Math.floor(random() * 3); k < n; k++)
        points.push(centre.clone().addScaledVector(across, (k - n / 2) * 7 + (random() - 0.5) * 5).addScaledVector(up, (random() - 0.5) * 16));
      const segments: THREE.Vector3[] = [];
      for (let k = 1; k < points.length; k++) segments.push(points[k - 1], points[k]);
      const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segments),
        new THREE.LineBasicMaterial({ color: "#cfd8ff", transparent: true, opacity: 0.45, fog: false, depthWrite: false }));
      group.add(lines);
      for (const point of points) {
        const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
        star.position.copy(point); star.scale.setScalar(4.2); star.userData.skyWord = word.id; group.add(star);
      }
      const labelCanvas = document.createElement("canvas"); labelCanvas.width = 512; labelCanvas.height = 128;
      const ctx = labelCanvas.getContext("2d")!;
      ctx.fillStyle = "#fff6d6"; ctx.shadowColor = "rgba(255,230,160,.8)"; ctx.shadowBlur = 12; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = 'italic 500 70px "Cormorant Garamond", serif'; ctx.fillText(word.word, 256, 64, 490);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(labelCanvas), fog: false, depthWrite: false, transparent: true }));
      label.position.copy(centre).addScaledVector(up, -13); label.scale.set(48, 12, 1); label.userData.skyWord = word.id;
      group.add(label);
    });
    this.starDome.add(group); this.skyWords = group;
    this.needsRender = true;
  }

  /** Twinkles around today's golden painting (and a fast gold shimmer on its frame). */
  setGolden(id: string | null) {
    if (this.golden) {
      this.golden.stops.forEach((stop) => stop());
      this.golden.sprites.forEach((sprite) => { sprite.removeFromParent(); sprite.material.dispose(); });
      const previous = this.golden.id;
      this.golden = null;
      // Hand the frame back to the ordinary learned/unlearned look.
      for (const display of this.displayFrames) if (display.id === previous) display.material.emissive.set("#ffc43d");
      this.setChecked([...this.checked]);
    }
    if (!id) { this.needsRender = true; return; }
    const exhibit = this.options.exhibits.find((e) => e.id === id);
    if (!exhibit) return;
    const twinkle = this.canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
      g.addColorStop(0, "rgba(255,248,210,1)"); g.addColorStop(0.25, "rgba(255,214,110,.8)"); g.addColorStop(1, "rgba(255,200,80,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = "rgba(255,250,225,.95)"; ctx.fillRect(30, 4, 4, 56); ctx.fillRect(4, 30, 56, 4);
    });
    const golden = { id, sprites: [] as THREE.Sprite[], stops: [] as (() => void)[] };
    for (const placement of exhibitPlacements(exhibit)) {
      const scale = displayScale(placement.area);
      const normal = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y_AXIS, placement.yaw), across = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y_AXIS, placement.yaw);
      const sprites = Array.from({ length: 6 }, () => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: twinkle, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        this.scene.add(sprite); golden.sprites.push(sprite); return sprite;
      });
      golden.stops.push(this.life.add({ x: placement.x, z: placement.z, reach: 45, update: (t) => {
        sprites.forEach((sprite, i) => {
          const a = t * 0.7 + (i / sprites.length) * Math.PI * 2;
          const side = Math.cos(a) * 1.55 * scale, up = (3.15 + Math.sin(a) * 1.75) * scale;
          sprite.position.set(placement.x + across.x * side + normal.x * 0.35, up, placement.z + across.z * side + normal.z * 0.35);
          const twinkleSize = 0.25 + Math.max(0, Math.sin(t * 5 + i * 1.7)) * 0.35;
          sprite.scale.setScalar(twinkleSize * scale);
        });
      } }));
    }
    this.golden = golden;
    this.needsRender = true;
  }

  /** Friendship hearts on each resident's sign. */
  setFriendship(levels: Record<string, number>) {
    for (const [id, { redraw }] of this.residentBadges) if ((levels[id] ?? 0) !== (this.friendship[id] ?? 0)) { this.friendship[id] = levels[id] ?? 0; redraw(); }
    // A first finished favour leaves a gift beside the resident.
    for (const resident of RESIDENTS) {
      const group = this.residentGroups.get(resident.id);
      if (group && (levels[resident.id] ?? 0) > 0 && !group.getObjectByName(`gift:${resident.id}`)) { group.add(buildGift(resident.id, resident.color)); this.renderer.shadowMap.needsUpdate = true; }
    }
    this.needsRender = true;
  }
  /** Queue a little hop of joy for when the visitor next sees this resident. */
  cheerResident(id: string) { this.cheers.set(id, { pending: true, from: 0 }); }

  /** Gold stars bob above the paintings on today's walk until each one is found. */
  setWalkTargets(ids: string[]) {
    for (const marker of this.walkMarkers) { marker.stop(); this.scene.remove(marker.sprite); marker.sprite.material.dispose(); }
    this.walkMarkers = [];
    this.walkStar ??= this.canvasTexture(128, 128, (ctx) => {
      const glow = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
      glow.addColorStop(0, "rgba(255,226,140,.95)"); glow.addColorStop(1, "rgba(255,226,140,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 128, 128);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 17 : 40, a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fillStyle = "#e0a92c"; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#fff4d0"; ctx.stroke();
    });
    for (const id of ids) {
      const exhibit = this.options.exhibits.find((e) => e.id === id);
      if (!exhibit) continue;
      for (const placement of exhibitPlacements(exhibit)) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.walkStar, depthWrite: false }));
        // Beside the top left of the frame, level with the word banner (display-local units).
        const scale = displayScale(placement.area);
        const offset = new THREE.Vector3(-1.9 * scale, 0, 0.45 * scale).applyAxisAngle(Y_AXIS, placement.yaw);
        const base = 4.45 * scale;
        sprite.position.set(placement.x + offset.x, base, placement.z + offset.z);
        sprite.scale.setScalar(0.85);
        sprite.name = `walk:${id}`;
        this.scene.add(sprite);
        const phase = placement.x * 0.3;
        const stop = this.life.add({ x: placement.x, z: placement.z, reach: 30, update: (t) => {
          sprite.position.y = base + Math.sin(t * 2 + phase) * 0.12;
          sprite.material.rotation = Math.sin(t * 1.3 + phase) * 0.15;
        } });
        this.walkMarkers.push({ sprite, stop });
      }
    }
    this.needsRender = true;
  }

  /** Light the lanterns of explored houses and add stars to mastered ones. */
  setPlaceStates(states: PlaceState[]) {
    this.placeStates = states;
    for (const zone of this.zones) this.applyPlaceState(zone);
    this.needsRender = true;
  }

  private releaseZone(zone: Zone) {
    if (!zone.group) return;
    this.scene.remove(zone.group);
    zone.group.traverse((object) => {
      if (object instanceof THREE.Mesh && !object.userData.frameStyle) {
        object.geometry.dispose();
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of mats) if (!Array.from(this.materials.values()).includes(material)) material.dispose();
      }
    });
    zone.textures.forEach((texture) => texture.dispose());
    for (const image of zone.paintings) {
      const uses = (this.paintingUses.get(image) ?? 1) - 1;
      this.paintingUses.set(image, uses);
      if (uses <= 0) {
        this.paintingTextures.get(image)?.dispose();
        this.paintingTextures.delete(image);
        this.paintingUses.delete(image);
      }
    }
    const released = new Set(zone.frames);
    this.displayFrames = this.displayFrames.filter((frame) => !released.has(frame));
    zone.group = null;
    zone.textures = [];
    zone.localized = [];
    zone.frames = [];
    zone.paintings = [];
    zone.marks = undefined;
    this.needsRender = true;
  }

  private updateZones(force = false) {
    const now = performance.now();
    if (!force && now - this.lastZoneCheck < 300) return;
    this.lastZoneCheck = now;
    const { x, z } = this.camera.position;
    for (const zone of this.zones) {
      const distance = Math.max(Math.abs(zone.x - x), Math.abs(zone.z - z));
      if (!zone.group && distance < ZONE_BUILD_DISTANCE) this.buildZone(zone);
      else if (zone.group && distance > ZONE_RELEASE_DISTANCE) this.releaseZone(zone);
    }
  }

  private resize = () => {
    const width = this.host.clientWidth,
      height = this.host.clientHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.game?.mode === "step") this.setGame(this.game);
    this.needsRender = true;
  };

  private pointerDown = (event: PointerEvent) => {
    if (this.blocked || event.button !== 0) return;
    this.renderer.domElement.focus({ preventScroll: true });
    this.dragging = true;
    this.dragDistance = 0;
    this.transition = null;
    this.lastPointer = { x: event.clientX, y: event.clientY };
    this.renderer.domElement.setPointerCapture(event.pointerId);
  };
  private pointerMove = (event: PointerEvent) => {
    if (this.blocked) return;
    if (this.dragging) {
      const dx = event.clientX - this.lastPointer.x,
        dy = event.clientY - this.lastPointer.y;
      this.dragDistance += Math.abs(dx) + Math.abs(dy);
      this.needsRender = true;
      this.yaw -= dx * 0.0035;
      this.pitch = clamp(this.pitch - dy * 0.0035, -0.8, 0.8);
      this.lastPointer = { x: event.clientX, y: event.clientY };
    } else this.updateHover(event.clientX, event.clientY);
  };
  private pointerUp = (event: PointerEvent) => {
    if (!this.blocked && this.dragging && this.dragDistance < 7) {
      if (this.game) {
        this.answerGameAt(event.clientX, event.clientY);
        this.pointerCancel();
        return;
      }
      const object = this.pickObject(event.clientX, event.clientY);
      const skyWord: string | undefined = object?.userData.skyWord;
      if (skyWord) {
        const exhibit = this.options.exhibits.find((e) => e.id === skyWord);
        if (exhibit) { this.clearInput(); this.options.onSelect(exhibit, exhibit.room); }
        this.pointerCancel();
        return;
      }
      if (object?.userData.guide) {
        this.clearInput();
        this.options.onGuide?.();
        this.pointerCancel();
        return;
      }
      const challengeAnswer: string | undefined = object?.userData.challengeAnswer;
      if (challengeAnswer && this.challenge && !this.challenge.solved && !this.challenge.wrong.includes(challengeAnswer)) {
        this.clearInput();
        this.options.onChallenge?.(challengeAnswer);
        this.pointerCancel();
        return;
      }
      const resident = this.residentsEnabled && nearbyResident({ ...this.camera.position, room: areaAt(this.camera.position.x, this.camera.position.z) });
      if (resident && object?.userData.residentId === resident.id) {
        this.clearInput();
        this.options.onResident(resident);
        return;
      }
      const hit: ExhibitHit | null = object?.userData.target ?? null;
      if (hit?.action === "check") {
        const next = new Set(this.checked);
        if (next.has(hit.exhibit.id)) next.delete(hit.exhibit.id);
        else next.add(hit.exhibit.id);
        this.setChecked([...next]);
        this.options.onToggleChecked(hit.exhibit);
      } else if (hit?.action === "video") this.options.onVideo(hit.exhibit);
      else if (hit) this.options.onSelect(hit.exhibit, hit.area);
    }
    this.pointerCancel();
  };
  private pointerCancel = () => {
    this.dragging = false;
  };
  private preventContext = (event: Event) => event.preventDefault();
  private contextLost = (event: Event) => {
    event.preventDefault();
    this.options.onError(
      "The 3D view was interrupted. Your collection is safe. Reload the page to return to the city.",
    );
  };

  private pickObject(x: number, y: number): THREE.Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((x - rect.left) / rect.width) * 2 - 1,
      -((y - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // Check the architecture too, so paintings cannot be selected through walls.
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    const first = hits.find(
      (hit) =>
        hit.object.userData.gameAnswer ||
        (hit.object.userData.residentId && hit.object.visible) ||
        hit.object.userData.challengeAnswer ||
        hit.object.userData.skyWord ||
        hit.object.userData.guide ||
        !(hit.object as THREE.Mesh).material ||
        !((hit.object as THREE.Mesh).material as THREE.Material).transparent ||
        hit.object.userData.target,
    );
    return first?.object ?? null;
  }
  private updateHover(x: number, y: number) {
    if (this.game) {
      const object = this.pickObject(x, y);
      this.renderer.domElement.style.cursor = object?.userData.gameAnswer || object?.userData.target ? "pointer" : "grab";
      return;
    }
    const object = this.pickObject(x, y);
    const hit: ExhibitHit | null = object?.userData.target ?? null;
    const hoverId = hit ? `${hit.exhibit.id}:${hit.action}` : null;
    if (hoverId !== this.hoverId) {
      this.hoverId = hoverId;
      this.options.onHover(hit?.exhibit ?? null, hit?.action);
    }
    const resident = this.residentsEnabled && nearbyResident({ ...this.camera.position, room: areaAt(this.camera.position.x, this.camera.position.z) });
    this.renderer.domElement.style.cursor = hit || object?.userData.guide || (resident && object?.userData.residentId === resident.id) ? "pointer" : "grab";
  }
  private keyDown = (event: KeyboardEvent) => {
    if (
      this.blocked ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      (event.target instanceof HTMLElement &&
        event.target.matches(
          "input, textarea, select, [contenteditable='true']",
        ))
    )
      return;
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "KeyQ",
        "KeyE",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "ShiftLeft",
        "ShiftRight",
      ].includes(event.code)
    ) {
      event.preventDefault();
      this.keys.add(event.code);
      this.transition = null;
    }
  };
  private keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
    if (!this.keys.has("KeyW") && !this.keys.has("ArrowUp")) this.forwardSeconds = 0;
  };
  private clearInput = () => {
    this.keys.clear();
    this.forwardSeconds = 0;
    this.dragging = false;
  };

  setBlocked(blocked: boolean, stopTravel = false) {
    this.blocked = blocked;
    this.clearInput();
    if (blocked) {
      if (stopTravel) this.transition = null;
      this.hoverId = null;
      this.options.onHover(null);
    }
  }
  setResidentsEnabled(enabled: boolean) {
    this.residentsEnabled = enabled;
    for (const { sign } of this.residentBadges.values()) sign.visible = enabled;
    this.needsRender = true;
  }

  // Sample the live camera and the walkers, even when the visitor stands still.
  // Keep a wider radius for leaving an encounter than for starting one.
  nearbySpeakers(): Neighbour[] {
    if (this.transition || this.blocked || !this.residentsEnabled) return [];
    const { x, z } = this.camera.position, room = areaAt(x, z);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const people: Neighbour[] = [];
    const add = (id: Speaker, party: string | number, dx: number, dz: number, facing: boolean, name?: string) => {
      const distance = Math.hypot(dx, dz);
      if (distance > 7 || distance === 0) return;
      const front = (-dx * sin - dz * cos) / distance;
      const pan = (dx * cos - dz * sin) / distance;
      const close = id === "mascot"
        ? distance <= 5.5 && front > .54
        : distance <= (name ? ENCOUNTER_DISTANCE : 4.2) && facing && front > .38;
      people.push({ id, party, name, distance, pan, close });
    };
    const mascot = this.mascot.position;
    add("mascot", "mascot", mascot.x - x, mascot.z - z, true, "Happysaur");
    for (const npc of RESIDENTS) {
      if (npc.area === room) add(npc.id, npc.id, npc.x - x, npc.z - z, true, npc.name);
    }
    for (const p of this.passers) {
      if (areaAt(p.x, p.z) === room) add(p.id, p.party, p.x - x, p.z - z, p.facing);
    }
    return people;
  }

  visitResident(id: string) {
    const resident = RESIDENTS.find(npc => npc.id === id);
    if (!resident) return;
    this.clearInput(); this.transition = null;
    this.camera.position.set(resident.x + Math.sin(resident.yaw) * 3.5, EYE_HEIGHT, resident.z + Math.cos(resident.yaw) * 3.5);
    this.yaw = resident.yaw; this.pitch = 0;
    this.updateZones(true); this.needsRender = true;
  }

  private buildResidents() {
    for (const resident of RESIDENTS) {
      const group = new THREE.Group();
      group.name = `resident:${resident.id}`;
      this.residentGroups.set(resident.id, group);
      group.position.set(resident.x, 0, resident.z); group.rotation.y = resident.yaw;
      this.scene.add(group);
      const person = buildPerson(group, resident.id, resident.color);
      this.shadow(resident.x, resident.z, 1.54, 1.1);
      const badge = this.canvasTexture(512, 256, ctx => {
        ctx.fillStyle = "#fcf5df"; ctx.beginPath(); ctx.roundRect(4, 4, 504, 226, 30); ctx.fill();
        ctx.fillStyle = resident.color; ctx.textAlign = "center";
        ctx.font = '600 62px "DM Sans", sans-serif'; ctx.fillText(`?  ${resident.name}`, 256, 94);
        const level = this.friendship[resident.id] ?? 0;
        ctx.font = '400 34px "DM Sans", sans-serif';
        ctx.fillText(`${level ? `${"♥".repeat(Math.min(level, 5))}  ` : ""}${translate("Vocab chat", this.options.locale)}`, 256, 165);
      }, true);
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge, depthTest: true }));
      sign.visible = this.residentsEnabled;
      this.residentBadges.set(resident.id, { sign, redraw: this.localizedTextures[this.localizedTextures.length - 1] });
      sign.position.set(0, 2.92, 0); sign.scale.set(1.8, .9, 1); group.add(sign);
      group.traverse(object => { object.userData.residentId = resident.id; });
      // Residents breathe, turn to greet a visitor who comes close, and wave within chatting distance.
      let facing = resident.yaw;
      const phase = resident.x * .37;
      this.life.add({ x: resident.x, z: resident.z, reach: 45, update: (t, dt, viewer) => {
        const distance = Math.hypot(viewer.x - resident.x, viewer.z - resident.z);
        const goal = distance < 11 ? Math.atan2(viewer.x - resident.x, viewer.z - resident.z) : resident.yaw;
        const turn = Math.atan2(Math.sin(goal - facing), Math.cos(goal - facing));
        facing += turn * Math.min(1, dt * 3);
        group.rotation.y = facing;
        // A resident who just received a favour hops for joy once the visitor is back in the city.
        const cheer = this.cheers.get(resident.id);
        if (cheer?.pending) { cheer.pending = false; cheer.from = t; }
        const hop = cheer && t - cheer.from < 2.6 ? Math.abs(Math.sin((t - cheer.from) * 7)) * .32 : 0;
        if (cheer && !hop && t - cheer.from >= 2.6) this.cheers.delete(resident.id);
        group.position.y = hop;
        const waving = (distance < 5.5 && this.residentsEnabled) || hop > 0;
        person.update(t, dt, waving, this.speech?.id === resident.id ? this.speech.level() : 0);
        sign.position.y = 2.92 + Math.sin(t * 1.3 + phase) * .05;
        const pennant = group.getObjectByName("pennant");
        if (pennant) pennant.rotation.y = Math.sin(t * 3.1 + phase) * .35;
      } });
    }
  }

  setChecked(ids: string[]) {
    this.checked = new Set(ids);
    for (const display of this.displayFrames) {
      const checked = this.checked.has(display.id);
      display.checkbox.material.map = this.checkTextures[Number(checked)];
      display.material.color.set(checked ? display.checkedColor : "#daa32e");
      display.material.emissiveIntensity = checked ? (this.evening ? LEARNED_GLOW : 0) : 0.32;
      if (display.halo) display.material.opacity = checked ? 0 : 0.35;
    }
    this.needsRender = true;
  }
  private updateCanvasLabel() {
    this.renderer.domElement.setAttribute(
      "aria-label",
      translate("Vocab City in 3D. Drag to look, use W A S D or arrow keys to walk, and click a painting to study it.", this.options.locale),
    );
  }
  setLocale(locale: string) {
    this.options.locale = locale;
    this.updateCanvasLabel();
    this.localizedTextures.forEach((redraw) => redraw());
    for (const zone of this.zones) zone.localized.forEach((redraw) => redraw());
    this.needsRender = true;
  }
  setMovement(
    direction: "forward" | "back" | "left" | "right",
    active: boolean,
  ) {
    const key = { forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD" }[
      direction
    ];
    if (active) {
      this.keys.add(key);
      this.transition = null;
    } else {
      this.keys.delete(key);
      if (direction === "forward") this.forwardSeconds = 0;
    }
  }
  setEvening(evening: boolean) {
    this.needsRender = true;
    this.evening = evening;
    this.festiveGlow.visible = evening;
    for (const zone of this.zones) this.applyPlaceState(zone);
    for (const bulb of this.lampBulbs) bulb.emissiveIntensity = evening ? 3.2 : 1;
    for (const object of this.eveningOnly) object.visible = evening;
    (this.scene.background as THREE.Color).set(evening ? "#56648a" : "#cfe0e6");
    (this.scene.fog as THREE.Fog).color.set(evening ? "#6f7390" : "#d9e4de");
    this.setChecked([...this.checked]);
    this.renderer.toneMappingExposure = evening ? 0.78 : 1.22;
    this.hemisphere.color.set(evening ? "#e5d7c5" : "#fcf4e5");
    this.hemisphere.intensity = evening ? 1.7 : 2.3;
    this.sun.color.set(evening ? "#ffd19d" : "#fff4db");
    this.sun.intensity = evening ? 1.5 : 3.5;
  }

  goToRoom(room: number) {
    const pose = roomPose(room);
    this.moveCamera(new THREE.Vector3(pose.x, EYE_HEIGHT, pose.z), pose.yaw, isRootRoom(room) ? 0.04 : 0.05);
  }
  goToGate() {
    this.moveCamera(new THREE.Vector3(ENTRY.x, EYE_HEIGHT, ENTRY.z), ENTRY.yaw, 0.055);
  }

  goToExhibit(exhibit: Exhibit, preferredArea?: number) {
    const placements = exhibitPlacements(exhibit);
    const area = areaAt(this.camera.position.x, this.camera.position.z);
    // A room chosen in the collection wins; otherwise visitors already in the Old Town
    // stay there for a shared word.
    const placement =
      (preferredArea !== undefined ? placements.find((p) => p.area === preferredArea) : undefined) ||
      placements.find((p) => p.area === area) ||
      (isRootRoom(area) || area === STREETS_INDEX ? placements.find((p) => isRootRoom(p.area)) : null) ||
      placements[0];
    const normal = new THREE.Vector3(0, 0, 1).applyAxisAngle(
      Y_AXIS,
      placement.yaw,
    );
    const position = new THREE.Vector3(
      placement.x,
      EYE_HEIGHT,
      placement.z,
    ).addScaledVector(normal, freestanding(placement.area) ? 4.3 : 4.9);
    this.moveCamera(position, placement.yaw, freestanding(placement.area) ? 0.2 : 0.29);
    return placement.area;
  }
  private moveCamera(to: THREE.Vector3, yaw: number, pitch = 0.08) {
    this.needsRender = true;
    this.clearInput();
    const delta = Math.atan2(
      Math.sin(yaw - this.yaw),
      Math.cos(yaw - this.yaw),
    );
    // Fade for room changes avoids passing through walls or furniture.
    const far = this.camera.position.distanceTo(to) > 8;
    const crossesObstacle = Array.from({ length: 20 }, (_, i) => {
      const point = new THREE.Vector3().lerpVectors(
        this.camera.position,
        to,
        (i + 1) / 20,
      );
      return !this.canMove(point.x, point.z);
    }).some(Boolean);
    if (far || crossesObstacle || this.reducedMotion) {
      this.camera.position.copy(to);
      this.yaw += delta;
      this.pitch = pitch;
      this.transition = null;
      this.updateZones(true);
    } else
      this.transition = {
        from: this.camera.position.clone(),
        to,
        fromYaw: this.yaw,
        toYaw: this.yaw + delta,
        fromPitch: this.pitch,
        toPitch: pitch,
        start: performance.now(),
        duration: 900,
      };
  }

  private gameTexture(draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 512;
    draw(canvas.getContext("2d")!);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.gameTextures.push(texture);
    return texture;
  }

  setGame(game: SceneGame | null) {
    for (const mask of this.gameMasks) mask.mesh.material.map = mask.map;
    this.gameMasks = [];
    for (const floor of this.hiddenFloor) floor.visible = true;
    this.hiddenFloor = [];
    for (const stop of this.neighbourStops) stop();
    this.neighbourStops = [];
    this.gameGroup?.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
      }
    });
    this.gameGroup?.removeFromParent();
    this.gameGroup = null;
    this.gameTextures.forEach(texture => texture.dispose());
    this.gameTextures = [];
    this.game = game;
    this.needsRender = true;
    this.hoverId = null;
    this.options.onHover(null);
    if (!game) { this.standingTile = null; return; }
    this.updateZones(true);
    if (!game.enabled) this.clearInput();
    if (game.mode === "restore" || game.conceal) {
      this.scene.traverse(object => {
        if (!(object instanceof THREE.Mesh) || !object.userData.wordBanner) return;
        const target: ExhibitHit = object.userData.target;
        const number = game.exhibits.findIndex(e => e.id === target.exhibit.id);
        if (target.area !== game.room || number < 0 || (!game.conceal && game.restored.includes(target.exhibit.id))) return;
        this.gameMasks.push({ mesh: object, map: object.material.map });
        object.material.map = this.gameTexture(ctx => {
          ctx.fillStyle = "#ebe1c7"; ctx.fillRect(0, 0, 1024, 512);
          ctx.strokeStyle = "#8c7351"; ctx.lineWidth = 7; ctx.setLineDash([22, 14]); ctx.strokeRect(24, 24, 976, 464);
          ctx.fillStyle = "#695839"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.font = '500 250px "Cormorant Garamond", serif'; ctx.fillText(String(number + 1).padStart(2, "0"), 512, 268);
        });
      });
    }
    if (game.mode === "market") { this.buildGameNeighbours(game); return; }
    this.scene.traverse(object => {
      if (((game.mode === "step" || game.conceal) && object.userData.floorInfo === game.room) ||
          (game.conceal && object.userData.gameCaption === game.room)) {
        // Leave meshes that are already hidden (a lost label's note) out, so ending the game does not reveal them.
        if (object.visible) { object.visible = false; this.hiddenFloor.push(object); }
      }
    });
    if (game.mode !== "step") return;
    const origin = rootRoomTransform(game.room);
    const group = new THREE.Group();
    group.position.set(origin.x, 0, origin.z); group.rotation.y = origin.yaw;
    this.gameGroup = group; this.scene.add(group);
    const portrait = this.camera.aspect < 0.85;
    game.exhibits.forEach((exhibit, i) => {
      const correct = game.restored.includes(exhibit.id);
      const texture = this.gameTexture(ctx => {
        ctx.fillStyle = correct ? "#466c54" : "#eee3c8"; ctx.fillRect(0, 0, 1024, 512);
        ctx.strokeStyle = correct ? "#b9d3ac" : "#92794f"; ctx.lineWidth = 7; ctx.strokeRect(22, 22, 980, 468);
        ctx.fillStyle = correct ? "#f7f1df" : "#435842"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = '500 58px "DM Sans", sans-serif'; ctx.fillText(correct ? "✓" : String(i + 1).padStart(2, "0"), 512, 115);
        ctx.font = '500 104px "Cormorant Garamond", serif'; ctx.fillText(exhibit.word, 512, 284, 890);
      });
      const width = portrait ? 2.6 : 2.85, depth = portrait ? 1.2 : 2;
      const tile = this.panel(texture, width, depth, portrait ? 0 : i % 2 ? 1.65 : -1.65, 0.045, portrait ? 1.4 - i * 1.6 : i < 2 ? 1.35 : -1.15, group);
      tile.userData.halfWidth = width / 2;
      tile.userData.halfDepth = depth / 2;
      tile.rotation.x = -Math.PI / 2;
      tile.userData.gameAnswer = exhibit.id;
    });
  }

  private buildGameNeighbours(game: SceneGame) {
    const group = new THREE.Group(); this.gameGroup = group; this.scene.add(group);
    (game.actors ?? []).forEach((actor, i) => {
      const neighbour = new THREE.Group(); neighbour.position.set(MARKET_CENTER.x - 1, 0, MARKET_CENTER.z - 6 + i * 6);
      neighbour.rotation.y = -Math.PI / 2; neighbour.userData.actorId = actor.id; group.add(neighbour);
      const person = buildPerson(neighbour, actor.id, actor.color);
      const { x, z } = neighbour.position;
      this.neighbourStops.push(this.life.add({ x, z, reach: 35, update: (t, dt, viewer) => {
        const near = Math.hypot(viewer.x - x, viewer.z - z) < 6;
        person.update(t, dt, actor.active && near);
      } }));
      const badge = this.gameTexture(ctx => {
        ctx.fillStyle = actor.complete ? "#42694e" : actor.active ? "#c59b4d" : "#e5dac1"; ctx.fillRect(0, 0, 1024, 512);
        ctx.strokeStyle = "#f8efda"; ctx.lineWidth = 7; ctx.strokeRect(22, 22, 980, 468);
        ctx.fillStyle = actor.complete ? "#fff7e5" : "#374c3b"; ctx.textAlign = "center";
        ctx.font = '500 90px "DM Sans", sans-serif'; ctx.fillText(actor.complete ? "✓" : String(i + 1).padStart(2, "0"), 512, 170);
        ctx.font = '500 130px "Cormorant Garamond", serif'; ctx.fillText(actor.name, 512, 340);
      });
      const tile = this.panel(badge, 1.85, 1, 0, .04, 1.2, neighbour); tile.rotation.x = -Math.PI / 2;
      neighbour.traverse(object => { object.userData.gameAnswer = `npc:${actor.id}`; });
    });
  }

  visitGameNeighbour(id: string) {
    const actor = this.gameGroup?.children.find(child => child.userData.actorId === id);
    if (!actor || this.game?.mode !== "market") return;
    this.clearInput(); this.transition = null;
    this.camera.position.set(actor.position.x - 4, EYE_HEIGHT, actor.position.z);
    this.yaw = -Math.PI / 2; this.pitch = this.camera.aspect < .85 ? -.34 : -.05;
    this.updateZones(true); this.needsRender = true;
  }

  resetGamePosition(room: number, floor = false) {
    // A level starting line lets visitors see all tiles; no answer is under their feet.
    const pose = roomPose(room);
    this.clearInput(); this.transition = null; this.standingTile = null;
    this.camera.position.set(pose.x, EYE_HEIGHT, pose.z);
    this.yaw = pose.yaw; this.pitch = floor ? -0.48 : room === 12 && this.camera.aspect < .85 ? -.27 : 0.04;
    this.updateZones(true); this.needsRender = true;
  }

  private answerGameAt(x: number, y: number) {
    if (!this.game?.enabled || this.blocked) return;
    const object = this.pickObject(x, y);
    if (this.game.mode === "step" || this.game.mode === "market") {
      if (object?.userData.gameAnswer) this.game.onAnswer(object.userData.gameAnswer);
    } else {
      const target: ExhibitHit | undefined = object?.userData.target;
      if (target?.area === this.game.room) this.game.onAnswer(target.exhibit.id);
    }
  }
  private gameDragOver = (event: DragEvent) => {
    if (this.game?.mode === "restore" && !this.blocked) event.preventDefault();
  };
  private gameDrop = (event: DragEvent) => {
    if (this.game?.mode !== "restore") return;
    event.preventDefault(); this.answerGameAt(event.clientX, event.clientY);
  };
  private checkGameStep(time: number) {
    if (this.blocked || !this.game?.enabled || this.game.mode !== "step" || !this.gameGroup || this.transition) return;
    const local = this.gameGroup.worldToLocal(this.camera.position.clone());
    const tile = this.gameGroup.children.find(child => Math.abs(local.x - child.position.x) < child.userData.halfWidth && Math.abs(local.z - child.position.z) < child.userData.halfDepth);
    const id: string | undefined = tile?.userData.gameAnswer;
    if (!id) { this.standingTile = null; return; }
    if (this.standingTile?.id !== id) this.standingTile = { id, since: time, answered: false };
    if (!this.standingTile.answered && time - this.standingTile.since > 600) {
      this.standingTile.answered = true;
      this.game.onAnswer(id);
    }
  }

  // Street challenges: three word tiles on the ground ahead of the visitor.
  private challengeTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const redraw = () => { const ctx = canvas.getContext("2d")!; ctx.clearRect(0, 0, width, height); draw(ctx); texture.needsUpdate = true; };
    redraw();
    return { texture, redraw };
  }
  /** Lay out a challenge ahead of the visitor on open, walkable ground; false when there is no room. */
  showChallenge(options: { id: string; word: string }[]) {
    this.clearChallenge();
    const { x, z } = this.camera.position;
    for (const turn of [0, -0.35, 0.35, -0.7, 0.7]) for (const distance of [5, 6.5, 4]) {
      const yaw = this.yaw + turn;
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const fits = [-2.6, 0, 2.6].every((offset) => [-1.2, 0, 1.2].every((dx) => [-0.8, 0.8].every((dz) => {
        const px = x + forward.x * (distance + dz) + right.x * (offset + dx), pz = z + forward.z * (distance + dz) + right.z * (offset + dx);
        return this.canMove(px, pz) && areaAt(px, pz) === areaAt(x, z) && RESIDENTS.every((npc) => Math.hypot(px - npc.x, pz - npc.z) > 2);
      })));
      if (!fits) continue;
      const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = yaw;
      const textures: THREE.Texture[] = [], redraw: (() => void)[] = [];
      options.forEach((option, i) => {
        const { texture, redraw: again } = this.challengeTexture(1024, 640, (ctx) => {
          const wrong = this.challenge?.wrong.includes(option.id), solved = this.challenge?.solved && this.challenge.standing?.id === option.id;
          ctx.fillStyle = solved ? "#466c54" : wrong ? "#d8d2c2" : "#f4ead0"; ctx.fillRect(0, 0, 1024, 640);
          ctx.strokeStyle = solved ? "#b9d3ac" : "#b8871f"; ctx.lineWidth = 12; ctx.setLineDash(wrong ? [30, 20] : []); ctx.strokeRect(20, 20, 984, 600);
          ctx.fillStyle = solved ? "#f7f1df" : wrong ? "#9a9480" : "#35503b"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          let size = 150; ctx.font = `500 ${size}px "Cormorant Garamond", serif`;
          while (ctx.measureText(option.word).width > 900 && size > 60) { size -= 8; ctx.font = `500 ${size}px "Cormorant Garamond", serif`; }
          ctx.fillText(solved ? `✓ ${option.word}` : option.word, 512, 330);
        });
        textures.push(texture); redraw.push(again);
        const tile = this.panel(texture, 2.3, 1.44, (i - 1) * 2.6, 0.05, -distance, group);
        // Lie flat, reading the right way up for someone walking towards the tiles.
        tile.rotation.x = -Math.PI / 2;
        tile.userData.challengeAnswer = option.id; tile.userData.halfWidth = 1.15; tile.userData.halfDepth = 0.72;
      });
      this.scene.add(group);
      // A soft golden pulse on the tiles draws the eye; the clue itself is in the page's challenge card.
      const tiles = group.children as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
      const stop = this.life.add({ x: group.position.x, z: group.position.z, reach: 40, update: (t) => {
        for (const tile of tiles) tile.material.color.setScalar(0.9 + Math.sin(t * 3) * 0.1);
      } });
      this.challenge = { group, textures, redraw, wrong: [], solved: false, standing: null, stop };
      this.needsRender = true;
      return true;
    }
    return false;
  }
  /** Mark a wrong tile, or the solved one. */
  markChallenge(wrong: string[], solved: string | null) {
    if (!this.challenge) return;
    this.challenge.wrong = wrong; this.challenge.solved = !!solved;
    if (solved) this.challenge.standing = { id: solved, since: 0, answered: true };
    this.challenge.redraw.forEach((redraw) => redraw());
    this.needsRender = true;
  }
  clearChallenge() {
    const current = this.challenge;
    if (!current) return;
    this.challenge = null;
    current.stop();
    current.group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); }
    });
    current.group.removeFromParent();
    current.textures.forEach((texture) => texture.dispose());
    this.needsRender = true;
  }
  get challengeActive() { return !!this.challenge; }
  private checkChallenge(time: number) {
    const current = this.challenge;
    if (!current || this.blocked || this.transition) return;
    const local = current.group.worldToLocal(this.camera.position.clone());
    if (Math.hypot(local.x, local.z) > 18) { this.options.onChallenge?.("gone"); return; }
    if (current.solved) return;
    const tile = current.group.children.find((child) => child.userData.challengeAnswer &&
      Math.abs(local.x - child.position.x) < child.userData.halfWidth && Math.abs(local.z - child.position.z) < child.userData.halfDepth);
    const id: string | undefined = tile?.userData.challengeAnswer;
    if (!id || current.wrong.includes(id)) { current.standing = null; return; }
    if (current.standing?.id !== id) current.standing = { id, since: time, answered: false };
    if (!current.standing.answered && time - current.standing.since > 500) {
      current.standing.answered = true;
      this.options.onChallenge?.(id);
    }
  }

  private canMove(x: number, z: number) {
    if (RESIDENTS.some(npc => Math.hypot(x - npc.x, z - npc.z) < .65)) return false;
    if (this.game?.mode === "market") {
      const b = CITY.market;
      if (x < b.x0 + .7 || x > b.x1 - .7 || z < b.z0 + .7 || z > b.z1 - .7) return false;
      if (this.gameGroup?.children.some(actor => Math.hypot(x - actor.position.x, z - actor.position.z) < .7)) return false;
    } else if (this.game) {
      const local = houseLocal(this.game.room, x, z);
      if (Math.abs(local.x) > ROOT_ROOM.width / 2 - .65 || Math.abs(local.z) > ROOT_ROOM.depth / 2 - .65) return false;
    }
    if (!withinGrounds(x, z)) return false;
    for (const obstacle of this.obstacles) {
      const dx = (x - obstacle.x) / obstacle.rx, dz = (z - obstacle.z) / obstacle.rz;
      if (obstacle.round ? dx * dx + dz * dz < 1 : Math.abs(dx) < 1 && Math.abs(dz) < 1) return false;
    }
    return true;
  }

  private animate = (time: number) => {
    if (this.disposed) return;
    const dt = Math.min((time - this.lastTime) / 1000, 0.05);
    this.lastTime = time;
    if (this.transition || (!this.blocked && this.keys.size))
      this.needsRender = true;
    if (this.transition) {
      const t = clamp(
        (performance.now() - this.transition.start) / this.transition.duration,
        0,
        1,
      );
      const ease = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(
        this.transition.from,
        this.transition.to,
        ease,
      );
      this.yaw = THREE.MathUtils.lerp(
        this.transition.fromYaw,
        this.transition.toYaw,
        ease,
      );
      this.pitch = THREE.MathUtils.lerp(
        this.transition.fromPitch,
        this.transition.toPitch,
        ease,
      );
      if (t === 1) this.transition = null;
    } else if (!this.blocked) {
      const forward =
        Number(this.keys.has("KeyW") || this.keys.has("ArrowUp")) -
        Number(this.keys.has("KeyS") || this.keys.has("ArrowDown"));
      const strafe =
        Number(this.keys.has("KeyD")) - Number(this.keys.has("KeyA"));
      const turn =
        Number(this.keys.has("ArrowLeft") || this.keys.has("KeyQ")) -
        Number(this.keys.has("ArrowRight") || this.keys.has("KeyE"));
      this.yaw += turn * dt * 1.2;
      const direction = new THREE.Vector3(strafe, 0, -forward)
        .normalize()
        .applyAxisAngle(Y_AXIS, this.yaw);
      this.forwardSeconds = forward > 0 ? this.forwardSeconds + dt : 0;
      const speed = walkingSpeed(this.forwardSeconds, this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"), !!this.game) * dt;
      // Test short steps so running cannot skip a thin wall or a canal edge.
      const steps = Math.max(1, Math.ceil(speed / .18));
      const oldX = this.camera.position.x, oldZ = this.camera.position.z;
      for (let step = 0; step < steps; step++) {
        const nextX = this.camera.position.x + direction.x * speed / steps;
        const nextZ = this.camera.position.z + direction.z * speed / steps;
        if (this.canMove(nextX, this.camera.position.z)) this.camera.position.x = nextX;
        if (this.canMove(this.camera.position.x, nextZ)) this.camera.position.z = nextZ;
      }
      if (Math.hypot(this.camera.position.x - oldX, this.camera.position.z - oldZ) < .001) this.forwardSeconds = 0;
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.checkGameStep(time);
    this.checkChallenge(time);
    if (!this.blocked) this.updateZones();
    if (time - this.lastReport > 150) {
      const { x, z } = this.camera.position;
      const pose = { x, z, yaw: this.yaw, room: areaAt(x, z) };
      if (
        !this.reportedPose ||
        pose.x !== this.reportedPose.x ||
        pose.z !== this.reportedPose.z ||
        pose.yaw !== this.reportedPose.yaw
      ) {
        this.options.onMove(pose);
        this.reportedPose = pose;
      }
      this.lastReport = time;
    }
    // A slow, restrained glow draws attention to unchecked frames only.
    if (
      !this.blocked &&
      !this.reducedMotion &&
      !document.hidden &&
      time - this.lastPulse > 80
    ) {
      for (const display of this.displayFrames) {
        // Today's golden painting shimmers quickly and brightly, checked or not.
        if (display.id === this.golden?.id && display.position.distanceTo(this.camera.position) < 60) {
          display.material.color.set("#f0c043");
          display.material.emissive.set("#ffcf4a");
          display.material.emissiveIntensity = 0.55 + Math.sin(time / 260 + display.phase) * 0.35;
          this.needsRender = true;
          continue;
        }
        if (
          !this.checked.has(display.id) &&
          display.position.distanceTo(this.camera.position) < 38
        ) {
          display.material.emissiveIntensity =
            0.22 +
            (1 - Math.cos((time / 6800) * Math.PI * 2 + display.phase)) * 0.26;
          this.needsRender = true;
        }
      }
      this.lastPulse = time;
    }
    // Boats, gulls, pigeons and residents move while the visitor is nearby.
    // About 30 fps while walking, 20 fps while standing and watching (and always on phones and tablets).
    if (!this.blocked && !this.reducedMotion && !document.hidden && time - this.lastLife > ((this.keys.size || this.dragging) && !this.touchDevice ? 33 : 50)) {
      const lifeDt = Math.min((time - this.lastLife) / 1000, 0.1);
      if (this.life.step(time / 1000, lifeDt, this.camera.position)) this.needsRender = true;
      this.lastLife = time;
    }
    else if (this.reducedMotion && !this.blocked && time - this.lastLife > 200) {
      if (this.life.follow(this.camera.position)) this.needsRender = true;
      this.lastLife = time;
    }
    // Leave the static scene alone while reading a flashcard or standing still.
    // This also gives slower devices time for interface and audio interactions.
    if (this.needsRender) {
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }
  };

  dispose() {
    this.disposed = true;
    this.clearChallenge();
    this.setGame(null);
    this.life.dispose();
    this.frameMounts.dispose();
    this.festiveGlow.dispose();
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.pointerDown);
    canvas.removeEventListener("pointermove", this.pointerMove);
    canvas.removeEventListener("pointerup", this.pointerUp);
    canvas.removeEventListener("pointercancel", this.pointerCancel);
    canvas.removeEventListener("dragover", this.gameDragOver);
    canvas.removeEventListener("drop", this.gameDrop);
    canvas.removeEventListener("contextmenu", this.preventContext);
    canvas.removeEventListener("webglcontextlost", this.contextLost);
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("blur", this.clearInput);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Sprite) object.material.dispose();
      if (object instanceof THREE.Points && object.material === this.festiveGlow) object.geometry.dispose();
      if (object instanceof THREE.Mesh && !object.userData.frameStyle) {
        object.geometry.dispose();
        const mats = Array.isArray(object.material)
          ? object.material
          : [object.material];
        mats.forEach((m) => m.dispose());
      }
    });
    this.textures.forEach((texture) => texture.dispose());
    for (const zone of this.zones) zone.textures.forEach((texture) => texture.dispose());
    this.paintingTextures.forEach((texture) => texture.dispose());
    this.renderer.dispose();
    canvas.remove();
  }
}
