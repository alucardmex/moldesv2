# Moldes V2

App de escritorio para Windows que crea **moldes para velas** a partir de un modelo 3D (STL u OBJ).

- **Molde rígido de 2 piezas**: embudo de vertido en la base, canal para la mecha en la punta y llaves de alineación. Las mitades salen acostadas, listas para imprimir.
- **Caja para silicona**: paredes, base removible y modelo maestro con pedestal, para hacer un molde de silicona flexible.
- Calcula la cera (ml y gramos), la silicona y las medidas del molde.

## Instalar

1. Descarga `Moldes-V2-Setup-x.y.z.exe` de la última [Release](https://github.com/alucardmex/moldesv2/releases/latest).
2. Ábrelo. Se instala solo y crea el acceso **Moldes V2** en el escritorio y en el menú Inicio.
   Como el instalador no está firmado, Windows puede mostrar "Windows protegió su PC": da clic en **Más información → Ejecutar de todas formas** (solo la primera vez).

## Actualizaciones

Cada vez que abres la app busca una versión nueva en las Releases de este repositorio, la descarga en segundo plano y se instala sola al cerrar la app.
Si quieres aplicarla de inmediato, da clic en el botón verde **Actualizar a vX (reiniciar)** de la barra superior.

## Uso rápido

- **Abrir modelo…** (Ctrl+O) o arrastra el archivo al visor.
- Ajusta la altura, gira el modelo y elige el tipo de molde.
- **Exportar STL** (Ctrl+S): elige una carpeta y se guarda una subcarpeta con las piezas y `instrucciones.txt`.
- **?** muestra cómo usar cada tipo de molde.

## Desarrollo

```
npm install
npm start                       # abre la app en modo prueba
node scripts/build-linux.js     # compila dist/Moldes-V2-Setup-x.y.z.exe (también funciona en Windows: npm run dist)
```

Ver `CLAUDE.md` para el proceso de publicar una versión nueva.
