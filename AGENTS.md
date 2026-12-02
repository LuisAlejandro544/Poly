# AGENTS.md

Guía operativa para agentes de código que trabajen en **Metropolitano: Operación Táctica 3D**.

## Reglas de Trabajo

1. **Verificación obligatoria tras cambios**:
   - Ejecutar `npm run lint` (`tsc --noEmit`), `npx tsx src/game/rules.test.ts` y `npm run build` (`vite build`) antes de dar por terminada cualquier tarea.
   - Si se modifican archivos `.lua`, validar su ejecución directa con `wasmoon` en Node.js.
2. **Sincronización de colisiones, elevación, armas y mapas**:
   - Nunca editar manualmente coordenadas en `src/game/metropolitanoColliders.json` si se modifica la geometría en `blender_scripts/build_metropolitano.py`; mantener ambos sincronizados.
   - Mantener alineadas las rampas escalables y losas de 2ª planta entre `src/game/engine/mapDestructionAndClimb.ts`, `src/game/engine/surfacePhysics.ts` y `blender_scripts/maps/metropolitano.py`.
   - En **Guerra de Trincheras 64 vs 64 (`conquest64`)**, mantener sincronizados `src/game/trincherasLayout.ts`, `src/game/trincherasColliders.json`, `blender_scripts/maps/trincheras.py` y `public/models/trincheras.glb` (incluidas lanchas `HigginsRamp_0..5`, trincheras excavadas `-0.92 m`, búnkeres, 7 casas rurales y sectores `E`, `A1`–`D2`).
   - Mantener el catálogo de armas extensible en `public/scripts/weapons.lua` (`ak47`, `mp40`, `awm`, `mg42`, `glock18`), sincronizado con los `.glb` de `blender_scripts/weapons/` (incluyendo pistas NLA `Idle`, `Fire`, `Reload`, `Draw` y `Holster`) y los clips `Crouch`/`Prone`/`StandUp` en `blender_scripts/build_soldier_bot.py`.
   - `TacticalWorld` (Rust WASM en `rust-engine/src/lib.rs`) es la única fuente de verdad para colisiones base, raycasting y altura de mira (`set_player_eye_height`) e IA táctica A* en Metropolitano; `TrenchWarfareSimulation` (`src/game/trenchWarfareEngine.ts`) gobierna la escala 64 vs 64 en Trincheras (meta máxima de 6000 puntos: +5 por eliminación y +1 cada 7 segundos por punto ocupado).
3. **Rendimiento en el bucle 60fps (`src/game/fpsEngine.ts`)**:
   - Evitar asignaciones de objetos `THREE.Vector3`, `Quaternion` o `Euler` dentro de `updateFrame` y en `TrenchWarfareSimulation`/`InstancedConquestVisuals`; reutilizar las constantes scratch (`_vecA`, `_vecB`, `_vecC`, `_quatA`, `_eulerA`).
   - Mantener el renderizado de los 128 combatientes en Conquista mediante `InstancedMesh` (`instancedBotRenderer.ts`) sin instanciar 128 `SkinnedMesh` individuales.
   - Mantener la emisión de estado hacia React (`emitHudSnapshot`) limitada (~12 Hz) y respetar `shouldRunRenderLoop` para detener el bucle `requestAnimationFrame` cuando la app está pausada, en segundo plano o en menús sin visor 3D (limitando `title` y `match-setup` a ~25 FPS).
   - El cielo procedural (`skyAtmosphere.ts`) hornea su `PMREM` al inicio sin asignaciones por frame, y `pbrMaterialEnhancer.ts` / `mapDestructionAndClimb.ts` construyen sus texturas compartidas una sola vez al cargar la escena.
4. **Audio y Recursos**:
   - Los sonidos viven en `public/audio/*.ogg` bajo licencia CC0 y se cargan mediante `soundEngine.preloadSounds()`. Mantener la resolución extensible por `soundProfile` (`rifle_762`, `smg_9mm`, `sniper_338`, `lmg_792`, `pistol_9mm`). No introducir dependencias con licencias incompatibles.
5. **Scripts Lua 5.5**:
   - Mantener compatibilidad estricta con `wasmoon@2.0.0-next.0` (Lua 5.5): incluir siempre `global math, string, table` al principio de cualquier chunk que utilice `global`, crear un estado `LuaEngine` limpio por recarga en `src/lua/luaRuntime.ts`, y probar cualquier cambio contra `wasmoon`.
6. **Tauri v2, Android APK, Canal Alpha y Modo Offline**:
   - Mantener `src-tauri/gen/` y `src-tauri/target/` fuera de Git (`.gitignore`) y `tsconfig.json` acotado a `src/` para evitar falsos errores `TS1490` sobre `tauri-codegen-assets/*.js` cacheados.
   - Cualquier permiso, ajuste inmersivo, botón Atrás (`OnBackPressedCallback`), ciclo de vida (`onPause`/`onResume`) o tema oscuro de Android debe agregarse en `scripts/configure-android-manifest.mjs` para que se aplique automáticamente tras `tauri android init`.
   - Mantener las tipografías empaquetadas localmente (`@fontsource/*`) sin enlaces externos en `index.html` y persistir ajustes/Alpha en disco nativo (`src/game/nativeStorageBridge.ts` → `src-tauri/src/lib.rs`).
   - Mostrar exclusivamente el canal **Alpha** en la interfaz y documentación (`alphaRawUpdater.ts` y `alphaReleaseUpdater.ts`). Tras aceptación explícita previa, cuando Alpha está activado, `src/main.tsx` comprueba y descarga lo último automáticamente antes de iniciar el juego y reinicia el motor si cambió `.wasm`, sin romper jamás el arranque offline si una descarga o binario falla.
   - Mantener los workflows de GitHub Actions (`android-debug-apk.yml` y `alpha-latest-release.yml`) configurados únicamente con activación manual (`workflow_dispatch`), compilando en `alpha-latest` únicamente los artefactos nuevos o modificados desde el tag anterior.
7. **Seguridad**:
   - No incrustar secretos ni claves API en el cliente. Cualquier integración externa debe usar variables de entorno documentadas en `.env.example`.
