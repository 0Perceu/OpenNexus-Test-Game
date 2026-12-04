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
  arrastar: true,    // girar com mouse/toque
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

const onModel = g => {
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
  buildLeft();
};
// arquivo único: o GLB vem embutido (Uint8Array); versão publicável: vem como URL
if (typeof avatarGLB === 'string') new GLTFLoader().load(avatarGLB, onModel);
else new GLTFLoader().parse(avatarGLB.buffer.slice(avatarGLB.byteOffset, avatarGLB.byteOffset + avatarGLB.byteLength), '', onModel);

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
  updateCaption(); syncLeft();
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

// ------------------------------------------------------------ painel esquerdo: personalização manual
const EYE_NAMES = { dois_cilios: 'Dois + cílios', dois_simples: 'Dois olhos', ciclope: 'Um olho' };
const COLOR_KEYS = [['corpo', 'Corpo'], ['chapeu', 'Chapéu'], ['detalhe', 'Detalhe'], ['olhos', 'Olhos'], ['cilios', 'Cílios']];
const PRESETS = {
  mago: { chapeu: 'mago', olhos: 'dois_cilios', cores: { corpo: '#FFCC12', chapeu: '#FFCC12', detalhe: '#F28C00', olhos: '#FFF8EC', cilios: '#D9780A' } },
  cowboy: { chapeu: 'cowboy', olhos: 'ciclope', cores: { corpo: '#E3101B', chapeu: '#E3101B', detalhe: '#9E0A12', olhos: '#FFF8EC', cilios: '#7A0710' } },
};
function manual() {
  // uma escolha manual pausa as trocas automáticas, para não desfazer o que foi escolhido
  if (st.trocando) { st.trocando = false; $('trocar').textContent = '▶ Retomar trocas'; }
}
function chips(items, active, onPick) {
  const row = document.createElement('div'); row.className = 'row';
  for (const [id, label] of items) {
    const b = document.createElement('button'); b.textContent = label; b.dataset.id = id;
    b.onclick = () => { manual(); onPick(id); updateCaption(); syncLeft(); };
    row.append(b);
  }
  return row;
}
function setColorManual(k, c) {
  manual(); colAnim.t = 1; look.cores[k] = c; setCol(k, c);
  if (k === 'corpo' && st.corUnica) { look.cores.chapeu = c; setCol('chapeu', c); }
}
const groups = {};
function syncLeft() {
  if (!groups.chapeu) return;
  const act = { chapeu: look.chapeu, olhos: look.olhos, anim: curClip };
  for (const [g, row] of Object.entries(groups)) for (const b of row.children) b.classList.toggle('on', b.dataset.id === act[g]);
  for (const row of document.querySelectorAll('#esq .cor')) {
    const k = row.dataset.k, v = look.cores[k].toLowerCase();
    for (const d of row.querySelectorAll('.dot')) d.classList.toggle('on', d.title.toLowerCase() === v);
    const inp = row.querySelector('input'); if (document.activeElement !== inp) inp.value = look.cores[k];
  }
}
function buildLeft() {
  const L = $('esq'); if (!L || !root || groups.chapeu) return;
  L.innerHTML = '<h1>Personalizar</h1>';
  const h2 = t => { const e = document.createElement('h2'); e.textContent = t; L.append(e); };
  h2('Modelo base');
  L.append(chips([['mago', 'Mago'], ['cowboy', 'Cowboy']], null, p => {
    const P = PRESETS[p]; look.chapeu = P.chapeu; look.olhos = P.olhos; applyLook(); swapT = clock.elapsedTime;
    colAnim.from = { ...look.cores }; colAnim.to = { ...P.cores }; colAnim.t = 0; Object.assign(look.cores, P.cores);
  }));
  h2('Chapéu');
  L.append(groups.chapeu = chips(HATS.map(h => [h, HAT_NAMES[h]]), look.chapeu, h => { look.chapeu = h; applyLook(); swapT = clock.elapsedTime; }));
  h2('Olhos');
  L.append(groups.olhos = chips(EYES.map(e => [e, EYE_NAMES[e]]), look.olhos, e => { look.olhos = e; applyLook(); }));
  h2('Animação');
  L.append(groups.anim = chips(CLIPS.concat('triste').map(c => [c, CLIP_NAMES[c]]), curClip, c => play(c)));
  h2('Cores');
  for (const [k, label] of COLOR_KEYS) {
    const row = document.createElement('div'); row.className = 'cor'; row.dataset.k = k;
    const sp = document.createElement('span'); sp.textContent = label; row.append(sp);
    const sw = document.createElement('div'); sw.className = 'sw';
    for (const c of PALETTE) {
      const b = document.createElement('button'); b.className = 'dot' + (look.cores[k].toLowerCase() === c.toLowerCase() ? ' on' : '');
      b.style.background = c; b.title = c; b.onclick = () => { setColorManual(k, c); syncLeft(); };
      sw.append(b);
    }
    const inp = document.createElement('input'); inp.type = 'color'; inp.value = look.cores[k];
    inp.oninput = () => { setColorManual(k, inp.value); syncLeft(); };
    sw.append(inp); row.append(sw); L.append(row);
  }
  const p = document.createElement('p'); p.className = 'hint';
  p.textContent = 'Escolher algo aqui pausa as trocas automáticas. Use "Retomar trocas" no painel da direita para voltar ao sorteio.';
  L.append(p);
  syncLeft();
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
// ------------------------------------------------------------ arrastar para girar (mouse e toque) + zoom
const drag = { on: false, x: 0, y: 0, vel: 0, el: 0, lastT: 0, pts: new Map(), pinch: 0 };
let zoom = 1;
const cv = renderer.domElement;
cv.style.touchAction = 'none';
cv.addEventListener('pointerdown', e => {
  if (!st.arrastar) return;
  cv.setPointerCapture(e.pointerId);
  drag.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag.pts.size === 2) { const [a, b] = [...drag.pts.values()]; drag.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  drag.on = true; drag.x = e.clientX; drag.y = e.clientY; drag.vel = 0; drag.lastT = performance.now();
  cv.style.cursor = 'grabbing';
});
cv.addEventListener('pointermove', e => {
  if (!drag.on || !drag.pts.has(e.pointerId)) return;
  drag.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag.pts.size === 2) {
    const [a, b] = [...drag.pts.values()]; const dd = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (drag.pinch) zoom = Math.min(1.8, Math.max(0.55, zoom * drag.pinch / dd)); drag.pinch = dd; return;
  }
  const now = performance.now(), dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const k = 2 * Math.PI / Math.max(500, W() * 0.9);   // arrastar ~a largura da tela = uma volta
  az -= dx * k;
  drag.el = Math.min(0.75, Math.max(-0.25, drag.el + dy * k * 0.6));
  const dtm = Math.max(1, now - drag.lastT) / 1000;
  drag.vel = drag.vel * 0.6 + (-dx * k / dtm) * 0.4;
  drag.x = e.clientX; drag.y = e.clientY; drag.lastT = now;
});
const endDrag = e => {
  drag.pts.delete(e.pointerId);
  if (drag.pts.size) return;
  if (performance.now() - drag.lastT > 90) drag.vel = 0;  // parou antes de soltar: sem inércia
  drag.vel = Math.max(-25, Math.min(25, drag.vel));
  drag.on = false; drag.pinch = 0; cv.style.cursor = st.arrastar ? 'grab' : '';
};
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('wheel', e => { if (!st.arrastar) return; e.preventDefault(); zoom = Math.min(1.8, Math.max(0.55, zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
cv.addEventListener('dblclick', () => { zoom = 1; drag.el = 0; });

// ------------------------------------------------------------ celular: gavetas
function gaveta(id) {
  const el = $(id), aberta = el.classList.contains('aberto');
  for (const x of ['esq', 'painel']) $(x).classList.remove('aberto');
  for (const b of document.querySelectorAll('#barra [data-g]')) b.classList.toggle('on', !aberta && b.dataset.g === id);
  if (!aberta) el.classList.add('aberto');
  document.body.classList.toggle('gaveta', !aberta);
}
for (const b of document.querySelectorAll('#barra [data-g]')) b.onclick = () => gaveta(b.dataset.g);
$('sortear').onclick = () => $('agora').click();
$('arrastar').checked = true; $('arrastar').onchange = e => { st.arrastar = e.target.checked; cv.style.cursor = st.arrastar ? 'grab' : ''; };
cv.style.cursor = 'grab';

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
  // giro: automático, exceto enquanto o usuário arrasta; ao soltar, a inércia se dissipa
  if (drag.on) { /* ângulo controlado pelo ponteiro */ }
  else if (Math.abs(drag.vel) > 0.02) { az += drag.vel * dt; drag.vel *= Math.pow(0.04, dt); }
  else if (st.girando) az += st.sentido * st.rpm / 60 * Math.PI * 2 * dt;
  const el = Math.min(0.9, Math.max(-0.1, st.altura + drag.el)), d = 4.0 * Math.max(1, 1.1 * H() / W()) * zoom;
  // no celular, com a gaveta aberta, desloca a imagem para cima para o mascote não ficar escondido
  const sheet = document.body.classList.contains('gaveta') ? (document.querySelector('.aberto')?.offsetHeight || 0) : 0;
  if (sheet) cam.setViewOffset(W(), H(), 0, sheet * 0.5, W(), H()); else cam.clearViewOffset();
  cam.position.set(Math.sin(az) * Math.cos(el) * d, 0.5 + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
  cam.lookAt(0, 0.5, 0);
  renderer.render(scene, cam);
}
resize(); updateCaption(); tick();
