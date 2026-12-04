// Miniaplicativo "Giro": mascote girando com trocas aleatórias de chapéu, olhos, cores e animação.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import avatarGLB from '../../modelos/nexus-avatar.glb';

const HATS = ['mago', 'cowboy', 'bone', 'cartola', 'gorro', 'coroa', 'antena', 'nenhum'];
const HAT_NAMES = { mago: 'Mago', cowboy: 'Cowboy', bone: 'Boné', cartola: 'Cartola', gorro: 'Gorro', coroa: 'Coroa', antena: 'Antena 5G', nenhum: 'Sem chapéu' };
const EYES = ['dois_cilios', 'dois_simples', 'ciclope'];
const CLIPS = ['parado', 'andar', 'correr', 'acenar', 'comemorar', 'dancar', 'pensar', 'apontar', 'orgulho'];
const CLIP_NAMES = { parado: 'Parado', andar: 'Andar', correr: 'Correr', acenar: 'Acenar', comemorar: 'Comemorar', dancar: 'Dançar', pensar: 'Pensar', apontar: 'Apontar', orgulho: 'Orgulho', triste: 'Triste' };
const PALETTE = ['#FFCC12', '#E3101B', '#1F6FEB', '#22B07D', '#8B5CF6', '#FF7A1A', '#FF5DA2', '#2B2B33', '#F4F1EA', '#5ED3F3', '#A3E635', '#14B8A6'];
const SHADED = ['corpo', 'chapeu', 'detalhe'];

// ------------------------------------------------------------ estado (controlado pelo painel)
const st = {
  rpm: 19.4,          // voltas por minuto (10 voltas em 31 s ≈ 19,4)
  sentido: 1,
  girando: true,
  intervalo: 3.0,     // segundos entre trocas
  trocando: true,
  trocar: { chapeu: true, olhos: true, cores: true, animacao: true },
  corUnica: true,     // chapéu da mesma cor do corpo
  acabamento: 'digital',
  fundo: '#ffffff',
  legenda: false,
  altura: 0.12,       // elevação da câmera (rad)
};

const clock = new THREE.Clock();
let nextSwap = st.intervalo;

// ------------------------------------------------------------ cena
const W = () => innerWidth, H = () => innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(W(), H());
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(st.fundo);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const hemi = new THREE.HemisphereLight(0xffffff, 0xdde6ee, 1.4); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(0.8, 6, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 12 });
sun.shadow.radius = 6; sun.shadow.bias = -0.0005; scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.13 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, W() / H(), 0.05, 50);

// ------------------------------------------------------------ materiais
const ramp = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 210, 210, 210, 255, 255, 255, 255, 255]), 3, 1);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
function toon(c) {
  const m = new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      outgoingLight += diffuseColor.rgb * 0.35 * smoothstep(0.62, 0.66, rim) + vec3(0.05) * smoothstep(0.62, 0.66, rim);
      #include <opaque_fragment>`);
  };
  return m;
}
function outline(c) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.32), side: THREE.BackSide });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(objectNormal) * 0.0075;'); };
  return m;
}

// ------------------------------------------------------------ personagem
let root, nexus, hatBone, mixer, actions = {}, cur = null, curClip = '';
const sets = { vinil: {}, fosco: {}, digital: {} }, outs = {}, flat = {}, hulls = [];
const look = { chapeu: 'mago', olhos: 'dois_cilios', cores: { corpo: '#FFCC12', chapeu: '#FFCC12', detalhe: '#F28C00', cilios: '#D9780A', olhos: '#FFF8EC' } };
const colAnim = { from: {}, to: {}, t: 1 };
let swapT = -9;

new GLTFLoader().parse(avatarGLB.buffer.slice(avatarGLB.byteOffset, avatarGLB.byteOffset + avatarGLB.byteLength), '', g => {
  root = g.scene; scene.add(root);
  nexus = root.getObjectByName('Nexus'); hatBone = root.getObjectByName('chapeu');
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const o of meshes) {
    o.frustumCulled = false; const n = o.material.name; o.userData.mat = n;
    if (SHADED.includes(n)) {
      if (!sets.vinil[n]) {
        sets.vinil[n] = o.material.clone();
        const f = o.material.clone(); f.clearcoat = 0; f.roughness = 0.7; sets.fosco[n] = f;
        sets.digital[n] = toon(o.material.color.clone());
        outs[n] = outline(o.material.color);
      }
      o.castShadow = true;
      const h = new THREE.SkinnedMesh(o.geometry, outs[n]); h.bind(o.skeleton, o.bindMatrix); h.frustumCulled = false; o.add(h); hulls.push(h);
    } else {
      if (!flat[n]) { flat[n] = o.material.clone(); flat[n].polygonOffset = true; flat[n].polygonOffsetFactor = -2; flat[n].polygonOffsetUnits = -2; }
      o.material = flat[n];
    }
  }
  mixer = new THREE.AnimationMixer(root);
  for (const a of g.animations) actions[a.name] = mixer.clipAction(a);
  setFinish(st.acabamento);
  for (const [k, v] of Object.entries(look.cores)) setCol(k, v);
  applyLook(); play('acenar');
  document.getElementById('loading').remove();
});

function setFinish(f) {
  st.acabamento = f;
  root.traverse(o => { if (o.isSkinnedMesh && SHADED.includes(o.userData.mat) && !hulls.includes(o)) o.material = sets[f][o.userData.mat]; });
  for (const h of hulls) h.visible = f === 'digital';
}
function setCol(k, c) {
  const col = new THREE.Color(c);
  if (sets.vinil[k]) { for (const f of ['vinil', 'fosco', 'digital']) sets[f][k].color.copy(col); outs[k].color.copy(col).multiplyScalar(0.32); }
  if (flat[k]) flat[k].color.copy(col);
}
function applyLook() {
  for (const c of nexus.children) {
    if (c.name.startsWith('chapeu_')) c.visible = c.name === 'chapeu_' + look.chapeu;
    if (c.name.startsWith('olhos_')) c.visible = c.name === 'olhos_' + look.olhos;
  }
}
function play(name) {
  const a = actions[name]; if (!a || a === cur) return;
  a.reset().play(); if (cur) cur.crossFadeTo(a, 0.35, false); cur = a; curClip = name;
}

const pick = (arr, not) => { let v; do { v = arr[Math.floor(Math.random() * arr.length)]; } while (arr.length > 1 && v === not); return v; };
const shade = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();
function randomize(force = false) {
  const tr = st.trocar;
  if (tr.chapeu || force) { look.chapeu = pick(HATS, look.chapeu); swapT = clock.elapsedTime; }
  if (tr.olhos || force) look.olhos = pick(EYES, look.olhos);
  applyLook();
  if (tr.cores || force) {
    const corpo = pick(PALETTE, look.cores.corpo);
    const chapeu = st.corUnica ? corpo : pick(PALETTE, corpo);
    let detalhe = pick(PALETTE, chapeu); if (detalhe === corpo) detalhe = shade(chapeu, 0.6);
    const to = { corpo, chapeu, detalhe, cilios: shade(corpo, 0.55) };
    colAnim.from = { ...look.cores }; colAnim.to = to; colAnim.t = 0;
    Object.assign(look.cores, to);
  }
  if (tr.animacao || force) play(pick(CLIPS, curClip));
  updateCaption();
}

// ------------------------------------------------------------ painel
const $ = id => document.getElementById(id);
function bindRange(id, key, fmt, onSet) {
  const el = $(id), out = $(id + '-v');
  const upd = () => { st[key] = +el.value; out.textContent = fmt(st[key]); onSet && onSet(); };
  el.value = st[key]; el.oninput = upd; upd();
}
bindRange('rpm', 'rpm', v => v === 0 ? 'parado' : `${v.toFixed(1)} voltas/min · 1 volta a cada ${(60 / v).toFixed(1)} s`);
bindRange('intervalo', 'intervalo', v => `troca a cada ${v.toFixed(1)} s`, () => { nextSwap = Math.min(nextSwap, clock.elapsedTime + st.intervalo); });
bindRange('altura', 'altura', v => `${Math.round(v * 180 / Math.PI)}°`);
$('sentido').onclick = () => { st.sentido *= -1; $('sentido').textContent = st.sentido > 0 ? '↻ horário' : '↺ anti-horário'; };
$('girar').onclick = () => { st.girando = !st.girando; $('girar').textContent = st.girando ? '⏸ Pausar giro' : '▶ Girar'; };
$('trocar').onclick = () => { st.trocando = !st.trocando; $('trocar').textContent = st.trocando ? '⏸ Pausar trocas' : '▶ Retomar trocas'; nextSwap = clock.elapsedTime + st.intervalo; };
$('agora').onclick = () => { randomize(); nextSwap = clock.elapsedTime + st.intervalo; };
for (const k of Object.keys(st.trocar)) { const c = $('t-' + k); c.checked = st.trocar[k]; c.onchange = () => st.trocar[k] = c.checked; }
$('corUnica').checked = st.corUnica; $('corUnica').onchange = e => st.corUnica = e.target.checked;
$('legenda').checked = st.legenda; $('legenda').onchange = e => { st.legenda = e.target.checked; updateCaption(); };
for (const b of document.querySelectorAll('[data-acab]')) b.onclick = () => { setFinish(b.dataset.acab); for (const x of document.querySelectorAll('[data-acab]')) x.classList.toggle('on', x === b); };
$('fundo').value = st.fundo; $('fundo').oninput = e => { st.fundo = e.target.value; scene.background.set(st.fundo); document.body.style.background = st.fundo; };
$('esconder').onclick = () => document.body.classList.toggle('limpo');
addEventListener('keydown', e => { if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('limpo'); if (e.key === ' ') { e.preventDefault(); $('agora').click(); } });

function updateCaption() {
  const c = $('caption');
  c.style.display = st.legenda ? '' : 'none';
  c.innerHTML = `<b>${HAT_NAMES[look.chapeu]}</b><span>${CLIP_NAMES[curClip] || ''}</span>`;
}

// gravação de vídeo do palco (MP4 quando o navegador permite, senão WebM)
let rec = null;
$('gravar').onclick = () => {
  if (rec) { rec.stop(); return; }
  const stream = renderer.domElement.captureStream(30);
  const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const chunks = []; rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = () => {
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks, { type })); a.download = `nexus-giro.${ext}`; a.click();
    rec = null; $('gravar').textContent = '● Gravar vídeo'; $('gravar').classList.remove('rec');
  };
  rec.start(); $('gravar').textContent = '■ Parar e baixar'; $('gravar').classList.add('rec');
};

// ------------------------------------------------------------ laço
let az = -0.35;
function resize() { renderer.setSize(W(), H()); cam.aspect = W() / H(); cam.updateProjectionMatrix(); }
addEventListener('resize', resize);
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  if (!root) return;
  if (st.trocando && t >= nextSwap) { randomize(); nextSwap = t + st.intervalo; }
  if (colAnim.t < 1) {
    colAnim.t = Math.min(1, colAnim.t + dt / 0.35);
    for (const k in colAnim.to) setCol(k, new THREE.Color(colAnim.from[k]).lerp(new THREE.Color(colAnim.to[k]), colAnim.t));
  }
  mixer.update(dt);
  const ds = t - swapT;
  hatBone.scale.setScalar(ds >= 0 && ds < 0.6 ? 1 + 0.45 * Math.exp(-ds * 7) * Math.sin(ds * 22) - 0.45 * Math.exp(-ds * 30) : 1);
  if (st.girando) az += st.sentido * st.rpm / 60 * Math.PI * 2 * dt;
  const el = st.altura, d = 4.0 * Math.max(1, 1.1 * H() / W());
  cam.position.set(Math.sin(az) * Math.cos(el) * d, 0.5 + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
  cam.lookAt(0, 0.5, 0);
  renderer.render(scene, cam);
}
resize(); updateCaption(); tick();
