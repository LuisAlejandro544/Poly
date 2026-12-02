# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + armas (`AK-47`, `Glock 18`), casquillos y soldado articulado en Blender GLB.
- [x] Motor físico AABB, raycasting, física de casquillos e **IA Táctica A\* 72×72** unificados en Rust WebAssembly (`rust-engine/`), eliminando la IA duplicada en TypeScript.
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con soporte estricto `global math, string, table`, estado limpio por recarga (sin error `global 'WEAPONS' already defined`) y editor en vivo de armas y reglas.
- [x] Audio real `.ogg` (CC0) con Web Audio API, variación de tono, atenuación y paneo estéreo 3D.
- [x] HUD táctico móvil horizontal: minimapa real, marcador, salud/munición centradas abajo para liberar esquinas, controles táctiles ergonómicos ampliados y modales adaptados sin recortes.
- [x] Empaquetado **Tauri v2** (`src-tauri/`), modo inmersivo real en pantalla completa (`MainActivity.kt` + `themes.xml`), manejo del botón **Atrás** (`OnBackPressedCallback`), pausa automática en `onPause`/`onResume`, arranque oscuro `#0B0E12` y Adaptive Icon (`scripts/configure-android-manifest.mjs`).
- [x] Almacenamiento nativo en disco Tauri (`src-tauri/src/lib.rs` + `src/game/nativeStorageBridge.ts`) para contenido descargable (texto y binarios `.glb`/`.ogg`) y persistencia de ajustes (`settingsStorage.ts`).
- [x] Selector de **Calidad Gráfica (Baja / Media / Alta)** y **Límite de FPS (30 / 60)** conectado al renderizador Three.js, sombras y pools de escena.
- [x] Experiencia **100% offline** con tipografías locales (`@fontsource/*`) e hidratación desde disco nativo sin depender de red al iniciar.
- [x] Workflow GitHub Actions (`.github/workflows/android-debug-apk.yml`) con caché para compilar APK Debug automáticamente desde `LuisAlejandro544/Poly` (con `tsconfig.json` acotado a `src/` para evitar escaneo de artefactos de Rust).
- [x] Canal **Alpha Tester (GitHub Raw)** en Ajustes para descargar y probar `weapons.lua`, `match_rules.lua` y colisiones desde `main` sin recompilar el APK, con restauración estable en un clic.

## Corto Plazo (Siguiente Iteración)
- [ ] Compilar y validar en dispositivo físico Android el nuevo Debug APK generado por GitHub Actions (pantalla completa inmersiva, botón Atrás, calidad gráfica, IA A* en Rust WASM y recarga Lua 5.5).
- [ ] Postura agachada con botón táctil dedicado y reducción de hitbox/dispersión detrás de barreras New Jersey.
- [ ] Granadas tácticas (fragmentación y humo/cegadora) con rebote físico en Rust y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo.

## Mediano Plazo
- [ ] Conectar la descarga en vivo de paquetes `.glb` y `.ogg` desde GitHub Releases sobre el almacenamiento binario nativo ya implementado en `src-tauri/src/lib.rs`.
- [ ] Desacoplar el catálogo de armas en TypeScript/HUD para añadir nuevas armas directamente desde `weapons.lua` + `.glb`.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.
