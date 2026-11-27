// Copia las librerías 3D a app/vendor para que la app funcione sin internet.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const NM = path.join(ROOT, 'node_modules');
const OUT = path.join(ROOT, 'app', 'vendor');

const files = [
  ['three/build/three.module.js', 'three.module.js'],
  ['three/build/three.core.js', 'three.core.js'],
  ['three/examples/jsm/controls/OrbitControls.js', 'addons/controls/OrbitControls.js'],
  ['three/examples/jsm/loaders/STLLoader.js', 'addons/loaders/STLLoader.js'],
  ['three/examples/jsm/loaders/OBJLoader.js', 'addons/loaders/OBJLoader.js'],
  ['three/examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js'],
  ['three/examples/jsm/objects/MarchingCubes.js', 'addons/objects/MarchingCubes.js'],
  ['three-mesh-bvh/build/index.module.js', 'three-mesh-bvh.js'],
  ['three-bvh-csg/build/index.module.js', 'three-bvh-csg.js']
];

fs.rmSync(OUT, { recursive: true, force: true });
for (const [from, to] of files) {
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(NM, from), dst);
}
console.log('Librerías copiadas a app/vendor (' + files.length + ' archivos)');
