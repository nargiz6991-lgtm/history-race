/**
 * Realistic night-race 3D circuit: asphalt with lane markings, kerbs, neon barriers,
 * grandstands with crowd, light towers, start/finish gantry with start lights,
 * cars that move by race progress and overtake by changing lanes.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar, spinWheels, CARS } from './cars.js';

const TRACK_W = 20;          // asphalt width (m)
const START_OFFSET = 0;      // start line at u = 0

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

function makeCurve() {
  // grand-prix style loop, counter-clockwise, start/finish in the middle of the main straight (z = +90)
  const pts = [
    [0, 90], [70, 90], [140, 88], [185, 70], [205, 30], [200, -15], [175, -45], [130, -55], [90, -40],
    [50, -50], [10, -85], [-40, -100], [-110, -95], [-170, -70], [-205, -25], [-200, 30], [-175, 70], [-130, 89], [-70, 90],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z));
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
}

/** Strip geometry along the curve between lateral offsets a..b (metres, + = right side). */
function stripGeometry(curve, a, b, segs, y = 0, vScale = 10) {
  const pos = [], uv = [], idx = [];
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, p = curve.getPointAt(u % 1), t = curve.getTangentAt(u % 1);
    const n = new THREE.Vector3(-t.z, 0, t.x).normalize(); // right-hand normal
    pos.push(p.x + n.x * a, y, p.z + n.z * a, p.x + n.x * b, y, p.z + n.z * b);
    const v = (u * len) / vScale; uv.push(0, v, 1, v);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Vertical wall along the curve at lateral offset `off`. */
function wallGeometry(curve, off, h0, h1, segs, vScale) {
  const pos = [], uv = [], idx = [];
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, p = curve.getPointAt(u % 1), t = curve.getTangentAt(u % 1);
    const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
    pos.push(p.x + n.x * off, h0, p.z + n.z * off, p.x + n.x * off, h1, p.z + n.z * off);
    const v = (u * len) / vScale; uv.push(v, 0, v, 1);
    if (i < segs) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class RaceScene {
  /**
   * @param {HTMLElement} container
   * @param {{quality?: 'high'|'low', demo?: boolean, labels?: boolean}} opts
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.quality = opts.quality || 'high';
    this.demo = !!opts.demo;
    this.showLabels = opts.labels !== false;
    this.laps = 3;
    this.speedMul = 1;
    this.camMode = 'auto';
    this.racers = new Map();
    this.running = true;
    this.clock = new THREE.Clock();
    this.listeners = [];

    const hi = this.quality === 'high';
    this.renderer = new THREE.WebGLRenderer({ antialias: hi, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hi ? 2 : 1.25));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = hi;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'race-canvas';
    container.appendChild(this.renderer.domElement);

    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'car-labels';
    container.appendChild(this.labelLayer);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x0a0d1f, 180, 720);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.5, 2500);
    this.camera.position.set(0, 30, 160);
    this.camTarget = new THREE.Vector3(0, 0, 90);
    this.camLook = new THREE.Vector3(0, 0, 90);

    this.curve = makeCurve();
    this.trackLen = this.curve.getLength();
    this._buildWorld();

    this._resize = this._resize.bind(this);
    this.ro = new ResizeObserver(this._resize); this.ro.observe(container);
    this._resize();
    this._loop = this._loop.bind(this);
    this.renderer.setAnimationLoop(this._loop);

    if (this.demo) this._setupDemo();
  }

  /* ------------------------------------------------------------ world */
  _buildWorld() {
    const S = this.scene, hi = this.quality === 'high', curve = this.curve;
    const segs = hi ? 900 : 500;

    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x02030c) }, mid: { value: new THREE.Color(0x14123a) }, hor: { value: new THREE.Color(0x5a1f5c) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(hor, mid, smoothstep(0.0,0.18,h)); c = mix(c, top, smoothstep(0.18,0.7,h)); gl_FragColor = vec4(c,1.0);} ',
    });
    S.add(new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMat));
    // stars
    const starPos = [];
    for (let i = 0; i < (hi ? 1500 : 500); i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * 0.45 + 0.08;
      starPos.push(Math.cos(th) * Math.cos(ph) * 1700, Math.sin(ph) * 1700, Math.sin(th) * Math.cos(ph) * 1700);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    S.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));

    // lights
    S.add(new THREE.HemisphereLight(0x8fa8ff, 0x1a2a10, 0.55));
    S.add(new THREE.AmbientLight(0x404060, 0.5));
    const sun = new THREE.DirectionalLight(0xfff2e0, 2.2);
    sun.position.set(60, 120, 40);
    if (hi) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 400;
      sun.shadow.bias = -0.0005;
    }
    S.add(sun); S.add(sun.target); this.sun = sun;

    // ground
    const grassTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#16351c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${20 + Math.random() * 40},${60 + Math.random() * 60},${25 + Math.random() * 30},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }, true);
    grassTex.repeat.set(120, 120);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; S.add(ground);

    // asphalt
    const asphalt = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#2a2c31'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 18000; i++) { const v = 30 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},0.6)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      // racing line rubber
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0.3, 'rgba(0,0,0,0)'); grd.addColorStop(0.5, 'rgba(0,0,0,0.18)'); grd.addColorStop(0.7, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f4f4f4';
      g.fillRect(6, 0, 8, h); g.fillRect(w - 14, 0, 8, h);            // edge lines
      for (let l = 1; l < 5; l++) { const x = (l / 5) * w; g.fillRect(x - 3, 0, 6, h * 0.45); } // dashed lane lines
    }, true);
    const road = new THREE.Mesh(stripGeometry(curve, -TRACK_W / 2, TRACK_W / 2, segs, 0.02, 14),
      new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.82, metalness: 0.05 }));
    road.receiveShadow = true; S.add(road);

    // kerbs
    const kerbTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0121b'; g.fillRect(0, 0, w, h / 2); }, true);
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 });
    S.add(new THREE.Mesh(stripGeometry(curve, TRACK_W / 2, TRACK_W / 2 + 1.6, segs, 0.04, 4), kerbMat));
    S.add(new THREE.Mesh(stripGeometry(curve, -TRACK_W / 2 - 1.6, -TRACK_W / 2, segs, 0.04, 4), kerbMat));
    // gravel/run-off
    const runoff = new THREE.MeshStandardMaterial({ color: 0x5b5240, roughness: 1 });
    S.add(new THREE.Mesh(stripGeometry(curve, TRACK_W / 2 + 1.6, TRACK_W / 2 + 7, segs, 0.01, 10), runoff));
    S.add(new THREE.Mesh(stripGeometry(curve, -TRACK_W / 2 - 7, -TRACK_W / 2 - 1.6, segs, 0.01, 10), runoff));

    // barriers with sponsor boards + neon tubes
    const boardTex = canvasTex(1024, 64, (g, w, h) => {
      const words = ['HISTORY RACE', 'ТАРЫХ ТАЙМАШЫ', 'ТАРЫХТЫ БИЛ', 'ЖАРЫШТА ЖЕҢ!'];
      const cols = ['#0b0f2a', '#12002a', '#001a24', '#1a0a00'];
      for (let i = 0; i < 4; i++) {
        g.fillStyle = cols[i]; g.fillRect((i * w) / 4, 0, w / 4, h);
        g.fillStyle = ['#00e5ff', '#ff2bd6', '#ffe600', '#39ff14'][i];
        g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(words[i], (i * w) / 4 + w / 8, h / 2 + 2);
      }
    }, true);
    const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.65, side: THREE.DoubleSide });
    for (const off of [TRACK_W / 2 + 7.5, -TRACK_W / 2 - 7.5]) {
      S.add(new THREE.Mesh(wallGeometry(curve, off, 0, 1.2, segs, 64), boardMat));
      const neon = new THREE.Mesh(wallGeometry(curve, off, 1.2, 1.38, segs, 64),
        new THREE.MeshBasicMaterial({ color: off > 0 ? 0x00e5ff : 0xff2bd6, side: THREE.DoubleSide }));
      S.add(neon);
    }

    // start / finish line (checkered)
    const checker = canvasTex(256, 32, (g, w, h) => {
      const n = 16; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect((i * w) / n, (j * h) / 2, w / n, h / 2); }
    });
    const p0 = curve.getPointAt(0), t0 = curve.getTangentAt(0);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W, 2.2), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7 }));
    line.rotation.x = -Math.PI / 2; line.position.set(p0.x, 0.035, p0.z);
    line.rotation.z = -Math.atan2(t0.z, t0.x) + Math.PI / 2; S.add(line);

    // gantry with banner + start lights
    const gantry = new THREE.Group();
    gantry.position.copy(p0); gantry.lookAt(p0.clone().add(t0));
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.9, roughness: 0.3 });
    for (const x of [-TRACK_W / 2 - 2.5, TRACK_W / 2 + 2.5]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 1), metal); pil.position.set(x, 4.5, 0); pil.castShadow = true; gantry.add(pil);
    }
    const bannerTex = canvasTex(1024, 128, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, '#ff2bd6'); grd.addColorStop(0.5, '#3a0ca3'); grd.addColorStop(1, '#00e5ff');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.font = 'italic 900 72px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('HISTORY RACE · ТАРЫХ ТАЙМАШЫ', w / 2, h / 2 + 4);
    });
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.8 });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W + 6, 2.4, 0.6), [metal, metal, metal, metal, bannerMat, bannerMat]);
    banner.position.set(0, 9, 0); gantry.add(banner);
    this.startLights = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0x000000, emissiveIntensity: 3 });
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), m);
      l.position.set((i - 2) * 1.3, 7.1, -0.45); gantry.add(l); this.startLights.push(m);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.4), new THREE.MeshStandardMaterial({ color: 0x111111 }));
      housing.position.set((i - 2) * 1.3, 7.1, -0.2); gantry.add(housing);
    }
    S.add(gantry);

    // grandstands along the main straight (outside = right side, +normal)
    this._grandstand(-0.11, 0.11, TRACK_W / 2 + 12, hi ? 3600 : 900);
    this._grandstand(0.36, 0.44, TRACK_W / 2 + 12, hi ? 900 : 250);
    this._grandstand(0.7, 0.78, TRACK_W / 2 + 12, hi ? 900 : 250);

    // light towers + neon arches
    const glowTex = canvasTex(64, 64, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.3, 'rgba(255,240,200,0.5)'); r.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, w);
    });
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x55606b, metalness: 0.8, roughness: 0.4 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 2.5 });
    const towers = hi ? 22 : 12;
    for (let i = 0; i < towers; i++) {
      const u = (i + 0.5) / towers, p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
      const side = i % 2 ? 1 : -1, off = TRACK_W / 2 + 10;
      const x = p.x + n.x * off * side, z = p.z + n.z * off * side;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 24, 8), poleMat); pole.position.set(x, 12, z); S.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 0.5), headMat); head.position.set(x, 24, z);
      head.lookAt(p.x, 0, p.z); S.add(head);
      const glow = new THREE.Sprite(glowMat); glow.scale.set(16, 16, 1); glow.position.set(x, 24, z); S.add(glow);
    }
    const archCols = [0x00e5ff, 0xff2bd6, 0xffe600, 0x39ff14];
    for (let i = 0; i < 6; i++) {
      const u = 0.06 + i * 0.16, p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(TRACK_W / 2 + 3.5, 0.22, 8, 48, Math.PI),
        new THREE.MeshBasicMaterial({ color: archCols[i % 4] }));
      arch.position.copy(p); arch.lookAt(p.clone().add(t)); S.add(arch);
    }

    // trees in the infield / outfield
    const treeGeo = new THREE.ConeGeometry(2.4, 8, 7); treeGeo.translate(0, 5, 0);
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ color: 0x173d22, roughness: 1 }), hi ? 260 : 120);
    const m4 = new THREE.Matrix4(); let placed = 0;
    for (let k = 0; k < 4000 && placed < trees.count; k++) {
      const x = (Math.random() - 0.5) * 700, z = (Math.random() - 0.5) * 520;
      if (this._distToTrack(x, z) < TRACK_W / 2 + 26) continue;
      const s = 0.7 + Math.random() * 0.8;
      m4.makeScale(s, s, s); m4.setPosition(x, 0, z); trees.setMatrixAt(placed++, m4);
    }
    trees.count = placed; S.add(trees);

    // giant screen in infield
    const screenTex = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#05051a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#00e5ff'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#ffe600'; g.font = 'italic 900 64px Arial'; g.textAlign = 'center'; g.fillText('HISTORY', w / 2, 105);
      g.fillStyle = '#ff2bd6'; g.fillText('RACE', w / 2, 175); g.fillStyle = '#fff'; g.font = 'bold 26px Arial'; g.fillText('Тарыхты бил – жарышта жең!', w / 2, 225);
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshBasicMaterial({ map: screenTex }));
    screen.position.set(0, 22, 40); S.add(screen);
    const back = new THREE.Mesh(new THREE.BoxGeometry(41, 21, 1), poleMat); back.position.set(0, 22, 39.4); S.add(back);
    for (const x of [-12, 12]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(1, 12, 1), poleMat); leg.position.set(x, 6, 39.4); S.add(leg); }
  }

  _distToTrack(x, z) {
    if (!this._samples) this._samples = this.curve.getSpacedPoints(300);
    let best = Infinity;
    for (const p of this._samples) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) best = d; }
    return Math.sqrt(best);
  }

  _grandstand(u0, u1, offset, crowd) {
    const S = this.scene, curve = this.curve, rows = 9;
    const standMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.6, roughness: 0.3 });
    const segs = 24;
    const crowdGeo = new THREE.BoxGeometry(0.55, 0.9, 0.45);
    const people = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), crowd);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    const palette = [0xff3b30, 0xffcc00, 0x34c759, 0x007aff, 0xffffff, 0xff2bd6, 0x00e5ff, 0xff9500, 0x1c1c1e];
    let pc = 0;
    for (let s = 0; s < segs; s++) {
      const ua = u0 + ((u1 - u0) * s) / segs, ub = u0 + ((u1 - u0) * (s + 1)) / segs;
      const um = (((ua + ub) / 2) % 1 + 1) % 1;
      const pa = curve.getPointAt(((ua % 1) + 1) % 1), pb = curve.getPointAt(((ub % 1) + 1) % 1);
      const p = curve.getPointAt(um), t = curve.getTangentAt(um);
      const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
      const segLen = pa.distanceTo(pb) + 0.3;
      const ang = Math.atan2(t.x, t.z);
      for (let r = 0; r < rows; r++) {
        const off = offset + r * 1.6, h = 0.6 + r * 1.1;
        const step = new THREE.Mesh(new THREE.BoxGeometry(segLen, h, 1.6), standMat);
        step.position.set(p.x + n.x * off, h / 2, p.z + n.z * off); step.rotation.y = ang + Math.PI / 2;
        S.add(step);
        const perRow = Math.floor(crowd / segs / rows);
        for (let k = 0; k < perRow && pc < crowd; k++) {
          const along = (k / perRow - 0.5) * segLen;
          const x = p.x + n.x * off + t.x * along, z = p.z + n.z * off + t.z * along;
          m4.makeRotationY(ang); m4.setPosition(x, h + 0.45, z);
          people.setMatrixAt(pc, m4); people.setColorAt(pc, col.setHex(palette[(Math.random() * palette.length) | 0])); pc++;
        }
      }
      // roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.4, rows * 1.6 + 3), roofMat);
      roof.position.set(p.x + n.x * (offset + rows * 0.8), rows * 1.1 + 6, p.z + n.z * (offset + rows * 0.8));
      roof.rotation.y = ang + Math.PI / 2; S.add(roof);
      if (s % 4 === 0) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, rows * 1.1 + 6, 6), roofMat);
        pole.position.set(p.x + n.x * (offset + rows * 1.6), (rows * 1.1 + 6) / 2, p.z + n.z * (offset + rows * 1.6)); S.add(pole);
      }
    }
    people.count = pc; people.instanceMatrix.needsUpdate = true;
    if (people.instanceColor) people.instanceColor.needsUpdate = true;
    this.crowd = this.crowd || []; this.crowd.push(people);
    S.add(people);
  }

  /* ------------------------------------------------------------ racers */
  setLaps(l) { this.laps = Math.max(1, Number(l) || 1); }
  setSpeed(s) { this.speedMul = s === 'slow' ? 0.7 : s === 'fast' ? 1.5 : 1; }

  /**
   * @param {Array<{id,name,carId,color,progress,correct,rank,me?}>} list – up to 6 racers to display
   */
  setRacers(list) {
    const keep = new Set(list.map((r) => r.id));
    for (const [id, r] of this.racers) if (!keep.has(id)) this._removeRacer(id, r);
    const count = Math.max(5, list.length);
    list.forEach((info, i) => {
      let r = this.racers.get(info.id);
      const target = (Math.max(0, Math.min(100, info.progress)) / 100) * this.laps * this.trackLen;
      if (r && (r.carId !== info.carId || r.color !== info.color)) { this._removeRacer(info.id, r); r = null; }
      if (!r) r = this._addRacer(info, target);
      if (target > r.target + 0.01) r.boostT = Math.max(r.boostT, 1.6);
      r.target = target;
      r.lane = (i - (count - 1) / 2) * (TRACK_W / count);
      r.info = info;
      r.order = i;
      this._updateLabel(r);
    });
  }

  _addRacer(info, target) {
    const car = buildCar(info.carId, info.color);
    this.scene.add(car);
    const flames = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const L = (CARS[info.carId] || CARS[0]).L;
    for (const x of [0.25, -0.25]) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.4, 10), flameMat);
      f.rotation.x = -Math.PI / 2; f.position.set(x, 0.32, -L / 2 - 0.7); f.visible = false; car.add(f); flames.push(f);
    }
    const el = document.createElement('div'); el.className = 'car-label';
    if (!this.showLabels) el.style.display = 'none';
    this.labelLayer.appendChild(el);
    const r = { id: info.id, carId: info.carId, color: info.color, car, flames, flameMat, d: target, target, lane: 0, laneNow: null, v: 0, boostT: 0, el, info, order: 0 };
    this.racers.set(info.id, r);
    return r;
  }
  _removeRacer(id, r) {
    this.scene.remove(r.car); r.el.remove(); this.racers.delete(id);
  }
  _updateLabel(r) {
    const i = r.info, medal = i.rank === 1 ? 'gold' : i.rank === 2 ? 'silver' : i.rank === 3 ? 'bronze' : '';
    r.el.className = 'car-label ' + medal + (i.me ? ' me' : '');
    r.el.innerHTML = `<b class="pos">${i.rank}</b><span class="nm">${esc(i.name)}</span>` +
      `<small>${esc((CARS[i.carId] || {}).name || '')}</small>` +
      `<span class="st">${Math.round(i.progress)}% · ✓${i.correct}</span>`;
  }

  /** Flash a boost on a racer (correct answer) or a red puff (wrong). */
  boost(id, correct) {
    const r = this.racers.get(id); if (!r) return;
    if (correct) r.boostT = Math.max(r.boostT, 2.2);
    r.el.classList.remove('flash-ok', 'flash-bad'); void r.el.offsetWidth;
    r.el.classList.add(correct ? 'flash-ok' : 'flash-bad');
  }

  speedOf(id) { const r = this.racers.get(id); return r ? r.v : 0; }
  leaderSpeed() { let best = null; for (const r of this.racers.values()) if (!best || r.info.rank < best.info.rank) best = r; return best ? best.v : 0; }

  setStartLights(n, go) {
    this.startLights.forEach((m, i) => {
      if (go) { m.color.setHex(0x003300); m.emissive.setHex(0x00ff44); }
      else if (i < n) { m.color.setHex(0x330000); m.emissive.setHex(0xff1010); }
      else { m.color.setHex(0x220000); m.emissive.setHex(0x000000); }
    });
  }

  setCameraMode(mode) { this.camMode = mode; }
  cycleCamera() {
    const modes = ['auto', 'chase', 'tv', 'overview'];
    this.camMode = modes[(modes.indexOf(this.camMode) + 1) % modes.length];
    return this.camMode;
  }

  /* ------------------------------------------------------------ demo (home screen) */
  _setupDemo() {
    this.laps = 1000;
    const picks = [0, 1, 4, 13, 2, 17];
    this.demoCars = picks.map((carId, i) => ({ id: 'demo' + i, name: '', carId, color: CARS[carId].colors[0], progress: 0, correct: 0, rank: i + 1 }));
    this.showLabels = false;
    this.setRacers(this.demoCars);
    let k = 0;
    for (const r of this.racers.values()) { r.d = 40 - k * 9; r.target = r.d; r.demoV = 52 + Math.random() * 8; k++; }
  }

  /* ------------------------------------------------------------ frame */
  _posAt(dist, lane) {
    const u = ((((dist - 2.5) / this.trackLen) % 1) + 1) % 1;
    const p = this.curve.getPointAt(u), t = this.curve.getTangentAt(u);
    const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
    return { p: p.add(n.multiplyScalar(lane)), t };
  }

  _loop() {
    const dt = Math.max(0.001, Math.min(0.05, this.clock.getDelta()));
    const time = this.clock.elapsedTime;
    let minD = Infinity, maxD = -Infinity;
    const center = new THREE.Vector3(); let n = 0;

    for (const r of this.racers.values()) {
      const prev = r.d;
      if (this.demo) {
        r.demoV += (Math.sin(time * 0.4 + r.order * 1.7) * 6 + 56 - r.demoV) * dt * 0.5;
        r.d += r.demoV * dt; r.target = r.d;
        if (Math.random() < 0.002) r.boostT = 1.5;
      } else {
        const gap = r.target - r.d;
        if (gap > 0.01) {
          const want = Math.min(140, Math.max(14, gap * 1.6)) * this.speedMul;
          r.d = Math.min(r.target, r.d + want * dt);
        } else if (gap < -0.01) {
          r.d = Math.max(r.target, r.d - 30 * dt);
        }
      }
      const moved = r.d - prev;
      r.v += ((moved / dt) - r.v) * Math.min(1, dt * 6);
      if (!Number.isFinite(r.v)) r.v = 0;
      if (r.laneNow === null) r.laneNow = r.lane;
      r.laneNow += (r.lane - r.laneNow) * Math.min(1, dt * 2.2);
      const { p, t } = this._posAt(r.d, r.laneNow);
      // slight steering into lane changes
      const steer = (r.lane - r.laneNow) * 0.03;
      r.car.position.copy(p);
      r.car.position.y = Math.sin(time * 30 + r.order) * 0.008;
      const look = p.clone().add(t); r.car.lookAt(look); r.car.rotateY(-steer);
      spinWheels(r.car, moved);
      r.boostT = Math.max(0, r.boostT - dt);
      const on = r.boostT > 0 && (moved > 0.02 || this.demo);
      for (const f of r.flames) {
        f.visible = on; if (on) { const s = 0.8 + Math.random() * 0.6; f.scale.set(1, s * (0.6 + r.boostT * 0.4), 1); }
      }
      r.flameMat.color.setHex(Math.random() > 0.5 ? 0x66ccff : 0xff9a3c);
      minD = Math.min(minD, r.d); maxD = Math.max(maxD, r.d);
      center.add(p); n++;
    }
    if (n) center.divideScalar(n);
    this._updateCamera(dt, time, minD, maxD, n);
    if (this.showLabels) this._placeLabels();
    // crowd bounce
    if (this.crowd && this.quality === 'high') for (const c of this.crowd) c.position.y = Math.abs(Math.sin(time * 6)) * 0.12;
    this.renderer.render(this.scene, this.camera);
    for (const fn of this.listeners) fn(dt);
  }

  _updateCamera(dt, time, minD, maxD, n) {
    let mode = this.camMode;
    const spread = n ? maxD - minD : 0;
    if (mode === 'auto') {
      // mostly chase cam on the leading group; then a broadcast shot, and an aerial view if the field is spread out
      const cyc = time % 25;
      mode = this.demo ? 'chase' : cyc > 21 && spread > 60 ? 'overview' : cyc > 16 ? 'tv' : 'chase';
    }
    const camPos = new THREE.Vector3(), look = new THREE.Vector3();
    if (!n || mode === 'overview') {
      const a = this.demo ? time * 0.05 : 0.6;
      camPos.set(Math.sin(a) * 260, 230, Math.cos(a) * 260 + 40);
      if (n) { const mid = this._posAt((minD + maxD) / 2, 0).p; look.copy(mid).multiplyScalar(0.4); }
      else look.set(0, 0, 0);
    } else if (mode === 'tv') {
      const mid = maxD - Math.min(spread, 45) / 2, { p } = this._posAt(mid, 0);
      // fixed broadcast cameras every ~120 m outside the track
      const k = Math.round(mid / 120) * 120, cam = this._posAt(k + 40, TRACK_W / 2 + 18).p;
      camPos.set(cam.x, 9 + spread * 0.15, cam.z); look.copy(p);
    } else {
      // frame the leading group (up to 45 m behind the leader) so the front cars stay big on screen
      const span = Math.min(spread, 45);
      const mid = maxD - span / 2;
      const back = 13 + span * 0.55, height = 4.5 + span * 0.3;
      const { p, t } = this._posAt(mid, 0);
      const behind = this._posAt(mid - back, 0).p;
      const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
      const sway = this.demo ? Math.sin(time * 0.25) * 9 : Math.sin(time * 0.15) * 3;
      camPos.copy(behind).addScaledVector(side, sway - 4).setY(height);
      look.copy(p).addScaledVector(t, 6 + span * 0.15).setY(0.8);
    }
    const k = Math.min(1, dt * (mode === 'overview' ? 1.2 : 2.5));
    this.camera.position.lerp(camPos, k);
    this.camLook.lerp(look, k);
    this.camera.lookAt(this.camLook);
    // boosting leader gives a slight FOV kick
    const fovWant = 55 + Math.min(10, (this.leaderSpeed() || 0) * 0.08);
    this.camera.fov += (fovWant - this.camera.fov) * Math.min(1, dt * 2); this.camera.updateProjectionMatrix();
    if (this.sun.castShadow) {
      this.sun.target.position.copy(this.camLook);
      this.sun.position.copy(this.camLook).add(new THREE.Vector3(60, 120, 40));
    }
  }

  _placeLabels() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const v = new THREE.Vector3();
    const placed = [];
    const sorted = [...this.racers.values()].sort((a, b) => a.info.rank - b.info.rank);
    for (const r of sorted) {
      v.copy(r.car.position); v.y += 2.1; v.project(this.camera);
      if (v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2) { r.el.style.opacity = '0'; continue; }
      let x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      // simple de-overlap: push up labels that collide with an already placed one
      for (let pass = 0; pass < 6; pass++) {
        const hit = placed.find((q) => Math.abs(q.x - x) < 120 && Math.abs(q.y - y) < 46);
        if (!hit) break; y = hit.y - 48;
      }
      placed.push({ x, y });
      r.el.style.opacity = '1';
      r.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  _resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  onFrame(fn) { this.listeners.push(fn); }

  /** Pause/resume rendering (e.g. while the screen is hidden). */
  setRunning(on) {
    if (on === this.running) return;
    this.running = on;
    this.renderer.setAnimationLoop(on ? this._loop : null);
    if (on) { this.clock.getDelta(); this._resize(); }
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove(); this.labelLayer.remove();
  }
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
