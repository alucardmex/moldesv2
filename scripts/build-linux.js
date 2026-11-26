// Compila el instalador de Windows desde Linux sin Wine.
// electron-builder normalmente ejecuta el instalador con Wine para sacar el desinstalador;
// aquí usa su lector interno (el mismo que usa en macOS), que no necesita Wine.
// Uso: node scripts/build-linux.js [--publish]
const mv = require('app-builder-lib/out/util/macosVersion');
mv.isMacOsCatalina = () => true;
const { build, Platform } = require('electron-builder');

build({
  targets: Platform.WINDOWS.createTarget(['nsis'], require('builder-util').Arch.x64),
  publish: process.argv.includes('--publish') ? 'always' : 'never'
}).then(files => {
  console.log('Listo:\n' + files.join('\n'));
}).catch(e => { console.error(e); process.exit(1); });
