// Concha abrazadora ("hugging shell"): una concha rígida que sigue la forma del modelo
// a una distancia fija, dejando un hueco parejo para la silicona.
// Método: voxeliza el modelo, calcula la distancia a su superficie (transformada de distancia
// euclidiana) y genera cada pieza como superficie implícita con marching cubes. Así las piezas
// salen siempre cerradas, sin depender de operaciones booleanas sobre la malla del usuario.
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const INF = 1e20;

// ---------- Rejilla y distancia ----------
function voxelize(geom, g) {
  const { nx, ny, nz, ox, oy, oz, h } = g;
  const occ = new Uint8Array(nx * ny * nz);
  const cols = new Array(ny * nz);
  const pos = geom.attributes.position, idx = geom.index;
  const n = idx ? idx.count : pos.count;
  const ey = 1.37e-4 * h, ez = 2.71e-4 * h; // desplazamiento mínimo para no caer justo en aristas
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - oy - ey) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - oy - ey) / h));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - oz - ez) / h)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - oz - ez) / h));
    if (j0 > j1 || k0 > k1) continue;
    const d = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    if (Math.abs(d) < 1e-12) continue;
    for (let k = k0; k <= k1; k++) {
      const pz = oz + k * h + ez;
      for (let j = j0; j <= j1; j++) {
        const py = oy + j * h + ey;
        const u = ((py - ay) * (cz - az) - (pz - az) * (cy - ay)) / d;
        const v = ((by - ay) * (pz - az) - (bz - az) * (py - ay)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const x = ax + u * (bx - ax) + v * (cx - ax);
        const ci = k * ny + j;
        (cols[ci] || (cols[ci] = [])).push([x, d > 0 ? 1 : -1]);
      }
    }
  }
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    // Regla de enrollamiento distinto de cero: funciona aunque el modelo tenga cuerpos encimados.
    const xs = cols[k * ny + j]; if (!xs || xs.length < 2) continue;
    xs.sort((p, q) => p[0] - q[0]);
    const base = nx * (j + ny * k);
    let w = 0;
    for (let m = 0; m + 1 < xs.length; m++) {
      w += xs[m][1];
      if (w === 0) continue;
      const i0 = Math.max(0, Math.ceil((xs[m][0] - ox) / h)), i1 = Math.min(nx - 1, Math.floor((xs[m + 1][0] - ox) / h));
      for (let i = i0; i <= i1; i++) occ[base + i] = 1;
    }
  }
  return occ;
}

// Transformada de distancia (Felzenszwalb) sobre una línea.
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k] && k > 0) k--; else break;
    }
    if (s <= z[k]) { k = 0; v[0] = q; z[0] = -INF; z[1] = INF; continue; }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
}
function distanceField(occ, g) {
  const { nx, ny, nz, h } = g, N = nx * ny * nz;
  const f = new Float32Array(N);
  for (let i = 0; i < N; i++) f[i] = occ[i] ? 0 : INF;
  const m = Math.max(nx, ny, nz);
  const line = new Float64Array(m), out = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  const pass = (count, len, at) => {
    for (let c = 0; c < count; c++) {
      let any = false;
      for (let q = 0; q < len; q++) { const val = f[at(c, q)]; line[q] = val; if (val < INF) any = true; }
      if (!any) continue;
      edt1(line, len, out, v, z);
      for (let q = 0; q < len; q++) f[at(c, q)] = out[q];
    }
  };
  pass(ny * nz, nx, (c, q) => c * nx + q);
  pass(nx * nz, ny, (c, q) => { const i = c % nx, k = (c / nx) | 0; return i + nx * (q + ny * k); });
  pass(nx * ny, nz, (c, q) => c + nx * ny * q);
  const sd = new Float32Array(N);
  for (let i = 0; i < N; i++) sd[i] = occ[i] ? -h / 2 : Math.sqrt(f[i]) * h - h / 2;
  // Suavizado [1,2,1] (3 pasadas) en cada eje para quitar los escalones de los vóxeles.
  const tmp = new Float32Array(N);
  const blur = (stride, len, idxOf, count) => {
    for (let c = 0; c < count; c++) {
      const b0 = idxOf(c);
      for (let q = 0; q < len; q++) {
        const p = b0 + q * stride;
        const a = q > 0 ? sd[p - stride] : sd[p], b = q < len - 1 ? sd[p + stride] : sd[p];
        tmp[p] = (a + 2 * sd[p] + b) / 4;
      }
    }
    sd.set(tmp);
  };
  for (let r = 0; r < 3; r++) {
    blur(1, nx, c => c * nx, ny * nz);
    blur(nx, ny, c => (c % nx) + nx * ny * ((c / nx) | 0), nx * nz);
    blur(nx * ny, nz, c => c, nx * ny);
  }
  return sd;
}

// ---------- Marching cubes ----------
// Corners: 0(0,0,0) 1(1,0,0) 2(1,1,0) 3(0,1,0) 4(0,0,1) 5(1,0,1) 6(1,1,1) 7(0,1,1)
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGE = [[0, 1], [1, 2], [3, 2], [0, 3], [4, 5], [5, 6], [7, 6], [4, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const EDGE_AXIS = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2];
function marching(field, g, range) {
  const { nx, ny, nz, ox, oy, oz, h } = g, sx = 1, sy = nx, sz = nx * ny;
  const verts = [], tris = [], ids = new Map();
  const off = CORNER.map(([a, b, c]) => a * sx + b * sy + c * sz);
  const val = new Float32Array(8), eid = new Int32Array(12);
  const [i0, i1, j0, j1, k0, k1] = range || [0, nx - 1, 0, ny - 1, 0, nz - 1];
  for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) {
    let p = i0 + nx * (j + ny * k);
    for (let i = i0; i < i1; i++, p++) {
      let ci = 0;
      for (let c = 0; c < 8; c++) { const v = field[p + off[c]]; val[c] = v; if (v < 0) ci |= 1 << c; }
      const bits = edgeTable[ci]; if (!bits) continue;
      for (let e = 0; e < 12; e++) {
        if (!(bits & (1 << e))) continue;
        const [ca, cb] = EDGE[e], s = p + off[ca], key = s * 3 + EDGE_AXIS[e];
        let id = ids.get(key);
        if (id === undefined) {
          const va = val[ca], vb = val[cb], tt = va / (va - vb);
          const A = CORNER[ca], B = CORNER[cb];
          verts.push(ox + (i + A[0] + (B[0] - A[0]) * tt) * h, oy + (j + A[1] + (B[1] - A[1]) * tt) * h, oz + (k + A[2] + (B[2] - A[2]) * tt) * h);
          id = verts.length / 3 - 1; ids.set(key, id);
        }
        eid[e] = id;
      }
      const tb = ci * 16;
      for (let t = 0; triTable[tb + t] !== -1; t += 3) {
        const a = eid[triTable[tb + t]], b = eid[triTable[tb + t + 1]], c = eid[triTable[tb + t + 2]];
        if (a !== b && b !== c && a !== c) tris.push(a, b, c);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setIndex(tris);
  // Orientación hacia afuera (volumen positivo).
  let vol = 0; const P = verts;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  if (vol < 0) { const ix = geom.index.array; for (let t = 0; t < ix.length; t += 3) { const x = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = x; } }
  geom.computeVertexNormals();
  return geom;
}

// ---------- Preparación (se guarda en caché por modelo) ----------
let cache = null;
export function prepare(geom, key, pad, quality) {
  if (cache && cache.key === key && cache.pad >= pad && cache.quality === quality) return cache;
  geom.computeBoundingBox();
  const b = geom.boundingBox, s = new THREE.Vector3(); b.getSize(s);
  const below = 11; // espacio para la base
  const span = Math.max(s.x + 2 * pad, s.y + pad + below, s.z + 2 * pad);
  const cells = quality === 'alta' ? 170 : 120;
  const h = Math.min(1.6, Math.max(0.45, span / cells));
  const ox = b.min.x - pad, oy = b.min.y - below, oz = b.min.z - pad;
  const nx = Math.ceil((s.x + 2 * pad) / h) + 2, ny = Math.ceil((s.y + pad + below) / h) + 2, nz = Math.ceil((s.z + 2 * pad) / h) + 2;
  const g = { nx, ny, nz, ox, oy, oz, h };
  const occ = voxelize(geom, g);
  const sd = distanceField(occ, g);
  // Punto más alto del modelo (para la boca de vertido).
  let topJ = -1, tx = 0, tz = 0, tc = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!occ[i + nx * (j + ny * k)]) continue;
    if (j > topJ) { topJ = j; tx = 0; tz = 0; tc = 0; }
    if (j === topJ) { tx += ox + i * h; tz += oz + k * h; tc++; }
  }
  let inside = 0; for (let i = 0; i < occ.length; i++) inside += occ[i];
  cache = { key, pad, quality, g, sd, top: { x: tc ? tx / tc : 0, z: tc ? tz / tc : 0, y: b.max.y }, H: s.y, center: { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }, inside };
  return cache;
}

function sample(sd, g, x, y, z) {
  const { nx, ny, nz, ox, oy, oz, h } = g;
  const fx = Math.min(nx - 1.001, Math.max(0, (x - ox) / h)), fy = Math.min(ny - 1.001, Math.max(0, (y - oy) / h)), fz = Math.min(nz - 1.001, Math.max(0, (z - oz) / h));
  const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k;
  const at = (a, b, c) => sd[(i + a) + nx * ((j + b) + ny * (k + c))];
  return (1 - w) * ((1 - v) * ((1 - u) * at(0, 0, 0) + u * at(1, 0, 0)) + v * ((1 - u) * at(0, 1, 0) + u * at(1, 1, 0)))
       + w * ((1 - v) * ((1 - u) * at(0, 0, 1) + u * at(1, 0, 1)) + v * ((1 - u) * at(0, 1, 1) + u * at(1, 1, 1)));
}

// ---------- Grapas a presión ----------
// Clip en U que se desliza sobre las dos pestañas juntas. Las patas se cierran un poco
// hacia la punta (apriete) y la boca tiene una entrada abierta para que entre fácil.
// Perfil en el plano de la cama: las patas flexionan dentro de cada capa (más resistente).
export function clipGeometry(stack, depth, fit, len = 10) {
  const a = 2.2, b = 2.6;                    // grosor de patas y del lomo
  const hb = stack / 2 + 0.1;                // medio hueco en el lomo (holgado)
  const ht = Math.max(0.6, stack / 2 - fit); // medio hueco en la punta (aprieta)
  const D = depth, lead = Math.min(1.2, D * 0.25);
  const pts = [
    [-(hb + a), -b], [hb + a, -b], [ht + a, D], [ht + 0.9, D], [ht, D - lead],
    [hb, 0], [-hb, 0], [-ht, D - lead], [-(ht + 0.9), D], [-(ht + a), D]
  ];
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  let g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1 });
  g.rotateX(-Math.PI / 2);                   // perfil acostado, largo hacia arriba
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// Varias grapas acomodadas en una cama (una sola malla con piezas separadas).
export function clipPlate(clip, count) {
  const bb = clip.boundingBox, w = bb.max.x - bb.min.x + 4, d = bb.max.z - bb.min.z + 4;
  const cols = Math.ceil(Math.sqrt(count * d / w));
  const list = [];
  for (let i = 0; i < count; i++) {
    const g = clip.clone();
    g.translate((i % cols) * w - bb.min.x, -bb.min.y, Math.floor(i / cols) * d - bb.min.z);
    list.push(g);
  }
  const out = mergeGeometries(list, false);
  out.computeBoundingBox();
  return out;
}

/*
 Concha abrazadora.
 p: { sil, shell, pieces (2|3|4), rotate (grados), move (mm), flange (ancho mm, 0 = sin pestañas),
      pour (Ø mm), tol, quality ('normal'|'alta') }
 El modelo debe estar apoyado en y = 0 (base de la vela abajo).
*/
export function hugShell(geom, key, p) {
  const s = p.sil, t = p.shell, W = p.flange, fT = 2.5, tol = p.tol;
  // Base: placa de -baseT a baseTop. La concha entra 4 mm en una ranura ajustada por dentro
  // (la silicona tendría que bajar y volver a subir para salirse) y holgada por fuera:
  // ese canal de sellado se rellena con plastilina o silicón caliente.
  const baseT = 6.5, baseTop = 0.4, groove = 4, seal = 2.5, tolIn = Math.min(tol, 0.25);
  const yBottom = baseTop - groove;                  // la concha baja hasta el fondo de la ranura
  const margin = 5;
  const pad = s + t + W + margin + 3;
  const C = prepare(geom, key, pad, p.quality);
  const { g, sd } = C, { nx, ny, nz, ox, oy, oz, h } = g, N = nx * ny * nz;
  const n = p.pieces, rot = p.rotate * Math.PI / 180;
  const cx = C.center.x + Math.cos(rot + Math.PI / 2) * p.move, cz = C.center.z + Math.sin(rot + Math.PI / 2) * p.move;

  // Fila de referencia (justo arriba de la base de la vela) para la parte baja de la concha y la base.
  const jRef = Math.min(ny - 1, Math.max(0, Math.round((h - oy) / h)));
  const sdAt = (i, j, k) => sd[i + nx * ((j < jRef ? jRef : j) + ny * k)];
  // Debajo de esa fila (la parte de la concha que entra en la base) se usa la distancia
  // HORIZONTAL al contorno interior de la concha: así la pared mide `t` y la holgura
  // con la ranura es exacta, aunque la figura sea redonda por abajo.
  const g2 = { nx, ny: 1, nz, h }, in2 = new Uint8Array(nx * nz), out2 = new Uint8Array(nx * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const v = sd[i + nx * (jRef + ny * k)] < s; in2[i + nx * k] = v ? 1 : 0; out2[i + nx * k] = v ? 0 : 1;
  }
  const dOut2 = distanceField(in2, g2), dIn2 = distanceField(out2, g2);
  const D2 = new Float32Array(nx * nz);
  for (let q = 0; q < nx * nz; q++) D2[q] = in2[q] ? -Math.max(dIn2[q], 0) : Math.max(dOut2[q], 0);

  // Medios planos de corte (ángulos) y llaves.
  const ang = [], dirs = [];
  for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; ang.push(a); dirs.push([Math.cos(a), Math.sin(a)]); }
  const kr = Math.min(fT * 0.85, Math.max(W, t) * 0.32, 3);
  const keys = []; // { x,y,z, peg: pieza con perno, hole: pieza con hueco }
  if (W >= 4 && kr >= 1) {
    for (let q = 0; q < n; q++) {
      const [ux, uz] = dirs[q];
      for (const fy of [0.22, 0.62]) {
        const y = Math.max(fy * C.H, kr + 1);
        const target = s + t + W / 2;
        let rho = 0, found = false;
        for (; rho < 600; rho += h / 2) {
          if (sample(sd, g, cx + ux * rho, y, cz + uz * rho) >= target) { found = true; break; }
        }
        if (found) keys.push({ x: cx + ux * rho, y, z: cz + uz * rho, peg: (q - 1 + n) % n, hole: q });
      }
    }
  }
  const hole = { x: C.top.x, z: C.top.z, r: p.pour / 2, y0: C.top.y - s * 0.5 };

  // Campo de la concha completa (sin dividir) en el punto de rejilla.
  const field = new Float32Array(N);
  const pieces = [];
  const yOf = j => oy + j * h;
  for (let pc = 0; pc < n; pc++) {
    const a0 = ang[pc], a1 = ang[(pc + 1) % n] + (pc + 1 === n ? 0 : 0);
    const u0 = dirs[pc], u1 = dirs[(pc + 1) % n];
    const myKeys = keys.filter(k => k.peg === pc || k.hole === pc);
    let mini = nx, maxi = 0, minj = ny, maxj = 0, mink = nz, maxk = 0;
    for (let k = 0; k < nz; k++) {
      const z = oz + k * h, qz = z - cz;
      for (let j = 0; j < ny; j++) {
        const y = yOf(j);
        for (let i = 0; i < nx; i++) {
          const idx = i + nx * (j + ny * k);
          const x = ox + i * h, qx = x - cx;
          const d = sdAt(i, j, k), low = j < jRef, D = D2[i + nx * k];
          // banda de la concha
          let F = low ? Math.max(-D, D - t) : Math.max(s - d, d - (s + t));
          // pestañas en cada medio plano
          if (W > 0) {
            for (let q = 0; q < n; q++) {
              const [ux, uz] = dirs[q];
              const along = ux * qx + uz * qz, perp = Math.abs(ux * qz - uz * qx);
              const fl = low ? Math.max(perp - fT, -along, -D, D - (t + W)) : Math.max(perp - fT, -along, s - d, d - (s + t + W));
              if (fl < F) F = fl;
            }
          }
          // cuña de esta pieza: ángulo entre a0 y a1
          const c0 = u0[0] * qz - u0[1] * qx, c1 = qx * u1[1] - qz * u1[0];
          F = Math.max(F, -c0, -c1);
          // de la ranura de la base hacia arriba
          F = Math.max(F, yBottom - y);
          // boca de vertido
          const dh = Math.hypot(x - hole.x, z - hole.z) - hole.r;
          F = Math.max(F, -Math.max(dh, hole.y0 - y));
          // llaves
          for (const kk of myKeys) {
            const dk = Math.hypot(x - kk.x, y - kk.y, z - kk.z);
            if (kk.peg === pc) F = Math.min(F, Math.max(dk - kr, -c0 - fT * 2, -c1 - fT * 2));
            else F = Math.max(F, -(dk - kr - tol));
          }
          // borde de la rejilla siempre afuera
          if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) F = Math.max(F, h);
          field[idx] = F;
          if (F < 0) { if (i < mini) mini = i; if (i > maxi) maxi = i; if (j < minj) minj = j; if (j > maxj) maxj = j; if (k < mink) mink = k; if (k > maxk) maxk = k; }
        }
      }
    }
    if (maxi < mini) continue;
    const geomP = marching(field, g, [Math.max(0, mini - 1), Math.min(nx - 1, maxi + 1), Math.max(0, minj - 1), Math.min(ny - 1, maxj + 1), Math.max(0, mink - 1), Math.min(nz - 1, maxk + 1)]);
    const mid = a0 + Math.PI / n;
    pieces.push({ name: 'concha_' + (pc + 1), geom: geomP, dir: [Math.cos(mid), Math.sin(mid)] });
  }

  // Base: placa con ranura donde entra la concha. El modelo maestro se apoya encima.
  const R = s + t + W + margin;
  for (let k = 0; k < nz; k++) {
    const z = oz + k * h, qz = z - cz;
    for (let j = 0; j < ny; j++) {
      const y = yOf(j);
      for (let i = 0; i < nx; i++) {
        const idx = i + nx * (j + ny * k);
        const x = ox + i * h, qx = x - cx;
        const D = D2[i + nx * k];
        let B = Math.max(D - (t + W + margin), -baseT - y, y - baseTop);
        // Ranura: pegada a la cara interior de la concha (holgura mínima) y, por fuera,
        // canal de sellado de `seal` mm alrededor de la concha y de las pestañas.
        let O = D - t;
        if (W > 0) for (let q = 0; q < n; q++) {
          const [ux, uz] = dirs[q];
          const along = ux * qx + uz * qz, perp = Math.abs(ux * qz - uz * qx);
          O = Math.min(O, Math.max(perp - fT, -along, D - (t + W)));
        }
        const V = Math.max(-tolIn - D, O - seal, yBottom - 0.2 - y);
        B = Math.max(B, -V);
        if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) B = Math.max(B, h);
        field[idx] = B;
      }
    }
  }
  const jb0 = Math.max(0, Math.floor((-baseT - oy) / h) - 1), jb1 = Math.min(ny - 1, Math.ceil((baseTop - oy) / h) + 1);
  const baseG = marching(field, g, [0, nx - 1, jb0, jb1, 0, nz - 1]);

  // Silicona: volumen entre el modelo y la concha, arriba de la base.
  let sil = 0;
  const jTop = Math.max(0, Math.ceil((baseTop - oy) / h));
  for (let k = 0; k < nz; k++) for (let j = jTop; j < ny; j++) for (let i = 0; i < nx; i++) {
    const d = sd[i + nx * (j + ny * k)]; if (d > 0 && d <= s) sil++;
  }
  const silicone = sil * h * h * h;

  // Grapas: largo de cada costura (contorno exterior sobre cada medio plano) / separación.
  let clips = 0, clip = null;
  const depth = W - 1;
  if (W >= 5) {
    const env = s + t;
    for (let q = 0; q < n; q++) {
      const [ux, uz] = dirs[q];
      let len = 0, prev = null;
      for (let y = Math.max(yBottom, 0); y < oy + ny * h; y += h) {
        if (sample(sd, g, cx, y, cz) >= env) break;
        let rho = 0;
        while (rho < 600 && sample(sd, g, cx + ux * rho, y, cz + uz * rho) < env) rho += h / 2;
        if (prev) len += Math.hypot(rho - prev[0], y - prev[1]);
        prev = [rho, y];
      }
      if (prev) len += prev[0];
      clips += Math.max(2, Math.round(len / (p.clipGap || 35)));
    }
    if (p.clips > 0) clips = Math.round(p.clips);
    clip = clipGeometry(2 * fT, depth, p.clipFit != null ? p.clipFit : 0.2);
  }

  const bb = new THREE.Box3();
  for (const pz of pieces) { pz.geom.computeBoundingBox(); bb.union(pz.geom.boundingBox); }
  baseG.computeBoundingBox(); bb.union(baseG.boundingBox);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  return {
    parts: pieces, base: baseG, baseTop, sealW: seal, grooveD: groove, silicone, voxel: h,
    outer: { x: sz.x, y: sz.y, z: sz.z },
    keyR: keys.length ? kr : 0, keys: keys.length,
    clips, clip, clipPlate: clip ? clipPlate(clip, clips) : null
  };
}
