# AI Context (`AI_CONTEXT.md`)

Documento de referencia rápida para asistentes de IA y desarrolladores que trabajen sobre este repositorio.

## Arquitectura y Flujo de Datos

1. **Inicialización (`FpsEngine.initializeCoreAssets`)**:
   - Carga el módulo Rust WASM (`src/wasm/pkg/tactical_core.js`).
   - Inicializa Lua 5.5 (`wasmoon@2.0.0-next.0`) cargando `/scripts/weapons.lua` y `/scripts/match_rules.lua` (o las copias en caché de Alpha Tester Raw desde `localStorage` con respaldo automático a la versión empaquetada si el script experimental falla).
   - Cada evaluación de scripts (`evaluateScripts` en `src/lua/luaRuntime.ts`) instancia un `LuaEngine` limpio y cierra el anterior tras validar, evitando errores de Lua 5.5 como `global 'WEAPONS' already defined` al recargar parches en vivo.
   - Precarga y decodifica las muestras `.ogg` reales en `src/audio/soundEngine.ts`.
   - Carga los `.glb` de `public/models/` vía `GLTFLoader` y prepara `RoomEnvironment` PBR.

2. **Sistema de Coordenadas y Colisiones**:
   - Three.js usa `Y` arriba y `-Z` como frente (`yaw = 0` mira hacia `-Z`).
   - En `blender_scripts/build_metropolitano.py`, Blender `(X, Y, Z)` se convierte a Three.js `(X, Z, -Y)` y genera `src/game/metropolitanoColliders.json` (46 AABBs en `[-38, 38]`).
   - Las 4 casas/edificios están centrados en `(±22, ±14)` con puertas de `2.6m` de ancho en `X = ±16.5, Z = ±14.0`.

3. **Simulación en Rust WASM (`FpsEngine.updateFrame` → `TacticalWorld`)**:
   - **Rust WASM (`rust-engine/src/lib.rs`)**: única fuente de verdad para física del jugador (`step_player`), raycasting contra escenario y hitboxes de bots (`fire_player_shot` con percepción acústica interna), física de hasta 48 casquillos (`spawn_casing` / `get_casing_data`), marcador/reapariciones e **IA Táctica A\*** completa (grilla 72×72 reconstruida automáticamente cuando cambian los colisionadores, *string-pulling*, entrada por puertas a edificios, cobertura que rompe línea de visión, flanqueo, ráfagas y recarga).
   - **Render Three.js (`src/game/fpsEngine.ts`)**: consume `get_bot_data()` (8 floats por bot), `get_events()` (8 floats por evento) y `get_casing_data()` sin asignaciones por frame.
   - **HUD React**: orientado a móvil horizontal (`PlayingHUD.tsx` + `TouchControls.tsx`), recibe snapshots a ~15 Hz (`emitHudSnapshot`).

4. **Canal Alpha Tester (GitHub Raw) y Tauri v2 Android APK Inmersivo**:
   - `src/game/alphaRawUpdater.ts` descarga `public/scripts/weapons.lua`, `public/scripts/match_rules.lua` y `src/game/metropolitanoColliders.json` desde `https://raw.githubusercontent.com/LuisAlejandro544/Poly/main/` solo cuando el usuario acepta explícitamente los términos Alpha en `SettingsScreen.tsx`.
   - `src/game/mobileDeviceBridge.ts` solicita pantalla completa inmersiva, `WakeLock`, orientación `landscape` y vibración háptica.
   - `.github/workflows/android-debug-apk.yml` recompila Rust WASM (`rust-engine`), verifica Lua 5.5 + TypeScript, inicializa Tauri Android, parchea `AndroidManifest.xml`, `MainActivity.kt` (modo inmersivo sin barra de estado/batería ni navegación) y `themes.xml` vía `scripts/configure-android-manifest.mjs`, y genera dos APKs Debug ARM separados en `Actions`: uno de 64 bits (`arm64-v8a`) y otro de 32 bits (`armeabi-v7a`), sin arquitecturas de PC.

5. **Restricciones Importantes**:
   - El servidor de desarrollo siempre corre en `0.0.0.0:3000`.
   - En **Lua 5.5** (`wasmoon@2.0.0-next.0`), declarar `global <nombre>` activa el modo de globales explícitos para todo el chunk; por ello todo script `.lua` que use `global` DEBE declarar `global math, string, table` al inicio para evitar `variable 'math' not declared`, y toda re-evaluación debe usar un `LuaEngine` limpio.
   - Si no hay `rustc`/`wasm-pack` en el entorno local, los cambios en `rust-engine/src/lib.rs` se compilan automáticamente hacia `src/wasm/pkg/` en el workflow de GitHub Actions.
