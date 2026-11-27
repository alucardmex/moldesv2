// Núcleo geométrico: prepara el modelo, construye moldes y exporta STL/ZIP.
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, SUBTRACTION, INTERSECTION, ADDITION } from 'three-bvh-csg';

const ev = new Evaluator();
ev.attributes = ['position', 'normal'];
ev.useGroups = false;
ev.useCDTClipping = true;

// Deja sólo posiciones, suelda vértices y recalcula normales.
export function clean(g) {
  let out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (k !== 'position') out.deleteAttribute(k);
  out.clearGroups();
  out = mergeVertices(out, 1e-4);
  out.computeVertexNormals();
  return out;
}

// Centra en X/Z y apoya la base en Y = 0.
export function seat(g) {
  g.computeBoundingBox();
  const b = g.boundingBox, c = new THREE.Vector3();
  b.getCenter(c);
  g.translate(-c.x, -b.min.y, -c.z);
  g.computeBoundingBox();
  return g;
}

export function scaleToHeight(g, h) {
  g.computeBoundingBox();
  const cur = g.boundingBox.max.y - g.boundingBox.min.y;
  if (cur > 0) g.scale(h / cur, h / cur, h / cur);
  return seat(g);
}

export function size(g) {
  g.computeBoundingBox();
  const s = new THREE.Vector3();
  g.boundingBox.getSize(s);
  return s;
}

// Volumen en mm³ por suma de tetraedros con signo.
export function volume(g) {
  const p = g.attributes.position, idx = g.index;
  const n = idx ? idx.count : p.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
    v += a.dot(b.cross(c)) / 6;
  }
  return Math.abs(v);
}

// Comprueba si la malla es cerrada (cada arista compartida por 2 triángulos).
export function isClosed(g) {
  const idx = g.index; if (!idx) return false;
  const m = new Map();
  for (let i = 0; i < idx.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx.getX(i + k), b = idx.getX(i + (k + 1) % 3);
      const key = a < b ? a + '_' + b : b + '_' + a;
      m.set(key, (m.get(key) || 0) + 1);
    }
  }
  for (const n of m.values()) if (n !== 2) return false;
  return true;
}

// Limpieza tras CSG: suelda vértices, quita triángulos degenerados y caras duplicadas.
export function tidy(g) {
  let m = g.clone();
  for (const k of Object.keys(m.attributes)) if (k !== 'position') m.deleteAttribute(k);
  m = mergeVertices(m, 1e-3);
  const idx = m.index.array, keep = [], seen = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join('_');
    if (seen.has(key)) { const j = seen.get(key); if (j >= 0) { keep[j] = null; seen.set(key, -1); } continue; }
    seen.set(key, keep.length); keep.push([a, b, c]);
  }
  const out = [];
  for (const t of keep) if (t) out.push(...t);
  fillSmallHoles(out, m.attributes.position);
  fillSmallHoles(out, m.attributes.position);
  m.setIndex(out);
  m.computeVertexNormals();
  return m;
}

// Tapa huecos diminutos (astillas del CSG) para que la malla quede cerrada.
function fillSmallHoles(tris, pos) {
  const he = new Set();
  for (let i = 0; i < tris.length; i += 3)
    for (let k = 0; k < 3; k++) he.add(tris[i + k] + '>' + tris[i + (k + 1) % 3]);
  const next = new Map(), multi = new Set();
  for (const e of he) {
    const [a, b] = e.split('>').map(Number);
    if (!he.has(b + '>' + a)) { if (next.has(b)) multi.add(b); else next.set(b, a); }
  }
  const used = new Set(), va = new THREE.Vector3(), vb = new THREE.Vector3();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [start]; let v = next.get(start), len = 0, ok = true;
    while (v !== start) {
      if (v === undefined || multi.has(v) || loop.length > 24 || used.has(v)) { ok = false; break; }
      loop.push(v); v = next.get(v);
    }
    for (const x of loop) used.add(x);
    if (!ok) continue;
    for (let i = 0; i < loop.length; i++) {
      va.fromBufferAttribute(pos, loop[i]); vb.fromBufferAttribute(pos, loop[(i + 1) % loop.length]);
      len += va.distanceTo(vb);
    }
    if (len > 4) continue;
    for (let i = 1; i < loop.length - 1; i++) tris.push(loop[0], loop[i], loop[i + 1]);
  }
}

function prim(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
const brush = g => { const b = new Brush(g); b.updateMatrixWorld(); return b; };
function box(x0, x1, y0, y1, z0, z1) {
  const g = prim(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return brush(g);
}
function cyl(rTop, rBot, y0, y1, x = 0, z = 0, seg = 40) {
  const g = prim(new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg, 1));
  g.translate(x, (y0 + y1) / 2, z);
  return brush(g);
}
function sphere(r, x, y, z) {
  const g = prim(new THREE.SphereGeometry(r, 24, 16));
  g.translate(x, y, z);
  return brush(g);
}
const op = (a, b, o) => { const r = ev.evaluate(a, b, o); r.updateMatrixWorld(); return r; };

/*
 Molde rígido de 2 piezas.
 p: { wall, funnel, wick, split (0..1), axis ('x'|'z'), tol }
 El vertido entra por la base de la vela (se vierte con el molde invertido)
 y la mecha sale por la parte superior.
*/
export function rigidMold(obj, p) {
  const s = size(obj), b = obj.boundingBox, w = p.wall, H = s.y;
  const X0 = b.min.x - w, X1 = b.max.x + w, Z0 = b.min.z - w, Z1 = b.max.z + w;
  const Y0 = -w, Y1 = H + w;
  const rF = p.funnel / 2;
  let cavity = brush(obj.clone());
  // Embudo cónico: estrecho al tocar la vela, ancho al salir del molde.
  const reach = Math.min(H * 0.3, Math.max(rF, 2));
  cavity = op(cavity, cyl(rF, rF * 1.7, Y0 - 1, reach), ADDITION);
  // Canal de la mecha.
  if (p.wick > 0) cavity = op(cavity, cyl(p.wick / 2, p.wick / 2, H * 0.5, Y1 + 1, 0, 0, 20), ADDITION);
  const mold = op(box(X0, X1, Y0, Y1, Z0, Z1), cavity, SUBTRACTION);

  const ax = p.axis === 'z' ? 'z' : 'x';
  const lo = ax === 'x' ? X0 : Z0, hi = ax === 'x' ? X1 : Z1;
  const cut = (ax === 'x' ? b.min.x + s.x * p.split : b.min.z + s.z * p.split);
  const big = 1;
  const sideA = ax === 'x' ? box(lo - big, cut, Y0 - big, Y1 + big, Z0 - big, Z1 + big)
                           : box(X0 - big, X1 + big, Y0 - big, Y1 + big, lo - big, cut);
  const sideB = ax === 'x' ? box(cut, hi + big, Y0 - big, Y1 + big, Z0 - big, Z1 + big)
                           : box(X0 - big, X1 + big, Y0 - big, Y1 + big, cut, hi + big);
  let A = op(mold, sideA, INTERSECTION);
  let B = op(mold, sideB, INTERSECTION);

  // Llaves de alineación en las 4 esquinas de la cara de corte.
  const r = Math.min(w * 0.38, 5);
  const o0 = ax === 'x' ? Z0 : X0, o1 = ax === 'x' ? Z1 : X1;
  const spots = [];
  for (const o of [o0 + w / 2, o1 - w / 2]) for (const y of [Y0 + w / 2, Y1 - w / 2]) spots.push([o, y]);
  const keys = [];
  if (r >= 1) {
    for (const [o, y] of spots) {
      const pos = ax === 'x' ? [cut, y, o] : [o, y, cut];
      A = op(A, sphere(r, ...pos), ADDITION);
      B = op(B, sphere(r + p.tol, ...pos), SUBTRACTION);
      keys.push(pos);
    }
  }
  const gA = tidy(A.geometry), gB = tidy(B.geometry);
  return {
    parts: [
      { name: 'molde_mitad_A', geom: gA, color: 0x7a5aa6, dir: -1 },
      { name: 'molde_mitad_B', geom: gB, color: 0xc9b8e0, dir: 1 }
    ],
    axis: ax, cut,
    outer: { x: X1 - X0, y: Y1 - Y0, z: Z1 - Z0 },
    keyR: r >= 1 ? r : 0
  };
}

// Orienta una mitad para imprimir: cara exterior abajo, cara de corte arriba.
export function printPose(g, axis, dir) {
  const out = g.clone();
  if (axis === 'x') out.rotateZ(dir < 0 ? Math.PI / 2 : -Math.PI / 2);
  else out.rotateX(dir < 0 ? -Math.PI / 2 : Math.PI / 2);
  return seat(out);
}

/*
 Kit para molde de silicona: paredes de caja (marco sin fondo), base con tapón
 que encaja dentro del marco, y modelo maestro con pedestal (forma el vertido).
 p: { margin, boxWall, pedestal, funnel, tol }
*/
export function siliconeKit(obj, p) {
  const s = size(obj), b = obj.boundingBox, m = p.margin, t = p.boxWall, ped = p.pedestal, tol = p.tol, plug = 2;
  const ix0 = b.min.x - m, ix1 = b.max.x + m, iz0 = b.min.z - m, iz1 = b.max.z + m;
  const top = plug + ped + s.y + m;
  const walls = tidy(op(box(ix0 - t, ix1 + t, 0, top, iz0 - t, iz1 + t), box(ix0, ix1, -1, top + 1, iz0, iz1), SUBTRACTION).geometry);
  const base = tidy(op(box(ix0 - t, ix1 + t, -t, 0.01, iz0 - t, iz1 + t), box(ix0 + tol, ix1 - tol, 0, plug, iz0 + tol, iz1 - tol), ADDITION).geometry);

  const o = obj.clone(); o.translate(0, plug + ped, 0);
  let master;
  if (ped > 0) {
    const r = p.funnel / 2;
    master = tidy(op(brush(o), cyl(r, r * 1.25, plug, plug + ped + Math.min(s.y * 0.3, Math.max(r, 2))), ADDITION).geometry);
  } else master = o;
  const silicone = (ix1 - ix0) * (iz1 - iz0) * (top - plug) - volume(master);
  return {
    parts: [
      { name: 'caja_paredes', geom: walls, color: 0xc9b8e0, dir: 0, ghost: true },
      { name: 'caja_base', geom: base, color: 0x7a5aa6, dir: 0 },
      { name: 'modelo_maestro', geom: master, color: 0xf2b632, dir: 0 }
    ],
    outer: { x: ix1 - ix0 + 2 * t, y: top + t, z: iz1 - iz0 + 2 * t },
    silicone
  };
}

// Modelo de ejemplo: vela de estrella retorcida.
export function sample() {
  const sh = new THREE.Shape(), n = 6, R = 26, r = 15;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? r : R;
    i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const H = 90;
  let g = new THREE.ExtrudeGeometry(sh, { depth: H, steps: 60, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = v.y / H, a = t * Math.PI * 0.9, k = 1 - 0.18 * t;
    p.setXYZ(i, (v.x * Math.cos(a) - v.z * Math.sin(a)) * k, v.y, (v.x * Math.sin(a) + v.z * Math.cos(a)) * k);
  }
  return seat(clean(g));
}

// Une las mallas de un OBJ/escena en una sola geometría.
export function fromObject(root) {
  const list = [];
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isMesh && o.geometry) {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.applyMatrix4(o.matrixWorld);
      list.push(g);
    }
  });
  if (!list.length) throw new Error('El archivo no contiene mallas.');
  return mergeGeometries(list, false);
}

// STL binario, convertido de Y-arriba a Z-arriba para el laminador.
export function toSTL(g) {
  const q = g.clone(); q.rotateX(Math.PI / 2);
  const pos = q.attributes.position, idx = q.index;
  const n = (idx ? idx.count : pos.count) / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  const head = 'Molde para velas';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, n, true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3(), e = new THREE.Vector3();
  let o = 84;
  for (let t = 0; t < n; t++) {
    const k = t * 3;
    a.fromBufferAttribute(pos, idx ? idx.getX(k) : k);
    b.fromBufferAttribute(pos, idx ? idx.getX(k + 1) : k + 1);
    c.fromBufferAttribute(pos, idx ? idx.getX(k + 2) : k + 2);
    nn.subVectors(c, b).cross(e.subVectors(a, b)).normalize();
    for (const v of [nn, a, b, c]) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

// ZIP sin compresión (método "store").
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function makeZip(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    chunks.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cSize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cSize, true); end.setUint32(16, off, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

// Une dos mallas cerradas (por ejemplo la base y el modelo maestro).
export function union(a, b) {
  const pa = prim(a.clone()), pb = prim(b.clone());
  if (!pa.attributes.normal) pa.computeVertexNormals();
  if (!pb.attributes.normal) pb.computeVertexNormals();
  return tidy(op(brush(pa), brush(pb), ADDITION).geometry);
}
