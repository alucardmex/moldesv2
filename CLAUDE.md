# Moldes V2 — notas para Claude

App Electron para Windows. El usuario pide cambios y Claude publica una versión nueva aquí; la app instalada se actualiza sola (electron-updater, proveedor GitHub, Releases de alucardmex/moldesv2).

## Estructura
- `main.js` ventana, diálogos de archivos, actualizaciones. `preload.js` puente `window.moldes`.
- `app/` interfaz: `index.html`, `style.css`, `app.js` (UI), `core.js` (geometría: CSG con three-bvh-csg, STL, moldes), `cambios.js` (novedades que se muestran al abrir una versión nueva).
- `app/vendor/` se genera con `npm run vendor` (no se sube a git).
- Estilo: el mismo de Editor V2 (oscuro #0d0e12, rojo #e0242f, amarillo #ffd400, Sora/Inter, barra superior de 46 px). Mantenerlo.
- Si cambias el import map de `app/index.html`, recalcula el hash sha256 del CSP.

## Publicar una versión
1. Sube `version` en `package.json` (semver).
2. Agrega la entrada al inicio de `app/cambios.js` y de `CAMBIOS.md` (en español, frases cortas).
3. `npm install && npm run vendor`
4. Prueba: `xvfb-run -a npx electron .` o el núcleo con Node.
5. Compila: `node scripts/build-linux.js` (en Linux no necesita Wine).
6. Commit y push a `main`.
7. Crea la Release con tag `vX.Y.Z` (no borrador) y sube **los tres archivos** de `dist/`:
   `Moldes-V2-Setup-X.Y.Z.exe`, `Moldes-V2-Setup-X.Y.Z.exe.blockmap`, `latest.yml`.
   Sin `latest.yml` la app instalada no ve la actualización.
