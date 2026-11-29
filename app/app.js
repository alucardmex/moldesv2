// Moldes V2 - interfaz.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import * as C from './core.js';
import * as Hug from './hug.js';

const api = window.moldes || null;
const $ = id => document.getElementById(id);
const COL = { a: 0xe0242f, b: 0x8a90a0, wax: 0xffc21a };
const HUG_COLS = [0xe0242f, 0x8a90a0, 0xff7a45, 0x4f5868];

// ---------- Visor 3D ----------
const viewer = $('viewer'), cv = $('cv');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
} catch (e) {
  const n = document.createElement('div'); n.className = 'nogl';
  n.textContent = 'Tu tarjeta de video no dejó abrir la vista 3D. El molde se calcula y se exporta igual; actualiza los controladores de video para ver la vista previa.';
  viewer.appendChild(n);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
const controls = new OrbitControls(camera, cv);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x30303a, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(120, 220, 160); scene.add(key);
const rim = new THREE.DirectionalLight(0xffd9a0, 1.1); rim.position.set(-160, 90, -140); scene.add(rim);
const grid = new THREE.GridHelper(500, 50, 0x3a3f4c, 0x22252e); scene.add(grid);
const group = new THREE.Group(); scene.add(group);

let need = true;
const draw = () => { need = true; };
controls.addEventListener('change', draw);
(function loop() { requestAnimationFrame(loop); if ((controls.update() || need) && renderer) { renderer.render(scene, camera); need = false; } })();
new ResizeObserver(() => {
  const w = viewer.clientWidth, h = viewer.clientHeight;
  if (renderer) renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
}).observe(viewer);

// ---------- Estado y ajustes guardados ----------
const FIELDS = ['wall', 'tol', 'funnel', 'wick', 'split', 'margin', 'boxWall', 'pedestal', 'pedD', 'tolS', 'explode', 'hSil', 'hShell', 'hRot', 'hMove', 'hFlange', 'hPour', 'hTol', 'hClips', 'hFit'];
const state = { base: null, baseVer: 0, mode: 'rigid', axis: 'x', pieces: 2, quality: 'normal', result: null, file: 'vela_estrella' };
const num = id => parseFloat($(id).value) || 0;
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('moldesv2') || '{}');
    for (const k of FIELDS) if (p[k] != null) $(k).value = p[k];
    if (p.mode) state.mode = p.mode;
    if (p.axis) state.axis = p.axis;
    if (p.pieces) state.pieces = +p.pieces;
    if (p.quality) state.quality = p.quality;
  } catch (e) {}
}
function savePrefs() {
  try {
    const p = { mode: state.mode, axis: state.axis, pieces: state.pieces, quality: state.quality };
    for (const k of FIELDS) p[k] = $(k).value;
    localStorage.setItem('moldesv2', JSON.stringify(p));
  } catch (e) {}
}

function toast(msg, action) {
  const t = $('toast');
  t.textContent = msg;
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.fn; t.appendChild(b); }
  t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), action ? 7000 : 3200);
}
function warn(msg) { const w = $('warn'); w.textContent = msg || ''; w.hidden = !msg; }

// ---------- Modelo ----------
function setBase(g, name, label) {
  state.base = g; state.file = name; state.baseVer++;
  $('fname').textContent = label;
  $('height').value = Math.round(C.size(g).y);
  const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
  if (!C.isClosed(g)) warn('El modelo tiene huecos o caras sueltas. El molde puede salir con errores: repáralo primero en tu laminador o en Meshmixer.');
  else if (tris > 300000) warn('Modelo muy detallado (' + Math.round(tris / 1000) + ' mil triángulos): el cálculo puede tardar.');
  else warn('');
  fit(); schedule(0);
}

function parseModel(name, buf) {
  let g;
  if (/\.stl$/i.test(name)) { g = new STLLoader().parse(buf); g.rotateX(-Math.PI / 2); }
  else if (/\.obj$/i.test(name)) g = C.fromObject(new OBJLoader().parse(new TextDecoder().decode(buf)));
  else throw new Error('Formato no soportado. Usa STL u OBJ.');
  g = C.seat(C.clean(g));
  const h = C.size(g).y;
  if (h < 5 || h > 400) C.scaleToHeight(g, 90);
  setBase(g, name.replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_') || 'vela', name);
}
function tryParse(name, buf) {
  try { parseModel(name, buf); }
  catch (e) { warn('No se pudo leer el archivo: ' + (e.message || e)); }
}

async function openModel() {
  if (api) {
    const r = await api.openModel();
    if (r) { const d = r.data; tryParse(r.name, d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); }
  } else {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.stl,.obj';
    inp.onchange = async () => { const f = inp.files[0]; if (f) tryParse(f.name, await f.arrayBuffer()); };
    inp.click();
  }
}

function fit() {
  if (!state.base) return;
  const s = C.size(state.base), r = Math.max(s.x, s.y, s.z) + 40;
  if (state.mode === 'rigid' && state.axis === 'z') camera.position.set(r * 2.1, r * 1.0, r * 0.5);
  else if (state.mode === 'rigid') camera.position.set(r * 0.5, r * 1.0, r * 2.1);
  else if (state.mode === 'hug') camera.position.set(r * 1.9, r * 1.2, r * 2.3);
  else camera.position.set(r * 1.5, r * 1.0, r * 1.7);
  controls.target.set(0, s.y / 2, 0); controls.update(); draw();
}

// ---------- Construcción del molde ----------
function mat(color, ghost) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, transparent: !!ghost, opacity: ghost ? 0.28 : 1, depthWrite: !ghost, side: THREE.DoubleSide });
}
const waxMat = new THREE.MeshStandardMaterial({ color: COL.wax, roughness: 0.35, emissive: 0x4a2a00, emissiveIntensity: 0.35 });

function show() {
  group.clear();
  const r = state.result; if (!r) { draw(); return; }
  const e = num('explode'), sz = C.size(state.base);
  if (state.mode === 'rigid') {
    const d = e * (Math.max(sz.x, sz.z) * 0.9 + 20);
    r.parts.forEach((p, i) => {
      const m = new THREE.Mesh(p.geom, mat(i ? COL.b : COL.a));
      m.visible = $('showMold').checked;
      if (r.axis === 'x') m.position.x = p.dir * d; else m.position.z = p.dir * d;
      group.add(m);
    });
    const c = new THREE.Mesh(state.base, waxMat); c.visible = $('showCandle').checked; group.add(c);
  } else if (state.mode === 'hug') {
    const d = e * (Math.max(sz.x, sz.z) * 0.55 + 18);
    r.parts.forEach((p, i) => {
      const m = new THREE.Mesh(p.geom, mat(HUG_COLS[i % HUG_COLS.length]));
      m.visible = $('showMold').checked;
      m.position.x = p.dir[0] * d; m.position.z = p.dir[1] * d;
      group.add(m);
    });
    const b = new THREE.Mesh(r.base, mat(0x5a6070)); b.visible = $('showMold').checked; group.add(b);
    if (r.clipPlate) {
      r.base.computeBoundingBox();
      const cp = new THREE.Mesh(r.clipPlate, mat(0xffd400)); cp.visible = $('showMold').checked;
      cp.position.set(r.base.boundingBox.max.x + 12 + d * 0.6, r.base.boundingBox.min.y, r.base.boundingBox.min.z);
      group.add(cp);
    }
    const c = new THREE.Mesh(state.base, waxMat); c.visible = $('showCandle').checked; group.add(c);
  } else {
    for (const p of r.parts) {
      const wax = p.name === 'modelo_maestro';
      const m = new THREE.Mesh(p.geom, wax ? waxMat : mat(p.name === 'caja_base' ? COL.a : COL.b, p.ghost));
      m.visible = wax ? $('showCandle').checked : $('showMold').checked;
      if (p.ghost) m.position.y = e * sz.y * 0.6;
      group.add(m);
    }
  }
  draw();
}

let timer = 0, gen = 0;
function schedule(ms) { clearTimeout(timer); timer = setTimeout(build, ms != null ? ms : state.mode === 'hug' ? 700 : 350); }
function build() {
  if (!state.base) return;
  const id = ++gen;
  $('loading').classList.remove('hidden'); $('btnExport').disabled = true;
  setTimeout(() => {
    try {
      const g = state.base;
      const r = state.mode === 'rigid'
        ? C.rigidMold(g, { wall: num('wall'), funnel: num('funnel'), wick: num('wick'), tol: num('tol'), split: num('split'), axis: state.axis })
        : state.mode === 'hug'
        ? Hug.hugShell(g, state.baseVer, hugParams())
        : C.siliconeKit(g, { margin: num('margin'), boxWall: num('boxWall'), pedestal: num('pedestal'), funnel: num('pedD'), tol: num('tolS') });
      if (id !== gen) return;
      state.result = r; show(); facts();
      $('btnExport').disabled = false;
    } catch (err) {
      if (id !== gen) return;
      state.result = null; show(); facts();
      warn('No se pudo calcular el molde con este modelo. Prueba repararlo o simplificarlo. (' + String(err.message || err).slice(0, 120) + ')');
    } finally { if (id === gen) $('loading').classList.add('hidden'); }
  }, 30);
}

function hugParams() {
  return { sil: num('hSil'), shell: num('hShell'), pieces: state.pieces, rotate: num('hRot'), move: num('hMove'),
    flange: num('hFlange'), pour: num('hPour'), tol: num('hTol'), clips: num('hClips'), clipFit: num('hFit'), quality: state.quality };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mm = v => Math.round(v);
const hex = n => '#' + n.toString(16).padStart(6, '0');
function facts() {
  const r = state.result;
  if (!r) { $('facts').innerHTML = ''; $('partsHint').innerHTML = ''; $('statWax').textContent = '—'; $('statSize').textContent = '—'; return; }
  const s = C.size(state.base), vol = C.volume(state.base) / 1000, o = r.outer;
  const rows = [
    ['Cera para la vela', Math.round(vol) + ' ml', true],
    ['Cera en gramos (+10 %)', Math.round(vol * 0.9) + ' g (' + Math.round(vol * 0.99) + ' g)'],
    ['Vela (an × fo × al)', mm(s.x) + '×' + mm(s.z) + '×' + mm(s.y) + ' mm'],
    ['Molde completo', mm(o.x) + '×' + mm(o.z) + '×' + mm(o.y) + ' mm']
  ];
  if (state.mode === 'silicone') rows.splice(1, 0, ['Silicona para la caja', Math.round(r.silicone / 1000) + ' ml', true]);
  else if (state.mode === 'hug') {
    rows.splice(1, 0, ['Silicona para la concha', Math.round(r.silicone / 1000) + ' ml', true]);
    rows.push(['Piezas', r.parts.length + ' de concha + base']);
    if (r.keyR) rows.push(['Llaves de alineación', r.keys + ' × Ø' + (r.keyR * 2).toFixed(1) + ' mm']);
    rows.push(['Grapas a presión', r.clips ? r.clips + ' (en grapas.stl)' : 'sin pestañas']);
    rows.push(['Detalle de la superficie', r.voxel.toFixed(1) + ' mm']);
  }
  else if (r.keyR) rows.push(['Llaves de alineación', '4 × Ø' + (r.keyR * 2).toFixed(1) + ' mm']);
  $('facts').innerHTML = rows.map(([l, v, big]) => '<div class="f' + (big ? ' big' : '') + '"><span>' + esc(l) + '</span><b>' + esc(v) + '</b></div>').join('');
  const parts = state.mode === 'rigid'
    ? [[COL.a, 'Mitad A (con llaves)'], [COL.b, 'Mitad B (con huecos)'], [COL.wax, 'Vela']]
    : state.mode === 'hug'
    ? [...r.parts.map((p, i) => [HUG_COLS[i % HUG_COLS.length], 'Pieza ' + (i + 1)]), [0x5a6070, 'Base'], ...(r.clips ? [[0xffd400, 'Grapas']] : []), [COL.wax, 'Maestro']]
    : [[COL.b, 'Paredes'], [COL.a, 'Base'], [COL.wax, 'Modelo maestro']];
  $('partsHint').innerHTML = parts.map(([c, t]) => '<i style="background:' + hex(c) + '"></i>' + esc(t)).join(' &nbsp; ');
  $('statWax').innerHTML = 'Cera <b>' + Math.round(vol) + ' ml</b>';
  $('statSize').innerHTML = 'Molde <b>' + mm(o.x) + '×' + mm(o.z) + '×' + mm(o.y) + ' mm</b>';
}

// ---------- Exportar ----------
function exportFiles() {
  const r = state.result, files = [];
  const vol = C.volume(state.base) / 1000;
  const lines = ['Moldes V2 - ' + state.file, 'Altura de la vela: ' + mm(C.size(state.base).y) + ' mm', ''];
  if (state.mode === 'rigid') {
    for (const p of r.parts) files.push({ name: state.file + '_' + p.name + '.stl', data: C.toSTL(C.printPose(p.geom, r.axis, p.dir)) });
    lines.push('Tipo: molde rígido de 2 piezas',
      'Pared ' + num('wall') + ' mm · embudo Ø' + num('funnel') + ' mm · mecha Ø' + num('wick') + ' mm · holgura ' + num('tol') + ' mm', '',
      'Las mitades ya vienen acostadas para imprimir (cara de corte hacia arriba).',
      'Material recomendado: PETG o ASA. Vierte con el embudo hacia arriba.');
  } else if (state.mode === 'hug') {
    for (const p of r.parts) files.push({ name: state.file + '_' + p.name + '.stl', data: C.toSTL(p.geom) });
    let merged = null;
    try { merged = C.union(r.base, state.base); if (!C.isClosed(merged)) merged = null; } catch (e) { merged = null; }
    if (merged) files.push({ name: state.file + '_base_con_maestro.stl', data: C.toSTL(merged) });
    else {
      files.push({ name: state.file + '_base.stl', data: C.toSTL(r.base) });
      files.push({ name: state.file + '_modelo_maestro.stl', data: C.toSTL(state.base) });
    }
    if (r.clipPlate) files.push({ name: state.file + '_grapas.stl', data: C.toSTL(r.clipPlate) });
    const hp = hugParams();
    lines.push('Tipo: concha abrazadora (molde de silicona)',
      'Silicona ' + hp.sil + ' mm · concha ' + hp.shell + ' mm · ' + r.parts.length + ' piezas · pestañas ' + hp.flange + ' mm · boca Ø' + hp.pour + ' mm',
      'Silicona necesaria: ' + Math.round(r.silicone / 1000) + ' ml', '',
      'Imprime las piezas de la concha paradas, como salen. PLA sirve: la silicona no se calienta.',
      merged ? 'La base ya trae el modelo maestro pegado en su lugar.' : 'Pega el modelo maestro al centro de la base (dentro del anillo de la ranura).',
      'Cierra la concha en la ranura de la base y aprieta las pestañas con las grapas (' + r.clips + ', imprímelas acostadas como vienen).',
      'ANTES DE VERTER: rellena con plastilina o silicón caliente el canal de la base que queda por fuera de la concha,',
      'todo alrededor y también junto a las pestañas. Luego vierte la silicona despacio por la boca de arriba.');
  } else {
    for (const p of r.parts) files.push({ name: state.file + '_' + p.name + '.stl', data: C.toSTL(p.geom) });
    lines.push('Tipo: caja para molde de silicona', 'Silicona necesaria: ' + Math.round(r.silicone / 1000) + ' ml', '',
      'Pega el modelo maestro al centro de la base, encaja las paredes, sella con silicón y vierte la silicona.');
  }
  lines.push('', 'Cera estimada: ' + Math.round(vol) + ' ml (≈ ' + Math.round(vol * 0.9) + ' g, prepara 10 % extra)');
  files.push({ name: 'instrucciones.txt', data: lines.join('\r\n') });
  return files;
}
async function doExport() {
  if (!state.result) return;
  const folderName = state.file + ({ rigid: '_molde', hug: '_concha', silicone: '_caja_silicona' })[state.mode];
  if (!api) { toast('Exportar funciona en la app de escritorio.'); return; }
  try {
    $('loading').textContent = 'Preparando los archivos…'; $('loading').classList.remove('hidden');
    await new Promise(r => setTimeout(r, 30));
    let files;
    try { files = exportFiles(); } finally { $('loading').classList.add('hidden'); $('loading').textContent = 'Calculando el molde…'; }
    const dir = await api.saveFiles({ folderName, files });
    if (dir) toast('Guardado en ' + dir, { label: 'Abrir carpeta', fn: () => api.openSaved() });
  } catch (e) { toast('No se pudo guardar: ' + (e.message || e)); }
}

// ---------- Actualizaciones ----------
function renderUpd(s) {
  const b = $('upd'); b.className = 'upd'; b.title = 'Actualizaciones de Moldes V2';
  const v = s.current ? 'v' + s.current : '';
  switch (s.state) {
    case 'checking': b.textContent = 'Buscando actualizaciones…'; break;
    case 'downloading': b.textContent = 'Descargando v' + (s.version || '') + ' · ' + (s.percent || 0) + ' %'; b.classList.add('busy'); break;
    case 'ready': b.textContent = 'Actualizar a v' + s.version; b.classList.add('ready'); b.title = 'Ya se descargó; da clic para usarla ahora'; break;
    case 'shell': b.textContent = 'Instalador nuevo (v' + s.version + ')'; b.classList.add('ready'); b.title = 'Esta versión necesita reinstalar; da clic para descargarla'; break;
    case 'latest': b.textContent = 'Al día · ' + v; break;
    case 'error': b.textContent = 'Sin conexión · ' + v; b.classList.add('err'); b.title = s.message || ''; break;
    default: b.textContent = v ? 'Versión de prueba · ' + v : 'Versión de prueba';
  }
  b.dataset.state = s.state;
}
async function initUpdates() {
  if (!api) { renderUpd({ state: 'dev' }); return; }
  api.onUpdate(renderUpd);
  const st = await api.updateStatus();
  renderUpd(st);
  if (st.justUpdated && st.justUpdated.to === st.current) toast('Moldes V2 se actualizó a la v' + st.current);
  $('upd').onclick = () => {
    const k = $('upd').dataset.state;
    if (k === 'ready') api.installUpdate();
    else if (k === 'shell') api.openReleases();
    else if (k === 'latest' || k === 'error') api.checkUpdate();
  };
  const ver = await api.version();
  $('verTxt').textContent = 'Moldes V2 v' + ver + ' · se actualiza sola desde github.com/alucardmex/moldesv2';
  // Novedades la primera vez que se abre una versión nueva
  let seen = null; try { seen = localStorage.getItem('moldesv2:ver'); } catch (e) {}
  if (seen && seen !== ver) {
    try {
      const all = (await import('./cambios.js')).default;
      const it = all.find(x => x.version === ver);
      if (it) {
        $('newsTitle').textContent = 'Novedades de la v' + ver;
        $('newsBody').innerHTML = '<ul>' + it.cambios.map(c => '<li>' + esc(c) + '</li>').join('') + '</ul>';
        $('news').classList.remove('hidden');
      }
    } catch (e) {}
  }
  try { localStorage.setItem('moldesv2:ver', ver); } catch (e) {}
}

// ---------- Eventos ----------
function setMode(m) {
  state.mode = m;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  showPanels();
  savePrefs(); fit(); schedule(0);
}
function showPanels() {
  $('pRigid').hidden = state.mode !== 'rigid'; $('pSil').hidden = state.mode !== 'silicone'; $('pHug').hidden = state.mode !== 'hug';
}
function syncSegs() {
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === state.mode));
  document.querySelectorAll('#axisSeg button').forEach(b => b.classList.toggle('on', b.dataset.a === state.axis));
  document.querySelectorAll('#piecesSeg button').forEach(b => b.classList.toggle('on', +b.dataset.n === state.pieces));
  document.querySelectorAll('#qualSeg button').forEach(b => b.classList.toggle('on', b.dataset.q === state.quality));
  $('hRotV').textContent = num('hRot') + '°'; $('hMoveV').textContent = num('hMove') + ' mm';
}
document.querySelectorAll('#piecesSeg button').forEach(b => b.onclick = () => { state.pieces = +b.dataset.n; syncSegs(); savePrefs(); schedule(); });
document.querySelectorAll('#qualSeg button').forEach(b => b.onclick = () => { state.quality = b.dataset.q; syncSegs(); savePrefs(); schedule(); });
function setAxis(a) {
  state.axis = a;
  document.querySelectorAll('#axisSeg button').forEach(b => b.classList.toggle('on', b.dataset.a === a));
  savePrefs(); fit(); schedule(0);
}
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.m));
document.querySelectorAll('#axisSeg button').forEach(b => b.onclick = () => setAxis(b.dataset.a));
document.querySelectorAll('#rot button').forEach(b => b.onclick = () => {
  const g = state.base; if (!g) return; const a = Math.PI / 2;
  ({ x: () => g.rotateX(a), y: () => g.rotateY(a), z: () => g.rotateZ(a), flip: () => g.rotateX(Math.PI) })[b.dataset.rot]();
  C.seat(g); state.baseVer++; $('height').value = Math.round(C.size(g).y); fit(); schedule(0);
});
$('height').addEventListener('change', () => {
  const h = Math.min(400, Math.max(10, num('height'))); $('height').value = h;
  C.scaleToHeight(state.base, h); state.baseVer++; fit(); schedule(0);
});
for (const id of ['wall', 'tol', 'funnel', 'wick', 'margin', 'boxWall', 'pedestal', 'pedD', 'tolS', 'hSil', 'hShell', 'hFlange', 'hPour', 'hTol', 'hClips', 'hFit']) $(id).addEventListener('input', () => { savePrefs(); schedule(); });
for (const id of ['hRot', 'hMove']) $(id).addEventListener('input', () => { syncSegs(); savePrefs(); schedule(); });
$('split').addEventListener('input', () => { $('splitV').textContent = Math.round(num('split') * 100) + ' %'; savePrefs(); schedule(); });
for (const id of ['explode', 'showCandle', 'showMold']) $(id).addEventListener('input', () => { savePrefs(); show(); });
$('btnOpen').onclick = openModel;
$('btnExport').onclick = doExport;
$('btnFit').onclick = fit;
$('btnHelp').onclick = () => $('help').classList.remove('hidden');
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('.modal').classList.add('hidden'));
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.add('hidden'); }));
window.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); openModel(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); if (!$('btnExport').disabled) doExport(); }
  else if (e.key === 'Escape') document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  else if (e.key.toLowerCase() === 'f' && e.target.tagName !== 'INPUT') fit();
});
viewer.addEventListener('dragover', e => { e.preventDefault(); viewer.classList.add('drag'); });
viewer.addEventListener('dragleave', e => { if (e.target === viewer || e.target.id === 'dropHint') viewer.classList.remove('drag'); });
viewer.addEventListener('drop', async e => {
  e.preventDefault(); viewer.classList.remove('drag');
  const f = e.dataTransfer.files[0]; if (f) tryParse(f.name, await f.arrayBuffer());
});
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());

// ---------- Inicio ----------
loadPrefs();
$('splitV').textContent = Math.round(num('split') * 100) + ' %';
syncSegs(); showPanels();
setBase(C.sample(), 'vela_estrella', 'Ejemplo: vela de estrella retorcida');
initUpdates();
