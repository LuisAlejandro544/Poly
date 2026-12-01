# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + armas (`AK-47`, `Glock 18`), casquillos y soldado articulado en Blender GLB.
- [x] Motor físico AABB, raycasting, física de casquillos e **IA Táctica A\* 72×72** unificados en Rust WebAssembly (`rust-engine/`), eliminando la IA duplicada en TypeScript.
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con soporte estricto `global math, string, table`, estado limpio por recarga (sin error `global 'WEAPONS' already defined`) y editor en vivo de armas y reglas.
- [x] Audio real `.ogg` (CC0) con Web Audio API, variación de tono, atenuación y paneo estéreo 3D.
- [x] HUD táctico móvil horizontal: minimapa real, marcador, salud/munición centradas abajo para liberar esquinas, controles táctiles ergonómicos ampliados y modales adaptados sin recortes.
- [x] Empaquetado **Tauri v2** (`src-tauri/`), modo inmersivo real en pantalla completa (`MainActivity.kt` + `themes.xml` sin barra de estado/batería ni barra de navegación) y permisos Android APK (`scripts/configure-android-manifest.mjs`).
- [x] Workflow GitHub Actions (`.github/workflows/android-debug-apk.yml`) con caché para compilar APK Debug automáticamente desde `LuisAlejandro544/Poly`.
- [x] Canal **Alpha Tester (GitHub Raw)** en Ajustes para descargar y probar `weapons.lua`, `match_rules.lua` y colisiones desde `main` sin recompilar el APK, con restauración estable en un clic.

## Corto Plazo (Siguiente Iteración)
- [ ] Compilar y validar en dispositivo físico Android el nuevo Debug APK generado por GitHub Actions (pantalla completa inmersiva, IA A* en Rust WASM y recarga Lua 5.5).
- [ ] Postura agachada con botón táctil dedicado y reducción de hitbox/dispersión detrás de barreras New Jersey.
- [ ] Granadas tácticas (fragmentación y humo/cegadora) con rebote físico en Rust y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo.

## Mediano Plazo
- [ ] Ampliar el actualizador Alpha/Release para cachear también paquetes nuevos `.glb` y muestras `.ogg` desde GitHub Releases / Raw en almacenamiento local de Tauri.
- [ ] Desacoplar el catálogo de armas en TypeScript/HUD para añadir nuevas armas (escopeta táctica, subfusil, rifle de precisión) directamente desde `weapons.lua` + `.glb`.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.
