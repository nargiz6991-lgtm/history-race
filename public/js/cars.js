/**
 * 20 modern sports/racing cars – procedurally modelled with Three.js
 * (clear-coat paint, glass greenhouse, wheels with rims and calipers, lights, wings).
 *
 * Licensed GLB models can replace any procedural car: put the file into /public/models/
 * and list it in /public/models/manifest.json, e.g. { "0": "revuelto.glb" }.
 * Meshes whose material name contains "paint" or "body" are recoloured with the chosen paint.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// style: hyper | super | gt | muscle   L,W = length,width (m)  H = roof height
// nose/tail/belt = heights, ws/rg = windshield / rear-glass base (fraction of half length)
export const CARS = [
  { id: 0, name: 'Lamborghini Revuelto', style: 'hyper', L: 4.95, W: 2.05, H: 1.13, nose: 0.52, tail: 0.92, belt: 0.82, ws: 0.42, rg: -0.42, wing: 1, led: true, intake: true, colors: ['#8fd400', '#ff8c00', '#111214', '#f2f2f2', '#1857ff'] },
  { id: 1, name: 'Ferrari SF90 Stradale', style: 'hyper', L: 4.71, W: 2.0, H: 1.19, nose: 0.55, tail: 0.95, belt: 0.84, ws: 0.38, rg: -0.38, wing: 1, intake: true, colors: ['#d40000', '#ffd400', '#141414', '#ffffff', '#24346e'] },
  { id: 2, name: 'McLaren 750S', style: 'super', L: 4.57, W: 1.95, H: 1.19, nose: 0.5, tail: 0.98, belt: 0.83, ws: 0.36, rg: -0.4, wing: 1, intake: true, colors: ['#ff7a00', '#d8e4ea', '#0b0b0b', '#2b5fd9', '#9d1530'] },
  { id: 3, name: 'Porsche 911 GT3 RS', style: 'gt', L: 4.57, W: 1.9, H: 1.32, nose: 0.62, tail: 0.98, belt: 0.88, ws: 0.18, rg: -0.62, wing: 2, round: true, colors: ['#52d0c4', '#ffffff', '#e30613', '#111111', '#ffb800'] },
  { id: 4, name: 'Bugatti Chiron', style: 'hyper', L: 4.54, W: 2.04, H: 1.21, nose: 0.6, tail: 1.0, belt: 0.86, ws: 0.35, rg: -0.4, wing: 0, led: true, intake: true, colors: ['#1e3fa8', '#0c0c0c', '#c4c8cc', '#9b0d1a', '#e9e3d0'] },
  { id: 5, name: 'Mercedes-AMG GT', style: 'gt', L: 4.73, W: 1.95, H: 1.29, nose: 0.68, tail: 0.95, belt: 0.88, ws: 0.05, rg: -0.6, wing: 1, colors: ['#c0c4c8', '#ffd200', '#121212', '#7a0c0c', '#0e3a73'] },
  { id: 6, name: 'BMW M4 Competition', style: 'coupe', L: 4.79, W: 1.89, H: 1.39, nose: 0.74, tail: 1.0, belt: 0.95, ws: 0.15, rg: -0.5, wing: 1, colors: ['#3ad13a', '#1b4fbf', '#f2f2f2', '#121212', '#e65c00'] },
  { id: 7, name: 'Audi R8', style: 'super', L: 4.43, W: 1.94, H: 1.24, nose: 0.6, tail: 0.98, belt: 0.86, ws: 0.32, rg: -0.38, wing: 0, intake: true, colors: ['#e8e8e8', '#cc0000', '#1a1a1a', '#2050c0', '#7d8b2a'] },
  { id: 8, name: 'Nissan GT-R', style: 'coupe', L: 4.71, W: 1.9, H: 1.37, nose: 0.72, tail: 1.05, belt: 0.95, ws: 0.18, rg: -0.55, wing: 2, colors: ['#f4f4f4', '#ff6a00', '#1a1a1a', '#0039a6', '#b0b6bb'] },
  { id: 9, name: 'Toyota Supra', style: 'gt', L: 4.38, W: 1.85, H: 1.29, nose: 0.66, tail: 0.98, belt: 0.88, ws: 0.12, rg: -0.55, wing: 1, round: true, colors: ['#e50914', '#ffcc00', '#f2f2f2', '#141414', '#2b4fd9'] },
  { id: 10, name: 'Chevrolet Corvette C8', style: 'super', L: 4.63, W: 1.93, H: 1.23, nose: 0.6, tail: 1.0, belt: 0.86, ws: 0.33, rg: -0.45, wing: 1, intake: true, colors: ['#ffcf00', '#c8102e', '#111111', '#f2f2f2', '#1f5aa6'] },
  { id: 11, name: 'Ford Mustang GT', style: 'muscle', L: 4.81, W: 1.92, H: 1.38, nose: 0.82, tail: 1.02, belt: 1.0, ws: 0.12, rg: -0.45, wing: 1, stripes: true, colors: ['#1d4ed8', '#e11d1d', '#ffcc00', '#111111', '#f2f2f2'] },
  { id: 12, name: 'Aston Martin Vantage', style: 'gt', L: 4.47, W: 1.94, H: 1.27, nose: 0.64, tail: 0.98, belt: 0.88, ws: 0.1, rg: -0.58, wing: 1, colors: ['#0b5d3b', '#c9ced6', '#121212', '#ffe100', '#8a1e1e'] },
  { id: 13, name: 'Koenigsegg Jesko', style: 'hyper', L: 4.61, W: 2.03, H: 1.21, nose: 0.5, tail: 0.95, belt: 0.82, ws: 0.38, rg: -0.38, wing: 3, intake: true, colors: ['#f2f2f2', '#ff5a00', '#101010', '#1f6feb', '#c40000'] },
  { id: 14, name: 'Pagani Huayra', style: 'hyper', L: 4.6, W: 2.04, H: 1.17, nose: 0.55, tail: 0.95, belt: 0.84, ws: 0.36, rg: -0.4, wing: 0, intake: true, round: true, colors: ['#7a8288', '#0b3d91', '#a50000', '#e8e2d0', '#121212'] },
  { id: 15, name: 'Dodge Challenger', style: 'muscle', L: 5.02, W: 1.92, H: 1.45, nose: 0.86, tail: 1.05, belt: 1.03, ws: 0.15, rg: -0.38, wing: 1, stripes: true, colors: ['#ff4f00', '#7a00b8', '#111111', '#2fbf2f', '#f2f2f2'] },
  { id: 16, name: 'Porsche 911 Turbo S', style: 'gt', L: 4.54, W: 1.9, H: 1.3, nose: 0.62, tail: 0.98, belt: 0.88, ws: 0.18, rg: -0.62, wing: 1, round: true, colors: ['#9aa0a6', '#f2f2f2', '#0a2a66', '#111111', '#b80000'] },
  { id: 17, name: 'Lamborghini Huracán', style: 'super', L: 4.52, W: 1.93, H: 1.17, nose: 0.52, tail: 0.95, belt: 0.82, ws: 0.38, rg: -0.38, wing: 1, intake: true, colors: ['#ffc400', '#7cd600', '#ff5b00', '#111214', '#f2f2f2'] },
  { id: 18, name: 'Ferrari 296 GTB', style: 'super', L: 4.57, W: 1.96, H: 1.19, nose: 0.55, tail: 0.95, belt: 0.84, ws: 0.36, rg: -0.38, wing: 1, intake: true, colors: ['#d40000', '#f2f2f2', '#141414', '#ffd400', '#2a4a9a'] },
  { id: 19, name: 'McLaren Artura', style: 'super', L: 4.54, W: 1.98, H: 1.19, nose: 0.5, tail: 0.98, belt: 0.83, ws: 0.36, rg: -0.4, wing: 0, intake: true, colors: ['#ff7a00', '#1f4fff', '#0b0b0b', '#e6e6e6', '#18a058'] },
];

export const carName = (id) => (CARS[id] ? CARS[id].name : '—');

/* ---------------------------------------------------------------- materials */
const matCache = new Map();
function mat(key, make) { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key); }
const glassMat = () => mat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x1c2735, metalness: 0.1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2 }));
const blackMat = () => mat('black', () => new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.3, roughness: 0.55 }));
const carbonMat = () => mat('carbon', () => new THREE.MeshPhysicalMaterial({ color: 0x15161a, metalness: 0.4, roughness: 0.35, clearcoat: 0.8 }));
const tireMat = () => mat('tire', () => new THREE.MeshStandardMaterial({ color: 0x101010, metalness: 0, roughness: 0.92 }));
const rimMat = () => mat('rim', () => new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 }));
const darkRimMat = () => mat('rimdark', () => new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.9, roughness: 0.3 }));
const headMat = () => mat('head', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf4ff, emissiveIntensity: 2.2 }));
const tailMat = () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1020, emissiveIntensity: 2.0 }));
const chromeMat = () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.15 }));
function paintMat(color) {
  return mat('paint' + color, () => new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color), metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3,
  }));
}
function caliperMat(color) { return mat('cal' + color, () => new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.4 })); }

/* ---------------------------------------------------------------- geometry helpers */
function extrude(shape, depth, bevel, segs = 28) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel,
    bevelSize: bevel * 0.7, bevelSegments: 5, curveSegments: segs,
  });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  g.computeVertexNormals();
  return g;
}
/** Sculpt an extruded slab into a car-like body: rounded plan view, tumblehome, fender bulges. */
function sculpt(geo, c, { top = 0.12, plan = 0.22, fenders = true, glass = false } = {}) {
  const pos = geo.attributes.position, hl = c.L / 2;
  const axles = [hl - c.L * 0.19, -hl + c.L * 0.2];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i); let z = pos.getZ(i);
    const fx = Math.min(1, Math.abs(x) / (hl + 0.05));
    let k = 1 - plan * Math.pow(fx, glass ? 2 : 4);                      // rounded nose/tail in plan view
    const t = Math.max(0, Math.min(1, (y - 0.42) / (c.H - 0.42)));
    k *= 1 - top * Math.pow(t, glass ? 1 : 1.6);                         // tumblehome (narrower towards the roof)
    if (y < 0.32) k *= 0.965;                                             // tucked rocker panel
    z *= k;
    if (fenders && y > 0.3 && y < c.belt + 0.02) {
      for (const ax of axles) {
        const d = Math.abs(x - ax);
        if (d < 0.85) { const b = Math.pow(Math.cos((d / 0.85) * Math.PI / 2), 2) * 0.07 * Math.sin(Math.min(1, (y - 0.3) / (c.belt - 0.3)) * Math.PI); z += Math.sign(z) * b; }
      }
    }
    pos.setZ(i, z);
  }
  pos.needsUpdate = true; geo.computeVertexNormals();
  return geo;
}
function box(w, h, d, m, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; }

function bodyProfile(c) {
  const hl = c.L / 2, y0 = 0.2, s = new THREE.Shape();
  const wsx = c.ws * hl, rgx = c.rg * hl;
  s.moveTo(-hl + 0.18, y0);
  s.lineTo(hl - 0.3, y0);
  s.quadraticCurveTo(hl + 0.02, y0, hl, c.nose * 0.62);               // front bumper
  s.quadraticCurveTo(hl - 0.02, c.nose, hl - 0.22, c.nose + 0.02);     // nose top
  const hoodRise = c.style === 'muscle' ? 0.12 : c.style === 'hyper' ? 0.02 : 0.07;
  s.quadraticCurveTo((hl + wsx) / 2, c.belt - 0.06 + hoodRise, wsx, c.belt); // hood to windshield
  s.lineTo(rgx, c.belt);
  if (c.round) {                                                        // 911-style rounded rear
    s.bezierCurveTo(rgx - 0.5, c.belt - 0.02, -hl + 0.15, c.tail + 0.12, -hl + 0.04, c.tail - 0.08);
  } else if (c.style === 'muscle' || c.style === 'coupe') {             // trunk deck
    s.quadraticCurveTo(rgx - 0.3, c.tail + 0.03, -hl + 0.12, c.tail);
  } else {
    s.quadraticCurveTo((rgx - hl) / 2, c.belt + 0.02, -hl + 0.1, c.tail);
  }
  s.lineTo(-hl, c.tail - 0.1);
  s.lineTo(-hl - 0.02, y0 + 0.2);
  s.quadraticCurveTo(-hl, y0, -hl + 0.18, y0);
  return s;
}
function cabinProfile(c, inset = 0) {
  const hl = c.L / 2, wsx = c.ws * hl, rgx = c.rg * hl, s = new THREE.Shape();
  const span = wsx - rgx;
  const rake = c.style === 'muscle' || c.style === 'coupe' ? 0.32 : c.style === 'gt' ? 0.38 : 0.42;
  const roofF = wsx - span * rake, roofR = c.round ? rgx + span * 0.12 : rgx + span * (c.style === 'muscle' || c.style === 'coupe' ? 0.22 : 0.18);
  s.moveTo(wsx + 0.05 - inset, c.belt - 0.03);
  s.quadraticCurveTo(roofF + span * 0.08, c.H - 0.02 - inset * 0.3, roofF - inset, c.H - inset * 0.4);
  s.quadraticCurveTo((roofF + roofR) / 2, c.H + 0.04 - inset * 0.4, roofR + inset, c.H - 0.03 - inset * 0.4);
  if (c.round) s.quadraticCurveTo(rgx + 0.1, c.H - 0.15, rgx - 0.4 + inset, c.belt - 0.02);
  else s.lineTo(rgx - 0.05 + inset, c.belt - 0.03);
  s.lineTo(wsx + 0.05 - inset, c.belt - 0.03);
  return { shape: s, roofF, roofR };
}

function makeWheel(c, caliperColor, darkRims) {
  const g = new THREE.Group();
  const r = c.style === 'hyper' ? 0.37 : 0.35, w = 0.3;
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 32, 1), tireMat());
  tire.rotation.x = Math.PI / 2; g.add(tire);
  const tread = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.035, 8, 32), tireMat());
  tread.position.z = w / 2 - 0.03; g.add(tread);
  const rm = darkRims ? darkRimMat() : rimMat();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.04, 28), rm);
  rim.rotation.x = Math.PI / 2; rim.position.z = w / 2 + 0.005; g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), chromeMat());
  hub.rotation.x = Math.PI / 2; hub.position.z = w / 2 + 0.03; g.add(hub);
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, r * 0.66, 0.035), rm);
    sp.position.z = w / 2 + 0.03; sp.rotation.z = (i / 5) * Math.PI * 2;
    sp.geometry.translate(0, r * 0.33, 0); g.add(sp);
  }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.03, 24), chromeMat());
  disc.rotation.x = Math.PI / 2; disc.position.z = w / 2 - 0.04; g.add(disc);
  const cal = box(0.12, 0.2, 0.06, caliperMat(caliperColor), r * 0.42, 0.05, w / 2 - 0.02);
  g.userData.radius = r;
  const spin = new THREE.Group(); spin.add(...g.children.splice(0)); // everything spins except caliper
  const holder = new THREE.Group(); holder.add(spin, cal); holder.userData = { spin, radius: r };
  return holder;
}

/* ---------------------------------------------------------------- custom GLB models */
const custom = new Map();
let customReady = null;
export function loadCustomModels() {
  if (customReady) return customReady;
  customReady = fetch('/models/manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
    .then(async (manifest) => {
      const loader = new GLTFLoader();
      await Promise.all(Object.entries(manifest || {}).map(([id, file]) => new Promise((res) => {
        loader.load('/models/' + file, (gltf) => { custom.set(Number(id), gltf.scene); res(); }, undefined, () => res());
      })));
    });
  return customReady;
}
function buildCustom(c, color) {
  const src = custom.get(c.id); if (!src) return null;
  const m = src.clone(true);
  const box3 = new THREE.Box3().setFromObject(m); const size = box3.getSize(new THREE.Vector3());
  const long = Math.max(size.x, size.z); const k = c.L / long; m.scale.setScalar(k);
  if (size.x > size.z) m.rotation.y = -Math.PI / 2;
  const b2 = new THREE.Box3().setFromObject(m); m.position.y -= b2.min.y;
  m.traverse((o) => {
    if (o.isMesh && o.material && /paint|body/i.test(o.material.name || '')) o.material = paintMat(color);
    if (o.isMesh) o.castShadow = true;
  });
  const g = new THREE.Group(); g.add(m); g.userData.wheels = []; return g;
}

/* ---------------------------------------------------------------- builder */
/** Returns a THREE.Group facing +Z, wheels on y=0, length c.L. userData.wheels for spinning. */
export function buildCar(carId, color) {
  const c = CARS[carId] || CARS[0];
  color = color || c.colors[0];
  const customCar = buildCustom(c, color);
  if (customCar) return customCar;

  const root = new THREE.Group();
  const inner = new THREE.Group(); inner.rotation.y = -Math.PI / 2; root.add(inner); // profile +x -> world +z
  const paint = paintMat(color);
  const hl = c.L / 2, W = c.W;
  const darkRims = ['#f2f2f2', '#ffffff', '#ffcc00', '#ffd400', '#ffc400', '#ffcf00'].includes(color.toLowerCase());
  const caliper = c.style === 'muscle' ? '#c8102e' : (color.toLowerCase() === '#ffcc00' || color.toLowerCase() === '#ffd400') ? '#111111' : '#ffcc00';

  const boxy = c.style === 'muscle' || c.style === 'coupe';
  const body = new THREE.Mesh(sculpt(extrude(bodyProfile(c), W - 0.12, 0.16), c, { plan: boxy ? 0.12 : c.style === 'hyper' ? 0.3 : 0.22, top: boxy ? 0.08 : 0.13 }), paint);
  body.castShadow = true; inner.add(body);

  const cab = cabinProfile(c);
  const glass = new THREE.Mesh(sculpt(extrude(cab.shape, W * 0.84, 0.1, 20), c, { top: 0.2, plan: 0.25, fenders: false, glass: true }), glassMat());
  inner.add(glass);
  // painted roof panel sitting on top of the glass greenhouse
  const roofShape = new THREE.Shape();
  const rf = cab.roofF + 0.04, rr = cab.roofR + 0.02, rm = (rf + rr) / 2;
  roofShape.moveTo(rf, c.H + 0.012);
  roofShape.quadraticCurveTo(rm, c.H + 0.068, rr, c.H - 0.012);
  roofShape.lineTo(rr - 0.02, c.H - 0.05);
  roofShape.quadraticCurveTo(rm, c.H + 0.01, rf + 0.02, c.H - 0.03);
  roofShape.lineTo(rf, c.H + 0.012);
  const roof = new THREE.Mesh(sculpt(extrude(roofShape, W * 0.84 + 0.02, 0.025, 16), c, { top: 0.2, plan: 0.25, fenders: false, glass: true }), paint);
  inner.add(roof);
  if (c.style === 'muscle') inner.add(box(0.7, 0.07, 0.5, blackMat(), (c.ws * hl + hl) / 2 - 0.1, c.belt + 0.0, 0)); // hood scoop

  // lower carbon parts: splitter, side skirts, diffuser
  inner.add(box(0.5, 0.05, W * 0.92, carbonMat(), hl - 0.2, 0.2, 0));
  inner.add(box(c.L * 0.55, 0.08, 0.06, carbonMat(), -0.05, 0.27, W / 2 - 0.02));
  inner.add(box(c.L * 0.55, 0.08, 0.06, carbonMat(), -0.05, 0.27, -W / 2 + 0.02));
  inner.add(box(0.35, 0.16, W * 0.75, carbonMat(), -hl + 0.12, 0.27, 0));
  // front grille / intakes
  const grilleW = c.style === 'muscle' ? W * 0.62 : W * 0.5;
  inner.add(box(0.1, c.style === 'muscle' ? 0.22 : 0.14, grilleW, blackMat(), hl - 0.02, c.nose * 0.48, 0));
  if (c.intake) {
    for (const z of [W / 2 - 0.01, -W / 2 + 0.01]) {
      const intake = box(0.55, 0.16, 0.03, blackMat(), -hl * 0.3, c.belt - 0.24, z * 0.93); inner.add(intake);
    }
  }
  // lights
  for (const z of [W * 0.33, -W * 0.33]) {
    const h = box(0.14, 0.05, W * 0.2, headMat(), hl - 0.17, c.nose - 0.04, z); h.rotation.z = -0.35; inner.add(h);
  }
  if (c.led) inner.add(box(0.05, 0.05, W * 0.86, tailMat(), -hl - 0.02, c.tail - 0.16, 0));
  else for (const z of [W * 0.32, -W * 0.32]) inner.add(box(0.05, 0.08, W * 0.24, tailMat(), -hl - 0.02, c.tail - 0.17, z));
  // exhausts
  const exN = c.style === 'muscle' || c.style === 'coupe' ? [W * 0.3, W * 0.22, -W * 0.22, -W * 0.3] : [0.12, -0.12];
  for (const z of exN) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12), chromeMat());
    ex.rotation.z = Math.PI / 2; ex.position.set(-hl - 0.04, 0.3, z); inner.add(ex);
  }
  // mirrors
  for (const s of [1, -1]) inner.add(box(0.14, 0.08, 0.16, paint, c.ws * hl - 0.12, c.belt + 0.08, s * (W / 2 + 0.04)));
  // racing stripes (muscle)
  if (c.stripes) {
    const stripeMat = mat('stripe', () => new THREE.MeshPhysicalMaterial({ color: 0xf5f5f5, roughness: 0.3, clearcoat: 1 }));
    for (const z of [0.18, -0.18]) {
      const st = new THREE.Mesh(sculpt(extrude(bodyProfile(c), 0.16, 0, 24), c, { fenders: false }), stripeMat);
      st.scale.set(1.004, 1.015, 1); st.position.z = z; st.position.y = 0.004; inner.add(st);
    }
  }
  // rear wing
  if (c.wing >= 2) {
    const wy = c.tail + (c.wing === 3 ? 0.42 : 0.32), wx = -hl + 0.28;
    const wing = box(0.38, 0.05, W * 0.92, carbonMat(), wx, wy, 0); wing.rotation.z = 0.08; inner.add(wing);
    for (const z of [W * 0.25, -W * 0.25]) inner.add(box(0.12, wy - c.tail + 0.05, 0.04, carbonMat(), wx + 0.05, (wy + c.tail) / 2 - 0.02, z));
    for (const z of [W * 0.46, -W * 0.46]) inner.add(box(0.45, 0.16, 0.02, carbonMat(), wx, wy, z));
  } else if (c.wing === 1) {
    const lip = box(0.22, 0.04, W * 0.84, carbonMat(), -hl + 0.16, c.tail + 0.02, 0); lip.rotation.z = 0.25; inner.add(lip);
  }
  // wheel arches (dark) + wheels
  const fx = hl - c.L * 0.19, rx = -hl + c.L * 0.2;
  const wheels = [];
  for (const x of [fx, rx]) {
    for (const s of [1, -1]) {
      const arch = new THREE.Mesh(new THREE.CircleGeometry(c.style === 'hyper' ? 0.45 : 0.43, 28), blackMat());
      arch.position.set(x, 0.38, s * (W / 2 - 0.022)); if (s < 0) arch.rotation.y = Math.PI; inner.add(arch);
      const wh = makeWheel(c, caliper, darkRims);
      wh.position.set(x, wh.userData.radius, s * (W / 2 - 0.12));
      if (s < 0) wh.rotation.y = Math.PI;
      inner.add(wh); wheels.push({ obj: wh.userData.spin, dir: s });
    }
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  root.userData.wheels = wheels;
  root.userData.wheelRadius = c.style === 'hyper' ? 0.37 : 0.35;
  root.userData.length = c.L;
  return root;
}

/** Spin wheels after the car moved `dist` metres. */
export function spinWheels(car, dist) {
  const r = car.userData.wheelRadius || 0.35;
  for (const w of car.userData.wheels || []) w.obj.rotation.z -= (dist / r) * w.dir;
}

/* ---------------------------------------------------------------- thumbnails */
let thumbR = null, thumbScene = null, thumbCam = null;
const thumbCache = new Map();
function initThumbs() {
  thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  thumbR.setSize(480, 300, false);
  thumbR.toneMapping = THREE.ACESFilmicToneMapping;
  thumbR.outputColorSpace = THREE.SRGBColorSpace;
  thumbScene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(thumbR);
  thumbScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  thumbScene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 0.6));
  const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(4, 6, 5); thumbScene.add(d);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(3, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.75, 1.35, 1); shadow.position.y = 0.01; thumbScene.add(shadow);
  thumbCam = new THREE.PerspectiveCamera(30, 480 / 300, 0.1, 100);
  thumbCam.position.set(5.0, 2.1, 6.0); thumbCam.lookAt(0, 0.5, 0);
}
/** dataURL image of a car in a given colour (cached). */
export function carThumb(carId, color) {
  const c = CARS[carId] || CARS[0]; color = color || c.colors[0];
  const key = carId + color;
  if (thumbCache.has(key)) return thumbCache.get(key);
  try {
    if (!thumbR) initThumbs();
    const car = buildCar(carId, color);
    thumbScene.add(car);
    thumbR.render(thumbScene, thumbCam);
    const url = thumbR.domElement.toDataURL('image/png');
    thumbScene.remove(car);
    thumbCache.set(key, url);
    return url;
  } catch (e) {
    console.warn('thumbnail failed', e);
    return '';
  }
}
