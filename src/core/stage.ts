import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type CameraView = 'full' | 'upper' | 'face';

interface ViewPreset {
  targetY: number;
  distance: number;
  elevation: number;
  theta: number;
}

const VIEWS: Record<CameraView, ViewPreset> = {
  full: { targetY: 0.9, distance: 4.45, elevation: 0.065, theta: 0.14 },
  upper: { targetY: 1.22, distance: 2.15, elevation: 0.06, theta: 0.1 },
  face: { targetY: 1.545, distance: 0.88, elevation: 0.025, theta: 0.07 },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function makeHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(256, 256, 10, 256, 256, 256);
  g.addColorStop(0, 'rgba(122, 86, 48, 0.5)');
  g.addColorStop(0.3, 'rgba(82, 58, 34, 0.25)');
  g.addColorStop(0.62, 'rgba(32, 24, 16, 0.09)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const b = document.createElement('canvas');
  b.width = S;
  b.height = S;
  const bctx = b.getContext('2d')!;
  const bimg = bctx.createImageData(S, S);
  let seed = 9173;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      // Tile-friendly, multi-octave value noise.
      const nx = x / S;
      const ny = y / S;
      const n1 = Math.sin(nx * Math.PI * 2 * 3 + Math.sin(ny * Math.PI * 2 * 2) * 1.3);
      const n2 = Math.sin(ny * Math.PI * 2 * 5 + Math.cos(nx * Math.PI * 2 * 4) * 1.7);
      const grain = (rnd() - 0.5) * 38 + n1 * 8 + n2 * 7;
      const v = clamp(84 + grain, 20, 190);
      img.data[i] = v + 11;
      img.data[i + 1] = v + 5;
      img.data[i + 2] = v - 4;
      img.data[i + 3] = 255;
      const bv = clamp(128 + grain * 1.3, 0, 255);
      bimg.data[i] = bv;
      bimg.data[i + 1] = bv;
      bimg.data[i + 2] = bv;
      bimg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  // Mottled soot and fine cracks.
  for (let k = 0; k < 34; k++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 20 + rnd() * 60;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() > 0.45;
    gr.addColorStop(0, dark ? 'rgba(18,15,12,.2)' : 'rgba(206,188,154,.1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.strokeStyle = 'rgba(15,13,11,.4)';
  for (let k = 0; k < 14; k++) {
    let x = rnd() * S;
    let y = rnd() * S;
    ctx.lineWidth = 0.7 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rnd() - 0.5) * 34;
      y += 10 + rnd() * 24;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);
  return { map, bump };
}

/** Three.js stage: bronze-age dark studio, stone dais, studio lights, orbit camera. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly viewport: HTMLElement;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly halo: THREE.Mesh;
  private readonly modelHost: THREE.Group;
  private dust!: THREE.Points;
  private raf = 0;
  private resizeObserver: ResizeObserver;
  private view: CameraView = 'full';
  private target = new THREE.Vector3(0, 0.92, 0);
  private theta = 0.14;
  private elevation = 0.07;
  private distance = 4.45;
  private goalTheta = 0.14;
  private goalElevation = 0.07;
  private goalDistance = 4.45;
  private goalTargetY = 0.9;
  private autoRotate = false;
  private shadowDirty = true;
  private elapsed = 0;
  private lastNow = performance.now();
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchStart = 0;
  private pinchDistance = 0;
  onCameraSettled?: () => void;

  constructor(viewport: HTMLElement) {
    this.viewport = viewport;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.id = 'stage-canvas';
    this.renderer.domElement.setAttribute('aria-label', '可拖拽旋转的三维角色预览');
    this.renderer.domElement.tabIndex = 0;
    viewport.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080808');
    this.scene.fog = new THREE.FogExp2(0x070707, 0.05);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.42;
    this.disposables.push(envRT, pmrem);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);

    this.modelHost = new THREE.Group();
    this.modelHost.name = 'model-host';
    this.scene.add(this.modelHost);

    // Backdrop halo always faces the lens, sitting behind the character.
    const haloTex = makeHaloTexture();
    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.halo.renderOrder = -10;
    this.halo.frustumCulled = false;
    this.scene.add(this.halo);
    this.disposables.push(haloTex, this.halo.geometry, this.halo.material as THREE.Material);

    this.buildLights();
    this.buildDais();
    this.buildDust();

    this.attachPointerControls();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(viewport);
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xfff1d8, 0x17181c, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe2bd, 3.3);
    key.position.set(2.1, 3.6, 3.1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -1.6;
    key.shadow.camera.right = 1.6;
    key.shadow.camera.top = 2.5;
    key.shadow.camera.bottom = -0.4;
    key.shadow.camera.near = 0.4;
    key.shadow.camera.far = 12;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 3;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x9fb9df, 2.5);
    rim.position.set(-2.4, 2.7, -2.6);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight(0xffcfb0, 0.85);
    fill.position.set(-1.6, 0.8, 2.8);
    this.scene.add(fill);

    const kicker = new THREE.PointLight(0xffb766, 9, 6, 2);
    kicker.position.set(0.1, 0.5, -1.8);
    this.scene.add(kicker);
  }

  private buildDais(): void {
    const { map, bump } = makeStoneTextures();
    this.disposables.push(map, bump);
    const stone = new THREE.MeshStandardMaterial({
      map,
      bumpMap: bump,
      bumpScale: 1.5,
      color: 0x9b9387,
      roughness: 0.91,
      metalness: 0.03,
    });
    const stoneDark = stone.clone();
    stoneDark.color = new THREE.Color(0x6e685f);
    this.disposables.push(stone, stoneDark);

    const tiers: Array<[number, number, number, THREE.Material]> = [
      [0.61, 0.10, -0.05, stone],
      [0.76, 0.085, -0.1425, stoneDark],
      [0.93, 0.13, -0.25, stoneDark],
    ];
    for (const [radius, height, y, mat] of tiers) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.018, height, 72, 1), mat);
      disc.position.y = y;
      disc.castShadow = true;
      disc.receiveShadow = true;
      this.scene.add(disc);
      this.disposables.push(disc.geometry);
    }

    const bronze = new THREE.MeshStandardMaterial({ color: 0x9c7a44, metalness: 0.88, roughness: 0.38 });
    const darkBronze = new THREE.MeshStandardMaterial({ color: 0x4a3b27, metalness: 0.8, roughness: 0.52 });
    this.disposables.push(bronze, darkBronze);
    const rings: Array<[number, number, THREE.Material]> = [
      [0.598, 0.014, bronze],
      [0.575, 0.007, darkBronze],
      [0.53, 0.01, bronze],
      [0.508, 0.005, darkBronze],
    ];
    for (const [r, tube, mat] of rings) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 96), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.002;
      this.scene.add(ring);
      this.disposables.push(ring.geometry);
    }
    // Engraved bronze studs and cardinal markers.
    const studGeo = new THREE.SphereGeometry(0.012, 12, 8);
    this.disposables.push(studGeo);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const stud = new THREE.Mesh(studGeo, i % 7 === 0 ? bronze : darkBronze);
      stud.position.set(Math.sin(a) * 0.553, 0.006, Math.cos(a) * 0.553);
      stud.scale.y = 0.45;
      this.scene.add(stud);
    }
    // A few inlaid radial rune bars around the edge of the inner disc.
    const barGeo = new THREE.BoxGeometry(0.008, 0.004, 0.042);
    this.disposables.push(barGeo);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const bar = new THREE.Mesh(barGeo, darkBronze);
      bar.position.set(Math.sin(a) * 0.485, 0.004, Math.cos(a) * 0.485);
      bar.rotation.y = a;
      this.scene.add(bar);
    }
    // Ground plane for soft contact shadow; fades into black under fog.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(9, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.317;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.disposables.push(ground.geometry, ground.material);
  }

  private buildDust(): void {
    const N = 70;
    const pos = new Float32Array(N * 3);
    let seed = 4219;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < N; i++) {
      const r = 0.6 + rnd() * 1.6;
      const a = rnd() * Math.PI * 2;
      pos[i * 3] = Math.sin(a) * r;
      pos[i * 3 + 1] = 0.15 + rnd() * 2.1;
      pos[i * 3 + 2] = Math.cos(a) * r - 0.25;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe8c386,
      size: 0.011,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.name = 'dust';
    this.scene.add(this.dust);
    this.disposables.push(geo, mat);
  }

  setCharacter(root: THREE.Group | null): void {
    if (root) this.modelHost.add(root);
  }

  markShadowDirty(): void {
    this.shadowDirty = true;
  }

  resize(): void {
    const w = Math.max(1, this.viewport.clientWidth);
    const h = Math.max(1, this.viewport.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setView(view: CameraView, immediate = false): void {
    const p = VIEWS[view];
    this.view = view;
    this.goalTargetY = p.targetY;
    this.goalDistance = p.distance;
    this.goalElevation = p.elevation;
    const current = this.goalTheta;
    const wrapped = view === 'full' ? 0.14 : p.theta;
    this.goalTheta = view === 'full' ? 0.14 : wrapped;
    if (immediate) {
      this.goalTheta = wrapped;
      this.theta = wrapped;
      this.goalTargetY = p.targetY;
      this.target.y = p.targetY;
      this.goalDistance = p.distance;
      this.distance = p.distance;
      this.goalElevation = p.elevation;
      this.elevation = p.elevation;
    }
    void current;
  }

  getView(): CameraView {
    return this.view;
  }

  zoomBy(factor: number): void {
    this.goalDistance = clamp(this.goalDistance * factor, 0.55, 5.6);
    this.goalElevation = clamp(this.goalElevation, -0.16, 0.6);
  }

  rotateBy(deltaRadians: number): void {
    this.goalTheta += deltaRadians;
  }

  panBy(deltaY: number): void {
    const limits: Record<CameraView, [number, number]> = { full: [0.25, 1.45], upper: [0.85, 1.55], face: [1.38, 1.68] };
    const [lo, hi] = limits[this.view];
    this.goalTargetY = clamp(this.goalTargetY + deltaY, lo, hi);
  }

  setAutoRotate(on: boolean): void {
    this.autoRotate = on;
  }

  get autoRotating(): boolean {
    return this.autoRotate;
  }

  get isFaceView(): boolean {
    return this.view === 'face';
  }

  async capturePortrait(width = 1000, height = 1250): Promise<string> {
    const saved = {
      w: this.viewport.clientWidth,
      h: this.viewport.clientHeight,
      aspect: this.camera.aspect,
      pos: this.camera.position.clone(),
      quat: this.camera.quaternion.clone(),
      target: this.target.clone(),
      theta: this.theta,
      elev: this.elevation,
      dist: this.distance,
      ratio: this.renderer.getPixelRatio(),
      size: this.renderer.getSize(new THREE.Vector2()),
    };
    const prevAuto = this.autoRotate;
    this.autoRotate = false;
    const cx = Math.sin(0.18) * 4.12;
    const cz = Math.cos(0.18) * 4.12;
    this.camera.aspect = width / height;
    this.camera.position.set(cx, 0.98 + 0.07 * 4.12, cz);
    this.camera.lookAt(0, 0.9, 0);
    this.camera.updateProjectionMatrix();
    this.placeHalo();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);

    // Compose against a 2D canvas for vignette + caption (keeps WebGL buffer clean).
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#12100e');
    g.addColorStop(0.55, '#0a0908');
    g.addColorStop(1, '#060606');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(this.renderer.domElement, 0, 0, width, height);
    // Subtle top + bottom letterbox shading.
    const top = ctx.createLinearGradient(0, 0, 0, 140);
    top.addColorStop(0, 'rgba(0,0,0,.5)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, width, 140);
    const bot = ctx.createLinearGradient(0, height - 190, 0, height);
    bot.addColorStop(0, 'rgba(0,0,0,0)');
    bot.addColorStop(1, 'rgba(0,0,0,.82)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, height - 190, width, 190);

    this.camera.aspect = saved.aspect;
    this.camera.position.copy(saved.pos);
    this.camera.quaternion.copy(saved.quat);
    this.target.copy(saved.target);
    this.theta = saved.theta;
    this.elevation = saved.elev;
    this.distance = saved.dist;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(saved.ratio);
    this.renderer.setSize(saved.w, saved.h, false);
    this.renderer.render(this.scene, this.camera);
    this.autoRotate = prevAuto;
    void saved.size;
    return out.toDataURL('image/png');
  }

  private attachPointerControls(): void {
    const el = this.renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        this.pinchDistance = this.goalDistance;
      }
      el.classList.add('grabbing');
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchStart > 0) {
          this.goalDistance = clamp(this.pinchDistance * (this.pinchStart / Math.max(d, 1)), 0.55, 5.6);
        }
      } else {
        if (e.buttons === 0) return;
        if (e.shiftKey) {
          this.panBy(dy * 0.0018);
        } else {
          this.goalTheta -= dx * 0.0075;
          this.goalElevation = clamp(this.goalElevation + dy * 0.004, -0.16, 0.6);
        }
      }
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) el.classList.remove('grabbing');
      void e;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(clamp(e.deltaY, -180, 180) * 0.0012);
      this.zoomBy(factor);
    }, { passive: false });
    el.addEventListener('dblclick', () => this.setView('full'));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { this.rotateBy(-0.16); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { this.rotateBy(0.16); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { this.zoomBy(0.9); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { this.zoomBy(1.1); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { this.zoomBy(0.88); e.preventDefault(); }
      else if (e.key === '-') { this.zoomBy(1.14); e.preventDefault(); }
      else if (e.key === 'Home' || e.key === '0') { this.setView('full'); e.preventDefault(); }
    });
  }

  private placeHalo(): void {
    const dir = this.camera.position.clone().sub(this.target).normalize();
    const focus = new THREE.Vector3(0, 1.25, 0);
    this.halo.position.copy(focus).addScaledVector(dir, 3.2);
    this.halo.quaternion.copy(this.camera.quaternion);
    const scale = clamp(this.distance / 4.45, 0.8, 1.3);
    this.halo.scale.setScalar(scale);
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.lastNow) / 1000);
    this.lastNow = now;
    this.elapsed += dt;
    if (this.autoRotate) {
      this.goalTheta += dt * 0.24;
    }
    const k = 1 - Math.exp(-dt * (this.autoRotate ? 4.2 : 12));
    this.theta += (this.goalTheta - this.theta) * k;
    this.elevation += (this.goalElevation - this.elevation) * k;
    this.distance += (this.goalDistance - this.distance) * k;
    this.target.y += (this.goalTargetY - this.target.y) * k;

    const ce = Math.cos(this.elevation);
    this.camera.position.set(
      this.target.x + this.distance * Math.sin(this.theta) * ce,
      this.target.y + this.distance * Math.sin(this.elevation),
      this.target.z + this.distance * Math.cos(this.theta) * ce,
    );
    this.camera.lookAt(this.target);
    this.placeHalo();
    // Dust drifts slowly; cheap to animate.
    this.dust.rotation.y = Math.sin(this.elapsed * 0.08) * 0.18;
    this.dust.position.y = Math.sin(this.elapsed * 0.21) * 0.035;
    this.renderer.render(this.scene, this.camera);
    if (this.shadowDirty) {
      this.shadowDirty = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
