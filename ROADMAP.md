# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + armas (`AK-47`, `Glock 18`), casquillos y soldado articulado en Blender GLB.
- [x] Motor físico AABB, raycasting y física de casquillos en Rust WebAssembly (`rust-engine/`).
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con soporte estricto `global math, string, table` y editor en vivo de armas y reglas.
- [x] Audio real `.ogg` (CC0) con Web Audio API, variación de tono, atenuación y paneo estéreo 3D.
- [x] IA Táctica A* con entrada a edificios por puertas, uso de coberturas, flanqueo y memoria espacial.
- [x] HUD táctico con minimapa real, hitmarkers, kill feed, Armería 3D y controles táctiles horizontales.
- [x] Empaquetado **Tauri v2** (`src-tauri/`), adaptador móvil (`WakeLock`, orientación horizontal, vibración) y configurador de permisos Android APK (`scripts/configure-android-manifest.mjs`).
- [x] Workflow GitHub Actions (`.github/workflows/android-debug-apk.yml`) con caché para compilar APK Debug automáticamente desde `LuisAlejandro544/Poly`.
- [x] Canal **Alpha Tester (GitHub Raw)** en Ajustes para descargar y probar `weapons.lua`, `match_rules.lua` y colisiones desde `main` sin recompilar el APK, con restauración estable en un clic.

## Corto Plazo (Siguiente Iteración)
- [ ] Descargar y validar en dispositivo físico Android el Debug APK generado por GitHub Actions (con `tactical_core_bg.wasm` recompilado en Rust 1.100.1).
- [ ] Postura agachada (`C` / `Ctrl`) con reducción de hitbox y dispersión detrás de barreras New Jersey.
- [ ] Granadas tácticas (`G`: fragmentación y humo/cegadora) con rebote físico y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo (`Tab`).

## Mediano Plazo
- [ ] Ampliar el actualizador Alpha/Release para cachear también paquetes nuevos `.glb` y muestras `.ogg` desde GitHub Releases / Raw en almacenamiento local de Tauri.
- [ ] Nuevas armas en `weapons.lua` (escopeta táctica, subfusil, rifle de precisión) y paquetes de mapas adicionales.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.
