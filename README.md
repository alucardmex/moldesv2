# Moldes V2

App de escritorio para Windows que crea **moldes para velas** a partir de un modelo 3D (STL u OBJ).

- **Molde rígido de 2 piezas**: embudo de vertido en la base, canal para la mecha en la punta y llaves de alineación. Las mitades salen acostadas, listas para imprimir.
- **Caja para silicona**: paredes, base removible y modelo maestro con pedestal, para hacer un molde de silicona flexible.
- Calcula la cera (ml y gramos), la silicona y las medidas del molde.

## Instalar

1. Abre `Moldes-V2-Setup-x.y.z.exe`. Se instala solo y crea el acceso **Moldes V2** en el escritorio y en el menú Inicio.
2. Como el instalador no está firmado, Windows puede mostrar "Windows protegió su PC": da clic en **Más información → Ejecutar de todas formas** (solo la primera vez).

## Actualizaciones

Igual que Editor V2: cada vez que abres la app revisa `app/version.json` en la rama `main` de este repositorio.
Si hay una versión nueva, descarga la carpeta `app/` y la usa de inmediato, sin reinstalar
(se guarda en `%APPDATA%\Moldes V2\code`). Mientras la app está abierta revisa cada 30 minutos;
si encuentra algo nuevo, el botón verde **Actualizar a vX** de la barra superior lo aplica al momento.

Solo los cambios en `main.js`, `preload.js` o en Electron necesitan un instalador nuevo; en ese caso la app lo avisa
(campo `minShell` de `app/version.json`) en lugar de actualizarse.

## Uso rápido

- **Abrir modelo…** (Ctrl+O) o arrastra el archivo al visor.
- Ajusta la altura, gira el modelo y elige el tipo de molde.
- **Exportar STL** (Ctrl+S): elige una carpeta y se guarda una subcarpeta con las piezas y `instrucciones.txt`.
- **?** muestra cómo usar cada tipo de molde.

## Desarrollo

```
npm install
npm start                       # abre la app en modo prueba
npm run dist                    # compila dist/Moldes-V2-Setup-x.y.z.exe (desde Linux no necesita Wine)
```

Ver `CLAUDE.md` para el proceso de publicar una versión nueva.
