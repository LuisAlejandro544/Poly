# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + armas (`AK-47`, `Glock 18`), casquillos y soldado articulado en Blender GLB.
- [x] Motor físico AABB, raycasting y física de casquillos en Rust WebAssembly (`rust-engine/`).
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con editor en vivo de armas y reglas de partida.
- [x] Audio real `.ogg` (CC0) con Web Audio API, variación de tono, atenuación y paneo estéreo 3D.
- [x] IA Táctica A* con entrada a edificios por puertas, uso de coberturas, flanqueo y memoria espacial.
- [x] HUD táctico con minimapa real, hitmarkers, kill feed, Armería 3D y controles táctiles horizontales.

## Corto Plazo (Siguiente Iteración)
- [ ] Recompilar `src/wasm/pkg/` con Rust 1.100 / `wasm-bindgen 0.2.130` para sincronizar el binario `.wasm` con `rust-engine/src/lib.rs`.
- [ ] Postura agachada (`C` / `Ctrl`) con reducción de hitbox y dispersión detrás de barreras New Jersey.
- [ ] Granadas tácticas (`G`: fragmentación y humo/cegadora) con rebote físico y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo (`Tab`).

## Mediano Plazo
- [ ] Empaquetado nativo multiplataforma con **Tauri v2** (Desktop + Android APK).
- [ ] Actualización dinámica de contenido (*hot-content*) descargando `scripts/*.lua`, `audio/*.ogg` y `models/*.glb` desde GitHub Raw / GitHub Releases sin reinstalar el APK.
- [ ] Nuevas armas en `weapons.lua` (escopeta táctica, subfusil, rifle de precisión) y paquetes de mapas adicionales.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.
