# Moldes V2 — notas para Claude

App Electron para Windows. El usuario pide cambios y Claude los sube a `main`; la app instalada se actualiza sola al abrirse
(descarga la carpeta `app/` de este repo cuando `app/version.json` tiene una versión mayor). No se usan GitHub Releases.

## Estructura
- `main.js` (shell): ventana, splash, diálogos de archivos, actualizador. `preload.js` expone `window.moldes`.
- `app/` interfaz que se actualiza sola: `index.html`, `style.css`, `app.js` (UI), `core.js` (geometría: CSG con three-bvh-csg, STL, moldes),
  `cambios.js` (novedades que se muestran al abrir una versión nueva), `version.json`, `vendor/` (three.js y CSG, generado con `npm run vendor` y **sí** se sube a git).
- Estilo: el mismo de Editor V2 (oscuro #0d0e12, paneles #15171d, rojo #e0242f, amarillo #ffd400, Sora/Inter, barra superior de 46 px). Mantenerlo.
- Si cambias el import map de `app/index.html`, recalcula el hash sha256 del CSP.

## Publicar un cambio de la interfaz (lo normal)
1. Sube `version` en `app/version.json` (semver). No toques `minShell` si no cambiaste `main.js`/`preload.js`.
2. Agrega la entrada al inicio de `app/cambios.js` y de `CAMBIOS.md` (español, frases cortas).
3. Prueba: `npm install && npm run vendor && xvfb-run -a npx electron .` (con `MOLDES_NO_UPDATE=1` para no descargar).
4. Commit y push a `main`. Listo: la app se actualiza sola la próxima vez que se abra.

## Cambios en main.js / preload.js / Electron (raro)
1. Sube `version` en `package.json` y pon `minShell` de `app/version.json` en esa versión.
2. `npm run dist` → `dist/Moldes-V2-Setup-X.Y.Z.exe` y entrégalo al usuario (por ejemplo, en su carpeta de Descargas con el puente del escritorio).
   Las versiones viejas de la app mostrarán "Instalador nuevo" en vez de actualizarse.
