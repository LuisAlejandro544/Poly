# AI Context (`AI_CONTEXT.md`)

Documento de referencia rápida para asistentes de IA y desarrolladores que trabajen sobre este repositorio.

## Arquitectura y Flujo de Datos

1. **Sincronización Alpha Pre-Arranque (`src/main.tsx`) e Inicialización (`FpsEngine.initializeCoreAssets`)**:
   - Antes de montar React o instanciar el motor 3D, `src/main.tsx` hidrata `alphaReleaseUpdater` (`app_data_dir/dlc/alpha-release/`) y `alphaRawUpdater` (`app_data_dir/dlc/alpha/`). Si el usuario activó el canal **Alpha** (`acceptedTerms && enabled`), ejecuta `syncAlphaReleaseBeforeBoot` (y `syncAlphaRawFromGithub` con límite de espera) descargando automáticamente lo último de `alpha-latest` antes de entrar al juego. Si `tactical_core_bg.wasm` cambió en disco, recarga la vista automáticamente (`window.location.reload()` protegido por `sessionStorage`) para reiniciar el motor WebAssembly limpio.
   - Si existe `web/alpha-app.js` + `web/alpha-app.css` validado, inyecta `<style data-alpha-release-css="true">` y ejecuta el módulo ES autocontenido vía `Blob` URL; ante cualquier fallo restaura automáticamente `./App.tsx`.
   - Al entrar al motor 3D, `FpsEngine.initializeCoreAssets` carga `tactical_core_bg.wasm`, evalúa Lua 5.5 (`public/scripts/weapons.lua` y `match_rules.lua`, priorizando Alpha Raw y Alpha Release), decodifica audios `.ogg` en `soundEngine.ts` y carga dinámicamente todos los `.glb` declarados en `WEAPONS` (`weaponsByUrl`) más el mapa y `soldier_bot.glb`.
   - Cada evaluación de scripts (`evaluateScripts` en `src/lua/luaRuntime.ts`) instancia un `LuaEngine` limpio y cierra el anterior tras validar, evitando errores de Lua 5.5 como `global 'WEAPONS' already defined` al recargar parches en vivo.

2. **Arsenal Dinámico (`WEAPONS` en Lua), MG42, Enfunde/Desenfunde y Posturas**:
   - `WeaponId` es `string` y el arsenal completo (`ak47`, `mp40`, `awm`, `mg42`, `glock18` y futuras entradas añadidas en `public/scripts/weapons.lua`) fluye dinámicamente hacia `weaponRigManager.ts`, `ArmoryScreen.tsx`, `PlayingHUD.tsx`, `MatchSetupScreen.tsx` y `TouchControls.tsx`.
   - En modo **Guerra de Trincheras 64 vs 64**, `FpsEngine` restringe el arsenal del jugador exactamente a **1 arma principal elegida + `glock18`**, mientras los bots reciben armas variadas (`ak47`, `mp40`, `awm`, `mg42`, `glock18`).
   - El cambio de arma en `fpsEngine.ts` ejecuta una máquina de estados **`Holster`** -> intercambio de modelo -> **`Draw`** reproduciendo los clips NLA `Holster` y `Draw` de cada `.glb` (con mezcla procedural si falta un clip) y efectos de sonido dedicados.
   - Las posturas del jugador (`stand` `1.54m`, `crouch` `0.98m`, `prone` `0.42m`) ajustan altura de cámara, altura de raycast en Rust (`set_player_eye_height`), velocidad de movimiento, retroceso y dispersión (`computeWeaponSpread`), mientras los bots alternan clips NLA **`Crouch`**, **`Prone`** y **`StandUp`** en `botVisualSync.ts` y visten skins tácticas PBR generadas por `enhanceSoldierBotVisuals`.

3. **Mapas, Sistema de Coordenadas, Colisiones y Superficies Escalables**:
   - Three.js usa `Y` arriba y `-Z` como frente (`yaw = 0` mira hacia `-Z`).
   - **Metropolitano (Escuadrón)**: `blender_scripts/build_metropolitano.py` convierte Blender `(X, Y, Z)` a Three.js `(X, Z, -Y)` y genera `src/game/metropolitanoColliders.json` (46 AABBs en `[-38, 38]`), con 4 edificios con rampas interiores, rampa al techo del Metro (`y = 5.12m`) y pasarelas (`y = 2.65m`) resueltas por `surfacePhysics.ts`.
   - **Trincheras 64 vs 64 (`public/models/trincheras.glb`)**: Cargado bajo demanda con pantalla de carga (`ensureConquestMapLoaded()` en `App.tsx` + `fpsEngine.ts`). `src/game/trincherasLayout.ts` unifica las coordenadas de playa/océano, trincheras excavadas (`-0.92 m`), 7 búnkeres casamata, **7 casas fortificadas** tierra adentro, **6 lanchas anfibias Higgins LCVP** (`HigginsRamp_0..5` animadas al terminar los 10 s de preparación), 189 colisiones (`trincherasColliders.json`) y las 9 zonas de sector (`E`, `A1`–`D2`).

4. **Simulación Dual (`TacticalWorld` Rust WASM vs `TrenchWarfareSimulation` 64 vs 64)**:
   - **Escuadrón Metropolitano (`rust-engine/src/lib.rs`)**: única fuente de verdad para física del jugador (`step_player`, `sync_player_elevation`, `set_player_eye_height`), raycasting (`fire_player_shot`), física de hasta 48 casquillos e **IA Táctica Humana A\*** calibrable mediante `set_ai_profile`.
   - **Guerra de Trincheras 64 vs 64 (`src/game/trenchWarfareEngine.ts` + `src/game/engine/instancedBotRenderer.ts`)**: simula 127 bots + jugador en tiempo real sin asignaciones por frame, renderiza 128 soldados articulados con arma visible y 9 astas de bandera en ~10 draw calls `InstancedMesh`, aplica partida larga a **6000 puntos** (**+5** por eliminación y **+1 cada 7 s** por cada punto ocupado entre `A1`–`D2`), asigna bando aleatorio (`defender` vs `invader`), bloquea el desembarco invasor durante 10 s en cámara cenital (`(0, 152, 34)` proyectada a `ConquestSpawnOverlay.tsx`), mantiene `E` inexpugnable y limita a los defensores a `D1`/`D2` cuando caen `A1`–`C2`.
   - **Control de Bucle (`src/game/fpsEngine.ts`)**: emite snapshots a ~12 Hz y detiene `requestAnimationFrame` en `paused`, `gameover`, `settings`, `loading` y suspensión Android (`shouldRunRenderLoop`), manteniendo ~25 FPS en `title` y `match-setup`.

5. **Almacenamiento Nativo APK, Canal Alpha (Solo Alpha) y Tauri v2**:
   - `src-tauri/src/lib.rs` expone comandos Rust (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats`) consumidos por `src/game/nativeStorageBridge.ts`.
   - `.github/workflows/android-debug-apk.yml` y `.github/workflows/alpha-latest-release.yml` se activan **exclusivamente de forma manual (`workflow_dispatch`)**; `alpha-latest-release.yml` mapea `.wasm`, `alpha-app.js/.css`, `.lua`, `metropolitanoColliders.json`, `.glb` y `.ogg` en `alpha-manifest.json`.
   - `scripts/configure-android-manifest.mjs` parchea `AndroidManifest.xml`, `MainActivity.kt` (inmersivo, `MetropolitanoNativeHttp`, `OnBackPressedCallback`, `metropolitano-lifecycle`, fondo `#0B0E12`), `themes.xml` e íconos adaptativos.
   - `tsconfig.json` está acotado a `"include": ["src"]` y todo script Lua 5.5 con `global` declara `global math, string, table` en cabecera.

