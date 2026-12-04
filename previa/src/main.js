import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import avatarGLB from '../../modelos/nexus-avatar.glb';

// ------------------------------------------------------------ dados
const CLIPS = [
  ['parado', 'Parado'], ['andar', 'Andar'], ['correr', 'Correr'], ['acenar', 'Acenar'],
  ['comemorar', 'Comemorar'], ['dancar', 'Dançar'], ['pensar', 'Pensar'], ['apontar', 'Apontar'],
  ['orgulho', 'Orgulho'], ['triste', 'Triste'],
];
const HATS = [['mago', 'Mago'], ['cowboy', 'Cowboy'], ['bone', 'Boné'], ['cartola', 'Cartola'],
  ['gorro', 'Gorro'], ['coroa', 'Coroa'], ['antena', 'Antena 5G'], ['nenhum', 'Sem chapéu']];
const EYES = [['dois_cilios', 'Dois olhos + cílios'], ['dois_simples', 'Dois olhos'], ['ciclope', 'Um olho']];
const PALETTE = ['#FFCC12', '#E3101B', '#1F6FEB', '#22B07D', '#8B5CF6', '#FF7A1A', '#FF5DA2', '#2B2B33', '#F4F1EA'];
const PRESETS = {
  mago: { nome: 'Mago', chapeu: 'mago', olhos: 'dois_cilios', cores: { corpo: '#FFCC12', chapeu: '#FFCC12', detalhe: '#F28C00', olhos: '#FFF8EC', cilios: '#D9780A' } },
  cowboy: { nome: 'Cowboy', chapeu: 'cowboy', olhos: 'ciclope', cores: { corpo: '#E3101B', chapeu: '#E3101B', detalhe: '#9E0A12', olhos: '#FFF8EC', cilios: '#7A0710' } },
};
const WALK_SPEED = 0.5, RUN_SPEED = 1.2, WORLD_R = 5.2;
const FINISHES = [['vinil', 'Vinil brilhante'], ['fosco', 'Fosco'], ['digital', 'Digital']];
const SHADED = ['corpo', 'chapeu', 'detalhe'];

// ------------------------------------------------------------ acabamentos
// "digital": sombreado em faixas (toon) + brilho de borda + contorno, visual de ilustração digital
const toonRamp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 210, 210, 210, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
function makeToon(color) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      outgoingLight += diffuseColor.rgb * 0.35 * smoothstep(0.62, 0.66, rim) + vec3(0.05) * smoothstep(0.62, 0.66, rim);
      #include <opaque_fragment>`);
  };
  return m;
}
function makeOutline(color) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.32), side: THREE.BackSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(objectNormal) * 0.0075;');
  };
  return m;
}

// ------------------------------------------------------------ cena
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8ff, 14, 30);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

// céu em gradiente
{
  const g = new THREE.SphereGeometry(60, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#7fc3ff') }, bot: { value: new THREE.Color('#fff3d6') } },
    vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top,bot; varying vec3 p; void main(){ float h=clamp(normalize(p).y*1.6+0.15,0.,1.); gl_FragColor=vec4(mix(bot,top,h),1.); }',
  });
  scene.add(new THREE.Mesh(g, m));
}

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 100);
camera.position.set(0, 2.5, 7.0);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.7, 0.9);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 1.6; controls.maxDistance = 16;

scene.add(new THREE.HemisphereLight(0xdff1ff, 0x9cc77a, 1.1));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.0);
sun.position.set(4, 8, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 25 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
scene.add(sun);

// ------------------------------------------------------------ praça
const soft = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const ground = new THREE.Group(); scene.add(ground);
{
  const island = new THREE.Mesh(new THREE.CylinderGeometry(7, 6.6, 0.5, 64), soft('#8fd16a', 0.95));
  island.position.y = -0.25; island.receiveShadow = true; ground.add(island);
  const dirt = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 5.6, 1.2, 64), soft('#c8955c', 1));
  dirt.position.y = -1.1; ground.add(dirt);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.04, 64), soft('#f6e3c0', 0.9));
  plaza.position.y = 0.01; plaza.receiveShadow = true; ground.add(plaza);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.06, 8, 64), soft('#f2b27a', 0.6));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.03; ground.add(ring);
  // caminhos
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 4.4), soft('#f6e3c0', 0.9));
    const a = i * Math.PI / 2 + Math.PI / 4;
    p.position.set(Math.sin(a) * 4.4, 0.01, Math.cos(a) * 4.4); p.rotation.y = a; p.receiveShadow = true; ground.add(p);
  }
  // torre 5G no centro (tema do projeto)
  const tower = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.35, 32), soft('#ffffff', 0.4));
  base.position.y = 0.17; tower.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.9, 16), soft('#f4f1ea', 0.35));
  pole.position.y = 1.2; tower.add(pole);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 16), new THREE.MeshPhysicalMaterial({ color: '#1F6FEB', roughness: 0.2, clearcoat: 1, emissive: '#1F6FEB', emissiveIntensity: 0.25 }));
  ball.position.y = 2.25; tower.add(ball);
  const waves = [];
  for (let k = 0; k < 3; k++) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.35 + k * 0.22, 0.025, 8, 48, Math.PI * 0.55), new THREE.MeshBasicMaterial({ color: '#1F6FEB', transparent: true }));
    w.position.y = 2.25; w.rotation.z = Math.PI / 2 - Math.PI * 0.275; tower.add(w);
    const w2 = w.clone(); w2.material = w.material; w2.rotation.z += Math.PI; tower.add(w2);
    waves.push(w.material);
  }
  tower.userData.waves = waves;
  tower.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  ground.add(tower);
  ground.userData.tower = tower;
  // árvores fofinhas
  const rnd = mulberry(7);
  const leafCols = ['#5cbf5a', '#7fd36b', '#4fae63', '#9adf74'];
  for (let i = 0; i < 30; i++) {
    const a = rnd() * Math.PI * 2, r = 4.6 + rnd() * 1.6;
    if (Math.cos(a) > 0.35) continue; // deixa a frente livre para a câmera
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.6, 10), soft('#9a6a44'));
    trunk.position.y = 0.3; t.add(trunk);
    const s = 0.45 + rnd() * 0.35;
    const lc = leafCols[i % 4];
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(s * (1 - k * 0.2), 24, 16), new THREE.MeshPhysicalMaterial({ color: lc, roughness: 0.55, clearcoat: 0.4 }));
      b.position.set((rnd() - 0.5) * 0.3, 0.6 + s * 0.7 + k * s * 0.55, (rnd() - 0.5) * 0.3); t.add(b);
    }
    t.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    t.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    ground.add(t);
  }
  // flores
  const fcols = ['#ff7aa8', '#ffd23f', '#ffffff', '#8b9cff'];
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, r = 2.7 + rnd() * 3.8;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), soft(fcols[i % 4], 0.6));
    f.position.set(Math.sin(a) * r, 0.05, Math.cos(a) * r); ground.add(f);
  }
  // bancos
  for (const a of [Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
    const b = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.36), soft('#e98a5b', 0.5)); seat.position.y = 0.36; b.add(seat);
    for (const x of [-0.45, 0.45]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.3), soft('#7d5a45')); l.position.set(x, 0.18, 0); b.add(l); }
    b.position.set(Math.sin(a) * 3.2, 0, Math.cos(a) * 3.2); b.rotation.y = a;
    b.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    ground.add(b);
  }
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------ personagens
class Nexus {
  constructor(gltf, preset, pos) {
    this.root = SkeletonUtils.clone(gltf.scene);
    this.group = new THREE.Group();
    this.group.add(this.root);
    this.group.position.copy(pos);
    scene.add(this.group);
    this.mats = {};
    this.parts = {};
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = !o.material.name.match(/olhos|cilios/); o.receiveShadow = false; o.frustumCulled = false;
        const n = o.material.name;
        if (!this.mats[n]) {
          const m = o.material.clone();
          if (n === 'olhos' || n === 'cilios') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
          this.mats[n] = m;
        }
        o.material = this.mats[n];
        o.userData.mat = n;
      }
    });
    // variantes de acabamento
    this.sets = { vinil: {}, fosco: {}, digital: {} };
    this.outlineMats = {};
    for (const n of SHADED) {
      const base = this.mats[n];
      this.sets.vinil[n] = base;
      const f = base.clone(); f.clearcoat = 0.0; f.roughness = 0.7;
      this.sets.fosco[n] = f;
      this.sets.digital[n] = makeToon(base.color);
      this.outlineMats[n] = makeOutline(base.color);
    }
    this.outlines = [];
    const meshes = [];
    this.root.traverse(o => { if (o.isSkinnedMesh && SHADED.includes(o.userData.mat)) meshes.push(o); });
    for (const o of meshes) {
      const h = new THREE.SkinnedMesh(o.geometry, this.outlineMats[o.userData.mat]);
      h.bind(o.skeleton, o.bindMatrix); h.frustumCulled = false; h.visible = false;
      o.add(h); this.outlines.push(h);
    }
    this.finish = 'vinil';
    for (const c of this.root.getObjectByName('Nexus').children) {
      if (c.name.startsWith('olhos_') || c.name.startsWith('chapeu_')) this.parts[c.name] = c;
    }
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (const clip of gltf.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    this.current = null;
    this.play('parado', 0);
    this.target = null; this.state = 'idle'; this.timer = 1 + Math.random() * 2; this.auto = true; this.manualUntil = 0;
    this.heading = Math.random() * Math.PI * 2;
    this.apply(preset);
    // anel de seleção
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false;
    this.group.add(ring); this.ring = ring;
    // etiqueta
    this.label = document.createElement('div'); this.label.className = 'tag'; document.body.appendChild(this.label);
  }
  setFinish(f) {
    this.finish = f; this.preset.acabamento = f;
    this.root.traverse(o => { if (o.isSkinnedMesh && SHADED.includes(o.userData.mat) && !this.outlines.includes(o)) o.material = this.sets[f][o.userData.mat]; });
    for (const h of this.outlines) h.visible = f === 'digital';
  }
  apply(p) {
    this.preset = JSON.parse(JSON.stringify(p));
    this.setFinish(p.acabamento || 'vinil');
    this.setHat(p.chapeu); this.setEyes(p.olhos);
    for (const [k, v] of Object.entries(p.cores)) this.setColor(k, v);
  }
  setHat(h) { this.preset.chapeu = h; for (const [n, o] of Object.entries(this.parts)) if (n.startsWith('chapeu_')) o.visible = n === 'chapeu_' + h; }
  setEyes(e) { this.preset.olhos = e; for (const [n, o] of Object.entries(this.parts)) if (n.startsWith('olhos_')) o.visible = n === 'olhos_' + e; }
  setColor(k, v) {
    this.preset.cores[k] = v;
    if (this.mats[k]) this.mats[k].color.set(v);
    if (this.sets && this.sets.fosco[k]) {
      this.sets.fosco[k].color.set(v); this.sets.digital[k].color.set(v);
      this.outlineMats[k].color.set(v).multiplyScalar(0.32);
    }
  }
  play(name, fade = 0.25, loops = Infinity) {
    const a = this.actions[name];
    if (!a) return;
    if (this.current === a && loops === Infinity) return;
    a.reset(); a.setLoop(THREE.LoopRepeat, loops); a.clampWhenFinished = false; a.enabled = true;
    a.setEffectiveTimeScale(1); a.setEffectiveWeight(1);
    if (this.current && fade > 0) this.current.crossFadeTo(a, fade, false);
    a.play();
    this.current = a; this.currentName = name;
  }
  emote(name, secs) {
    this.state = 'emote'; this.timer = secs; this.target = null; this.play(name);
  }
  goTo(p, run) {
    this.target = p.clone(); this.state = run ? 'run' : 'walk'; this.play(run ? 'correr' : 'andar', 0.2);
  }
  update(dt, t, others) {
    this.mixer.update(dt);
    const pos = this.group.position;
    if (this.state === 'walk' || this.state === 'run') {
      const d = new THREE.Vector3().subVectors(this.target, pos); d.y = 0;
      const dist = d.length();
      if (dist < 0.08) { this.state = 'idle'; this.timer = 1.5 + Math.random() * 3; this.play('parado'); }
      else {
        const want = Math.atan2(d.x, d.z);
        let diff = ((want - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        this.heading += diff * Math.min(1, dt * 7);
        const sp = (this.state === 'run' ? RUN_SPEED : WALK_SPEED) * (Math.abs(diff) > 1.2 ? 0.3 : 1);
        pos.addScaledVector(d.normalize(), Math.min(dist, sp * dt));
        // evita os outros
        for (const o of others) {
          if (o === this) continue;
          const v = new THREE.Vector3().subVectors(pos, o.group.position); v.y = 0;
          const l = v.length();
          if (l < 0.75 && l > 1e-4) pos.addScaledVector(v.normalize(), (0.75 - l) * 0.5);
        }
        const r = Math.hypot(pos.x, pos.z);
        if (r < 0.8) { pos.x *= 0.8 / r; pos.z *= 0.8 / r; }
      }
    } else if (this.state === 'face') {
      const want = this.faceAngle;
      let diff = ((want - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.heading += diff * Math.min(1, dt * 6);
      this.timer -= dt;
      if (this.timer <= 0) { this.state = 'idle'; this.timer = 2 + Math.random() * 2; this.play('parado'); }
    } else {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.state === 'emote') { this.state = 'idle'; this.timer = 1 + Math.random() * 2; this.play('parado'); }
        else if (this.auto && performance.now() > this.manualUntil) this.think(others);
        else this.timer = 1;
      }
    }
    this.group.rotation.y = this.heading;
  }
  think(others) {
    const other = others.find(o => o !== this);
    const r = Math.random();
    if (other && r < 0.22) {
      const v = new THREE.Vector3().subVectors(other.group.position, this.group.position);
      if (v.length() < 2.5) {
        // cumprimenta o amigo
        this.faceAngle = Math.atan2(v.x, v.z); this.state = 'face'; this.timer = 3.6; this.play('acenar');
        if (other.state === 'idle') { other.faceAngle = this.faceAngle + Math.PI; other.state = 'face'; other.timer = 3.6; other.play(Math.random() < 0.5 ? 'acenar' : 'comemorar'); }
        return;
      }
      // vai até o amigo
      const p = other.group.position.clone().add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).setLength(1.0));
      this.goTo(p, v.length() > 4);
      return;
    }
    if (r < 0.42) {
      const pick = ['dancar', 'comemorar', 'pensar', 'orgulho', 'apontar', 'acenar', 'triste'][Math.floor(Math.random() * 7)];
      this.emote(pick, pick === 'pensar' || pick === 'triste' ? 4 : 2.4);
      return;
    }
    const a = Math.random() * Math.PI * 2, rr = 1.2 + Math.random() * (WORLD_R - 1.4);
    const p = new THREE.Vector3(Math.sin(a) * rr, 0, Math.cos(a) * rr);
    this.goTo(p, p.distanceTo(this.group.position) > 4.5 && Math.random() < 0.6);
  }
}

// ------------------------------------------------------------ UI
const ui = document.getElementById('ui');
let chars = [], sel = null;
function el(tag, attrs = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, attrs); for (const k of kids) e.append(k); return e; }
function chipRow(items, active, onPick) {
  const row = el('div', { className: 'chips' });
  for (const [id, label] of items) {
    const b = el('button', { className: 'chip' + (id === active ? ' on' : ''), textContent: label });
    b.onclick = () => { onPick(id); buildUI(); };
    row.append(b);
  }
  return row;
}
function colorRow(key, label) {
  const row = el('div', { className: 'colorrow' });
  row.append(el('span', { textContent: label }));
  const sw = el('div', { className: 'sw' });
  for (const c of PALETTE) {
    const b = el('button', { className: 'dot' + (sel.preset.cores[key].toLowerCase() === c.toLowerCase() ? ' on' : '') });
    b.style.background = c; b.title = c;
    b.onclick = () => { sel.setColor(key, c); if (key === 'corpo' && document.getElementById('link').checked) sel.setColor('chapeu', c); buildUI(); };
    sw.append(b);
  }
  const inp = el('input', { type: 'color', value: sel.preset.cores[key] });
  inp.oninput = () => { sel.setColor(key, inp.value); if (key === 'corpo' && document.getElementById('link').checked) sel.setColor('chapeu', inp.value); };
  inp.onchange = buildUI;
  sw.append(inp);
  row.append(sw);
  return row;
}
let linkColors = true;
function buildUI() {
  ui.innerHTML = '';
  ui.append(el('h1', { innerHTML: 'Nexus <small>mascotes 3D</small>' }));
  const tabs = el('div', { className: 'tabs' });
  for (const c of chars) {
    const b = el('button', { className: 'tab' + (c === sel ? ' on' : ''), textContent: c.preset.nome });
    b.style.setProperty('--c', c.preset.cores.corpo);
    b.onclick = () => select(c); tabs.append(b);
  }
  ui.append(tabs);
  ui.append(el('h2', { textContent: 'Animações' }));
  const anim = el('div', { className: 'chips' });
  for (const [id, label] of CLIPS) {
    const b = el('button', { className: 'chip' + (sel.currentName === id ? ' on' : ''), textContent: label });
    b.onclick = () => { sel.manualUntil = performance.now() + 15000; if (id === 'andar' || id === 'correr') { const a = Math.random() * 6.28; sel.goTo(new THREE.Vector3(Math.sin(a) * 3.5, 0, Math.cos(a) * 3.5), id === 'correr'); } else sel.emote(id, id === 'parado' ? 6 : 5); buildUI(); };
    anim.append(b);
  }
  ui.append(anim);
  ui.append(el('h2', { textContent: 'Chapéu' }));
  ui.append(chipRow(HATS, sel.preset.chapeu, h => sel.setHat(h)));
  ui.append(el('h2', { textContent: 'Olhos' }));
  ui.append(chipRow(EYES, sel.preset.olhos, e => sel.setEyes(e)));
  ui.append(el('h2', { textContent: 'Acabamento' }));
  ui.append(chipRow(FINISHES, sel.finish, f => sel.setFinish(f)));
  ui.append(el('h2', { textContent: 'Cores' }));
  const lk = el('label', { className: 'link' }, el('input', { type: 'checkbox', id: 'link', checked: linkColors, onchange: e => linkColors = e.target.checked }), ' chapéu acompanha o corpo');
  ui.append(lk);
  ui.append(colorRow('corpo', 'Corpo'));
  ui.append(colorRow('chapeu', 'Chapéu'));
  ui.append(colorRow('detalhe', 'Detalhe'));
  ui.append(colorRow('olhos', 'Olhos'));
  ui.append(colorRow('cilios', 'Cílios'));
  const foot = el('div', { className: 'foot' });
  const reset = el('button', { className: 'chip', textContent: 'Restaurar original' });
  reset.onclick = () => { sel.apply(PRESETS[sel.key]); buildUI(); };
  const auto = el('label', { className: 'link' }, el('input', { type: 'checkbox', checked: sel.auto, onchange: e => { sel.auto = e.target.checked; } }), ' passeio automático');
  foot.append(reset, auto);
  ui.append(foot);
  ui.append(el('p', { className: 'hint', textContent: 'Clique num mascote para selecionar; clique no chão para ele ir até lá (duplo clique: correndo). Arraste para girar a câmera.' }));
}
function select(c) { sel = c; for (const o of chars) o.ring.visible = o === c; buildUI(); }

// clique: selecionar / mover
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => downAt = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  mouse.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1);
  ray.setFromCamera(mouse, camera);
  for (const c of chars) {
    const box = new THREE.Box3().setFromCenterAndSize(c.group.position.clone().add(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(0.7, 1.3, 0.7));
    if (ray.ray.intersectsBox(box)) { select(c); return; }
  }
  const p = new THREE.Vector3();
  if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) && Math.hypot(p.x, p.z) < WORLD_R + 0.6) {
    sel.manualUntil = performance.now() + 12000;
    sel.goTo(p, e.detail >= 2 || p.distanceTo(sel.group.position) > 5);
    marker.position.copy(p); marker.userData.t = 1;
  }
});
const marker = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.18, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
marker.rotation.x = -Math.PI / 2; marker.position.y = 0.03; marker.userData.t = 0; scene.add(marker);

// ------------------------------------------------------------ carregar
const loader = new GLTFLoader();
loader.parse(avatarGLB.buffer.slice(avatarGLB.byteOffset, avatarGLB.byteOffset + avatarGLB.byteLength), '', gltf => {
  const a = new Nexus(gltf, PRESETS.mago, new THREE.Vector3(-0.8, 0, 2.6)); a.key = 'mago';
  const b = new Nexus(gltf, PRESETS.cowboy, new THREE.Vector3(0.8, 0, 2.6)); b.key = 'cowboy';
  a.heading = 0.3; b.heading = -0.3;
  chars = [a, b];
  select(a);
  document.getElementById('loading').remove();
  // primeiro momento: os dois acenam para a câmera
  a.emote('acenar', 3); b.emote('acenar', 3);
  const hf = location.hash.match(/acabamento=(\w+)/); if (hf) { for (const c of chars) c.setFinish(hf[1]); buildUI(); }
  const hc = location.hash.match(/cam=([-\d.,]+)/); if (hc) { const v = hc[1].split(',').map(Number); camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); }
}, err => { document.getElementById('loading').textContent = 'Erro: ' + err.message; });

const clock = new THREE.Clock();
let lastUI = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  for (const c of chars) c.update(dt, t, chars);
  const tower = ground.userData.tower;
  tower.userData.waves.forEach((m, k) => m.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(t * 3 - k * 0.9)));
  if (marker.userData.t > 0) { marker.userData.t -= dt * 1.2; marker.material.opacity = marker.userData.t; marker.scale.setScalar(1 + (1 - marker.userData.t)); }
  controls.update();
  renderer.render(scene, camera);
  // etiquetas
  for (const c of chars) {
    const p = c.group.position.clone(); p.y += c.preset.chapeu === 'mago' ? 1.37 : c.preset.chapeu === 'nenhum' ? 1.09 : 1.23;
    p.project(camera);
    c.label.textContent = c.preset.nome;
    c.label.style.transform = `translate(-50%,-100%) translate(${(p.x + 1) / 2 * innerWidth}px,${(1 - p.y) / 2 * innerHeight}px)`;
    c.label.style.setProperty('--c', c.preset.cores.corpo);
    c.label.classList.toggle('on', c === sel);
  }
  if (sel && t - lastUI > 0.5) { lastUI = t; for (const b of ui.querySelectorAll('.chips')[0]?.children || []) b.classList.toggle('on', b.textContent === (CLIPS.find(c => c[0] === sel.currentName) || [])[1]); }
  requestAnimationFrame(tick);
}
tick();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
