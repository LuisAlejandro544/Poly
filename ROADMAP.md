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
- [x] Workflows GitHub Actions manuales (`workflow_dispatch` obligatorio): `android-debug-apk.yml` (APKs 32/64 bits) y `alpha-latest-release.yml` (detección de cambios contra `alpha-latest` previo: compila solo `.wasm`, `alpha-app.js`/`alpha-app.css` vía `VITE_ALPHA_BUNDLE=true` y activos `.glb`/`.ogg`/Lua modificados).
- [x] Canal **Alpha Tester (GitHub Raw)** en Ajustes para descargar y probar `weapons.lua`, `match_rules.lua` y colisiones desde `main` sin recompilar el APK, con restauración estable en un clic.
- [x] Canal **Alpha Release (`alpha-latest`)** en Ajustes (`AlphaReleasePanel.tsx` + `alphaReleaseUpdater.ts` + `src/main.tsx` + `MetropolitanoNativeHttp`) para descargar incrementalmente por `sha256` hacia disco nativo la UI React compilada (`.js`/`.css`), `.wasm`, modelos `.glb` y audios `.ogg` con validación de cabeceras y respaldo automático al bundle local.
- [x] Optimización térmica y de CPU/GPU móvil: detención total de `requestAnimationFrame` en menús/pausa/suspensión, MSAA desactivado en pantallas táctiles, caché de materiales de bots, luz compartida de fogonazo, caché de línea de visión en Rust IA y perfil `opt-level` optimizado en `src-tauri`.
- [x] Cielo procedural con nubes e iluminación PBR IBL reactiva (`skyAtmosphere.ts`), sombras direccionales `1024px` con recepción en armas/entorno y acabado PBR multicolor (`pbrMaterialEnhancer.ts`) para Glock 18 bitono (Coyote Tan / Nitride / Bronce), vehículos abandonados, edificios y barreras New Jersey.
- [x] Verticalidad escalable y destrucción urbana (`mapDestructionAndClimb.ts` + `surfacePhysics.ts`): rampa colapsada hacia el techo del Metro, pasarelas elevadas, rampas a segundas plantas de edificios, cajas escalonadas, cráteres, barriles y escombros; reinicio completo de munición al reaparecer (`createFullAmmoState`), audio normalizado de Glock 18 (`pistol_9mm_shot.ogg` / `pistol_reload.ogg`), pantalla dedicada de configuración previa a partida (`MatchSetupScreen.tsx`) e IA táctica más humana con 4 niveles de dificultad (`Recluta` a `Élite`), giro suavizado, tiempo de reacción y estremecimiento bajo fuego.

## Corto Plazo (Siguiente Iteración)
- [ ] Compilar y validar en dispositivo físico Android el nuevo Debug APK generado manualmente por GitHub Actions y la descarga desde `alpha-latest`.
- [ ] Postura agachada con botón táctil dedicado y reducción de hitbox/dispersión detrás de barreras New Jersey.
- [ ] Granadas tácticas (fragmentación y humo/cegadora) con rebote físico en Rust y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo.

## Mediano Plazo
- [ ] Desacoplar el catálogo de armas en TypeScript/HUD para añadir nuevas armas directamente desde `weapons.lua` + `.glb` descargados vía `alpha-latest`.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.
