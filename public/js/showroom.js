/** 3D showroom: rotating turntable, studio lights, glossy floor. Drag to rotate. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar } from './cars.js';

export class Showroom {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.className = 'showroom-canvas';
    container.appendChild(this.renderer.domElement);

    const S = this.scene = new THREE.Scene();
    S.background = new THREE.Color(0x07080f);
    S.fog = new THREE.Fog(0x07080f, 14, 34);
    const pm = new THREE.PMREMGenerator(this.renderer);
    S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(7.5, 2.6, 7.5);

    // floor + turntable
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x0d0f18, metalness: 0.6, roughness: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    this.table = new THREE.Group(); S.add(this.table);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.7, 0.12, 64), new THREE.MeshStandardMaterial({ color: 0x1b1e2b, metalness: 0.8, roughness: 0.25 }));
    disc.position.y = 0.06; disc.receiveShadow = true; this.table.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.68, 0.05, 8, 96), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; S.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0xff2bd6 }));
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.02; S.add(ring2);

    S.add(new THREE.HemisphereLight(0xbfd4ff, 0x101018, 0.6));
    const key = new THREE.SpotLight(0xffffff, 260, 30, 0.55, 0.5, 1.6);
    key.position.set(4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); S.add(key);
    const rim = new THREE.SpotLight(0x88aaff, 160, 30, 0.6, 0.6, 1.6); rim.position.set(-6, 6, -6); S.add(rim);
    const pink = new THREE.PointLight(0xff2bd6, 30, 20); pink.position.set(-5, 2, 4); S.add(pink);
    const cyan = new THREE.PointLight(0x00e5ff, 30, 20); cyan.position.set(5, 2, -4); S.add(cyan);
    // back wall light strips
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 5, 0.15), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x00e5ff : 0xff2bd6 }));
      strip.position.set(Math.cos(a) * 14, 2.5, Math.sin(a) * 14); S.add(strip);
    }

    this.angle = 0.6; this.auto = true; this.drag = null;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { this.drag = e.clientX; this.auto = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (this.drag !== null) { this.angle += (e.clientX - this.drag) * 0.01; this.drag = e.clientX; } });
    const up = () => { this.drag = null; clearTimeout(this.autoT); this.autoT = setTimeout(() => (this.auto = true), 2500); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

    this.ro = new ResizeObserver(() => this._resize()); this.ro.observe(container); this._resize();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this._frame());
  }

  setCar(carId, color) {
    if (this.car) this.table.remove(this.car);
    this.car = buildCar(carId, color);
    this.car.position.y = 0.12;
    this.table.add(this.car);
    this.drop = 0.6;
  }

  _frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.auto) this.angle += dt * 0.35;
    this.table.rotation.y = this.angle;
    if (this.car && this.drop > 0) { this.drop = Math.max(0, this.drop - dt * 2); this.car.position.y = 0.12 + this.drop * this.drop * 1.5; }
    const t = this.clock.elapsedTime;
    this.camera.position.set(Math.cos(t * 0.1) * 0.6 + 7.2, 2.4 + Math.sin(t * 0.3) * 0.15, 7.2);
    this.camera.lookAt(0, 0.6, 0);
    this.renderer.render(this.scene, this.camera);
  }
  _resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 48 : 34; this.camera.updateProjectionMatrix();
  }
  dispose() { this.renderer.setAnimationLoop(null); this.ro.disconnect(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
