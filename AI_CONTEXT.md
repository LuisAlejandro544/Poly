# AI Context (`AI_CONTEXT.md`)

Documento de referencia rápida para asistentes de IA y desarrolladores que trabajen sobre este repositorio.

## Arquitectura y Flujo de Datos

1. **Arranque Dinámico (`src/main.tsx`) e Inicialización (`FpsEngine.initializeCoreAssets`)**:
   - En el arranque de la app, `src/main.tsx` hidrata `alphaReleaseUpdater` (`app_data_dir/dlc/alpha-release/`) y, si existen `web/alpha-app.js` + `web/alpha-app.css` validados, inyecta `<style data-alpha-release-css="true">` y ejecuta el módulo ES autocontenido vía `Blob` URL; si ocurre cualquier fallo, registra `markAlphaReleaseFallbackError(...)` y monta automáticamente `./App.tsx` del APK.
   - Al entrar al motor 3D, `FpsEngine.initializeCoreAssets` hidrata `alphaRawUpdater` (`app_data_dir/dlc/alpha/`) y `alphaReleaseUpdater`.
   - Carga el módulo Rust WASM (`src/wasm/pkg/tactical_core.js`), usando `alpha-release/wasm/tactical_core_bg.wasm` si el usuario activó Alpha Release (con respaldo automático al `.wasm` empaquetado si falla).
   - Inicializa Lua 5.5 (`wasmoon@2.0.0-next.0`) cargando `/scripts/weapons.lua` y `/scripts/match_rules.lua` (o las copias en caché de Alpha Tester Raw con respaldo automático a la versión empaquetada si el script experimental falla).
   - Cada evaluación de scripts (`evaluateScripts` en `src/lua/luaRuntime.ts`) instancia un `LuaEngine` limpio y cierra el anterior tras validar, evitando errores de Lua 5.5 como `global 'WEAPONS' already defined` al recargar parches en vivo.
   - Precarga y decodifica las muestras `.ogg` reales en `src/audio/soundEngine.ts` (priorizando overrides descargados de `alpha-latest` cuando existen).
    - Carga los `.glb` de `public/models/` vía `GLTFLoader` (o `loader.parse()` sobre binarios `.glb` de `alpha-latest`), construye el domo de cielo procedural + cubemap IBL del cielo (`src/game/engine/skyAtmosphere.ts`), aplica UVs proyectadas, texturas procedurales y colores por vértice en mapa y armas (`src/game/engine/pbrMaterialEnhancer.ts`), genera la geometría escalable y props de destrucción urbana (`src/game/engine/mapDestructionAndClimb.ts`) y aplica el perfil de calidad gráfica (`low`/`medium`/`high`) y límite de FPS (`30`/`60`).

2. **Sistema de Coordenadas, Colisiones y Superficies Escalables**:
   - Three.js usa `Y` arriba y `-Z` como frente (`yaw = 0` mira hacia `-Z`).
   - En `blender_scripts/build_metropolitano.py`, Blender `(X, Y, Z)` se convierte a Three.js `(X, Z, -Y)` y genera `src/game/metropolitanoColliders.json` (46 AABBs en `[-38, 38]`).
   - Las 4 casas/edificios están centrados en `(±22, ±14)` con puertas de `2.6m` de ancho en `X = ±16.5, Z = ±14.0`, e incluyen rampas interiores hacia su segunda planta (`y = 3.78m`), además de una rampa de paso colapsado al techo del Metro (`y = 5.12m`), 2 pasarelas metálicas elevadas (`y = 2.65m`) y cajas escalonadas resueltas por `src/game/engine/surfacePhysics.ts`.

3. **Simulación en Rust WASM (`FpsEngine.updateFrame` → `TacticalWorld`)**:
   - **Rust WASM (`rust-engine/src/lib.rs`)**: única fuente de verdad para física del jugador (`step_player`, `sync_player_elevation`), raycasting contra escenario y hitboxes de bots (`fire_player_shot` con percepción acústica interna), física de hasta 48 casquillos con reposo automático, marcador/reapariciones (con reinicio completo de munición en cargadores y reserva vía `createFullAmmoState`) e **IA Táctica Humana A\*** calibrable mediante `set_ai_profile` (dificultades `recruit`/`tactical`/`veteran`/`elite` con velocidad angular humana `turn_toward_yaw`, retraso de reacción al avistar objetivo, estremecimiento de puntería al recibir daño y cobertura dinámica).
   - **Render Three.js (`src/game/fpsEngine.ts`)**: consume `get_bot_data()`, `get_events()` y `get_casing_data()` sin asignaciones por frame (interpolando suavemente el giro visual de bots con `turnSpeedRad * dt` en `botVisualSync.ts`); detiene `requestAnimationFrame` en `paused`, `gameover`, `settings`, `loading` y suspensión Android (`shouldRunRenderLoop`), manteniendo el sobrevuelo a ~25 FPS en `title` y `match-setup`.
   - **UI y HUD React**: antes de desplegar, `MatchSetupScreen.tsx` permite configurar Enemigos (`1–8`), Aliados (`0–6`), Dificultad de IA y Objetivo de Bajas (`10–40`); en combate, `PlayingHUD.tsx` + `TouchControls.tsx` reciben snapshots a ~12 Hz (`emitHudSnapshot`).

4. **Almacenamiento Nativo APK, Canales Alpha (Raw y Release `alpha-latest`), Ciclo de Vida Android y Tauri v2**:
   - `src-tauri/src/lib.rs` expone comandos Rust (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats`) bajo `app_data_dir/dlc/` consumidos por `src/game/nativeStorageBridge.ts` (con respaldo `localStorage` + IndexedDB en web).
   - `src/game/alphaRawUpdater.ts` descarga `weapons.lua`, `match_rules.lua` y `metropolitanoColliders.json` desde `https://raw.githubusercontent.com/LuisAlejandro544/Poly/main/` previa aceptación explícita en `SettingsScreen.tsx`.
   - `src/game/alphaReleaseUpdater.ts` + `src/components/AlphaReleasePanel.tsx` descargan de forma **incremental (comparando `sha256` por archivo)** desde el Pre-release `alpha-latest` la app React/UI compilada (`alpha-app.js` + `alpha-app.css`), `tactical_core_bg.wasm`, `.glb` y `.ogg`, usando `MetropolitanoNativeHttp` en `MainActivity.kt` para evitar bloqueos CORS en Android WebView.
   - `.github/workflows/android-debug-apk.yml` y `.github/workflows/alpha-latest-release.yml` se activan **exclusivamente de forma manual (`workflow_dispatch`)**; además `alpha-latest-release.yml` detecta cambios contra el tag `alpha-latest` anterior y solo recompila/sube WASM (`rust-engine/`), React (`VITE_ALPHA_BUNDLE=true`) o los activos `.glb`/`.ogg` modificados, fusionando `alpha-manifest.json`.
   - `scripts/configure-android-manifest.mjs` parchea `AndroidManifest.xml`, `MainActivity.kt` (modo inmersivo, `MetropolitanoNativeHttp`, `OnBackPressedCallback` conectado a `window.__METROPOLITANO_HANDLE_BACK__`, eventos `metropolitano-lifecycle` en `onPause`/`onResume`, WebView oscuro `#0B0E12`), `themes.xml` y el fondo oscuro de Adaptive Icon.
   - `src/main.tsx` importa `@fontsource/*` localmente (sin llamadas externas a Google Fonts) para una experiencia offline completa.

5. **Restricciones Importantes**:
   - El servidor de desarrollo siempre corre en `0.0.0.0:3000`.
   - `tsconfig.json` está acotado a `"include": ["src"]` y excluye `src-tauri` y `rust-engine` para que `npm run lint` (`tsc --noEmit`) no analice archivos `.js` binarios generados en `src-tauri/target/**/tauri-codegen-assets/` cuando se restaura la caché Rust en CI.
   - En **Lua 5.5** (`wasmoon@2.0.0-next.0`), declarar `global <nombre>` activa el modo de globales explícitos para todo el chunk; por ello todo script `.lua` que use `global` DEBE declarar `global math, string, table` al inicio para evitar `variable 'math' not declared`, y toda re-evaluación debe usar un `LuaEngine` limpio.
   - Si no hay `rustc`/`wasm-pack` en el entorno local, los cambios en `rust-engine/src/lib.rs` se compilan automáticamente hacia `src/wasm/pkg/` en el workflow de GitHub Actions.
