# AI Context (`AI_CONTEXT.md`)

Documento de referencia rápida para asistentes de IA y desarrolladores que trabajen sobre este repositorio.

## Arquitectura y Flujo de Datos

1. **Sincronización Alpha Pre-Arranque (`src/main.tsx`) e Inicialización (`FpsEngine.initializeCoreAssets`)**:
   - Antes de montar React o instanciar el motor 3D, `src/main.tsx` hidrata `alphaReleaseUpdater` (`app_data_dir/dlc/alpha-release/`) y `alphaRawUpdater` (`app_data_dir/dlc/alpha/`). Si el usuario activó el canal **Alpha** (`acceptedTerms && enabled`), ejecuta `syncAlphaReleaseBeforeBoot` (y `syncAlphaRawFromGithub` con límite de espera) descargando automáticamente lo último de `alpha-latest` antes de entrar al juego. Si `tactical_core_bg.wasm` cambió en disco, recarga la vista automáticamente (`window.location.reload()` protegido por `sessionStorage`) para reiniciar el motor WebAssembly limpio.
   - Si existe `web/alpha-app.js` + `web/alpha-app.css` validado, inyecta `<style data-alpha-release-css="true">` y ejecuta el módulo ES autocontenido vía `Blob` URL; ante cualquier fallo restaura automáticamente `./App.tsx`.
   - Al entrar al motor 3D, `FpsEngine.initializeCoreAssets` carga `tactical_core_bg.wasm`, evalúa Lua 5.5 (`public/scripts/weapons.lua` y `match_rules.lua`, priorizando Alpha Raw y Alpha Release), decodifica audios `.ogg` en `soundEngine.ts` y carga dinámicamente todos los `.glb` declarados en `WEAPONS` (`weaponsByUrl`) más el mapa y `soldier_bot.glb`.
   - Cada evaluación de scripts (`evaluateScripts` en `src/lua/luaRuntime.ts`) instancia un `LuaEngine` limpio y cierra el anterior tras validar, evitando errores de Lua 5.5 como `global 'WEAPONS' already defined` al recargar parches en vivo.

2. **Arsenal Dinámico (`WEAPONS` en Lua), Enfunde/Desenfunde y Posturas**:
   - `WeaponId` es `string` y el arsenal completo (`ak47`, `mp40`, `awm`, `glock18` y futuras entradas añadidas en `public/scripts/weapons.lua`) fluye dinámicamente hacia `weaponRigManager.ts`, `ArmoryScreen.tsx`, `PlayingHUD.tsx` y `TouchControls.tsx`.
   - El cambio de arma en `fpsEngine.ts` ejecuta una máquina de estados **`Holster`** -> intercambio de modelo -> **`Draw`** reproduciendo los clips NLA `Holster` y `Draw` de cada `.glb` (con mezcla procedural si falta un clip) y efectos de sonido dedicados.
   - Las posturas del jugador (`stand` `1.54m`, `crouch` `0.98m`, `prone` `0.42m`) ajustan altura de cámara, altura de raycast en Rust (`set_player_eye_height`), velocidad de movimiento, retroceso y dispersión (`computeWeaponSpread`), mientras los bots alternan clips NLA **`Crouch`**, **`Prone`** y **`StandUp`** en `botVisualSync.ts` y visten skins tácticas PBR generadas por `enhanceSoldierBotVisuals`.

3. **Sistema de Coordenadas, Colisiones y Superficies Escalables**:
   - Three.js usa `Y` arriba y `-Z` como frente (`yaw = 0` mira hacia `-Z`).
   - En `blender_scripts/build_metropolitano.py`, Blender `(X, Y, Z)` se convierte a Three.js `(X, Z, -Y)` y genera `src/game/metropolitanoColliders.json` (46 AABBs en `[-38, 38]`).
   - Las 4 casas/edificios están centrados en `(±22, ±14)` con puertas de `2.6m` e incluyen rampas interiores hacia su segunda planta (`y = 3.78m`), rampa al techo del Metro (`y = 5.12m`), pasarelas elevadas (`y = 2.65m`) y cajas escalonadas resueltas por `src/game/engine/surfacePhysics.ts`.

4. **Simulación en Rust WASM (`FpsEngine.updateFrame` → `TacticalWorld`)**:
   - **Rust WASM (`rust-engine/src/lib.rs`)**: única fuente de verdad para física del jugador (`step_player`, `sync_player_elevation`, `set_player_eye_height`), raycasting (`fire_player_shot`), física de hasta 48 casquillos, marcador/reapariciones (`createFullAmmoState`) e **IA Táctica Humana A\*** calibrable mediante `set_ai_profile`.
   - **Render Three.js (`src/game/fpsEngine.ts`)**: consume `get_bot_data()`, `get_events()` y `get_casing_data()` sin asignaciones por frame; detiene `requestAnimationFrame` en `paused`, `gameover`, `settings`, `loading` y suspensión Android (`shouldRunRenderLoop`), manteniendo ~25 FPS en `title` y `match-setup`.

5. **Almacenamiento Nativo APK, Canal Alpha (Solo Alpha) y Tauri v2**:
   - `src-tauri/src/lib.rs` expone comandos Rust (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats`) consumidos por `src/game/nativeStorageBridge.ts`.
   - `.github/workflows/android-debug-apk.yml` y `.github/workflows/alpha-latest-release.yml` se activan **exclusivamente de forma manual (`workflow_dispatch`)**; `alpha-latest-release.yml` mapea `.wasm`, `alpha-app.js/.css`, `.lua`, `metropolitanoColliders.json`, `.glb` y `.ogg` en `alpha-manifest.json`.
   - `scripts/configure-android-manifest.mjs` parchea `AndroidManifest.xml`, `MainActivity.kt` (inmersivo, `MetropolitanoNativeHttp`, `OnBackPressedCallback`, `metropolitano-lifecycle`, fondo `#0B0E12`), `themes.xml` e íconos adaptativos.
   - `tsconfig.json` está acotado a `"include": ["src"]` y todo script Lua 5.5 con `global` declara `global math, string, table` en cabecera.

