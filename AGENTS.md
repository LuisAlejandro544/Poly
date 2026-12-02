# AGENTS.md

Guía operativa para agentes de código que trabajen en **Metropolitano: Operación Táctica 3D**.

## Reglas de Trabajo

1. **Verificación obligatoria tras cambios**:
   - Ejecutar `npm run lint` (`tsc --noEmit`) y `npm run build` (`vite build`) antes de dar por terminada cualquier tarea.
   - Si se modifican archivos `.lua`, validar su ejecución directa con `wasmoon` en Node.js.
2. **Sincronización de colisiones, elevación y mapa**:
   - Nunca editar manualmente coordenadas en `src/game/metropolitanoColliders.json` si se modifica la geometría en `blender_scripts/build_metropolitano.py`; mantener ambos sincronizados.
   - Mantener alineadas las rampas escalables y losas de 2ª planta entre `src/game/engine/mapDestructionAndClimb.ts`, `src/game/engine/surfacePhysics.ts` y `blender_scripts/maps/metropolitano.py`.
   - `TacticalWorld` (Rust WASM en `rust-engine/src/lib.rs`) es la única fuente de verdad para colisiones base, raycasting e IA táctica A* (consumiendo `metropolitanoColliders.json`, parches en vivo mediante `FpsEngine.updateCollidersFromJson` y perfil humano de dificultad mediante `set_ai_profile`).
3. **Rendimiento en el bucle 60fps (`src/game/fpsEngine.ts`)**:
   - Evitar asignaciones de objetos `THREE.Vector3`, `Quaternion` o `Euler` dentro de `updateFrame`; reutilizar las constantes scratch (`_vecA`, `_vecB`, `_vecC`, `_quatA`, `_eulerA`).
   - Mantener la emisión de estado hacia React (`emitHudSnapshot`) limitada (~12 Hz) y respetar `shouldRunRenderLoop` para detener el bucle `requestAnimationFrame` cuando la app está pausada, en segundo plano o en menús sin visor 3D (limitando `title` y `match-setup` a ~25 FPS).
   - El cielo procedural (`skyAtmosphere.ts`) hornea su `PMREM` al inicio sin asignaciones por frame, y `pbrMaterialEnhancer.ts` / `mapDestructionAndClimb.ts` construyen sus texturas compartidas una sola vez al cargar la escena.
4. **Audio y Recursos**:
   - Los sonidos viven en `public/audio/*.ogg` bajo licencia CC0 y se cargan mediante `soundEngine.preloadSounds()`. No introducir dependencias con licencias incompatibles.
5. **Scripts Lua 5.5**:
   - Mantener compatibilidad estricta con `wasmoon@2.0.0-next.0` (Lua 5.5): incluir siempre `global math, string, table` al principio de cualquier chunk que utilice `global`, crear un estado `LuaEngine` limpio por recarga en `src/lua/luaRuntime.ts`, y probar cualquier cambio contra `wasmoon`.
6. **Tauri v2, Android APK y Modo Offline**:
   - Mantener `src-tauri/gen/` y `src-tauri/target/` fuera de Git (`.gitignore`) y `tsconfig.json` acotado a `src/` para evitar falsos errores `TS1490` sobre `tauri-codegen-assets/*.js` cacheados.
   - Cualquier permiso, ajuste inmersivo, botón Atrás (`OnBackPressedCallback`), ciclo de vida (`onPause`/`onResume`) o tema oscuro de Android debe agregarse en `scripts/configure-android-manifest.mjs` para que se aplique automáticamente tras `tauri android init`.
   - Mantener las tipografías empaquetadas localmente (`@fontsource/*`) sin enlaces externos en `index.html` y persistir ajustes/Alpha en disco nativo (`src/game/nativeStorageBridge.ts` → `src-tauri/src/lib.rs`).
   - Los canales Alpha Tester (`alphaRawUpdater.ts` para Raw y `alphaReleaseUpdater.ts` para `alpha-latest`, incluido el arranque dinámico de `alpha-app.js`/`alpha-app.css` en `src/main.tsx`) deben exigir aceptación explícita del usuario antes de descargar archivos desde `github.com/LuisAlejandro544/Poly` y nunca romper el arranque si una descarga, módulo React o binario experimental falla.
   - Mantener los workflows de GitHub Actions (`android-debug-apk.yml` y `alpha-latest-release.yml`) configurados únicamente con activación manual (`workflow_dispatch`), compilando en `alpha-latest` únicamente los artefactos nuevos o modificados desde el tag anterior.
7. **Seguridad**:
   - No incrustar secretos ni claves API en el cliente. Cualquier integración externa debe usar variables de entorno documentadas en `.env.example`.
