# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación móvil horizontal Android APK (Tauri v2) y web (Vite + React 19 + TypeScript) que renderiza un FPS táctico 3D con Three.js, físicas AABB + balística + **IA Táctica A\*** unificadas en Rust WebAssembly y balanceo dinámico en Lua 5.5 (`wasmoon`), con canal opcional Alpha Tester vía GitHub Raw.

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` (fuentes offline `@fontsource/*`, hidrata `alphaReleaseUpdater` y arranca `alpha-release/web/alpha-app.js` + `alpha-app.css` desde `Blob` URL si está activo, con respaldo automático a `src/App.tsx`)
- **Shell Nativo Tauri v2**: `src-tauri/src/lib.rs` (comandos de disco DLC/caché) + `src-tauri/tauri.conf.json` (`frontendDist: ../dist`)
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`, calidad gráfica `low`/`medium`/`high` con sombras `1024px`, suspensión automática en pausa/menús, domo celeste e IBL en `src/game/engine/skyAtmosphere.ts`, mejora PBR/UV/cromática en `src/game/engine/pbrMaterialEnhancer.ts`, rampas/verticalidad/destrucción en `src/game/engine/mapDestructionAndClimb.ts` y físicas de escalada en `src/game/engine/surfacePhysics.ts`)
- **Núcleo Físico e IA Táctica A\***: `rust-engine/src/lib.rs` → `src/wasm/pkg/tactical_core.js` (`TacticalWorld`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/` incluyendo `pistol_9mm_shot.ogg` y `pistol_reload.ogg` normalizados, pausa en segundo plano)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`, crea estado limpio en cada recarga + respaldo automático Alpha)
- **Almacenamiento Nativo y Ajustes**: `src/game/nativeStorageBridge.ts` (Tauri FS + IndexedDB binario) + `src/game/settingsStorage.ts` + `src/game/alphaRawUpdater.ts` + `src/game/alphaReleaseUpdater.ts`
- **Puente Móvil / APK Inmersivo**: `src/game/mobileDeviceBridge.ts` + `scripts/configure-android-manifest.mjs` (`AndroidManifest.xml`, `MainActivity.kt` con `MetropolitanoNativeHttp`, botón Atrás y `onPause`/`onResume`, `themes.xml` y Adaptive Icon oscuro)
- **CI Manuales**: `.github/workflows/android-debug-apk.yml` (APKs 32/64 bits, solo `workflow_dispatch`) y `.github/workflows/alpha-latest-release.yml` (Pre-release `alpha-latest` incremental contra tag previo: compila solo `.wasm` o `VITE_ALPHA_BUNDLE=true` `alpha-app.js`/`alpha-app.css` y activos modificados, solo `workflow_dispatch`)

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) recibe `reset_match(allies, hostiles, targetScore, botAccuracy)` y, si está presente en el `.wasm` compilado, `set_ai_profile(...)` + `sync_player_elevation(y)` para calibrar reacción humana, velocidad angular de giro, daño y cobertura de bots según `MatchSetupScreen` (`recruit` / `tactical` / `veteran` / `elite`).
- Al reaparecer el jugador tras una eliminación (`!wasAlive && alive` en `fpsEngine.ts`), se restaura automáticamente el cargador y la reserva máxima de todas las armas (`createFullAmmoState`) y se cancela cualquier recarga pendiente.
- `src/main.tsx` ejecuta `bootstrap()` protegido por `window.__METROPOLITANO_ALPHA_BOOTED__`: si la descarga incremental en `alpha-release/web/alpha-app.js` falla o lanza error antes de montar React, registra el fallo en `markAlphaReleaseFallbackError(...)` y monta `./App.tsx` sin romper la app.
- `LuaRuntimeState` requiere `Lua.load({ wasmFile })` + creación de `createState()` nuevo en cada `evaluateScripts()` para evitar el error `global 'WEAPONS' already defined` en Lua 5.5; cada `.lua` con `global` debe incluir `global math, string, table` en cabecera.
- `MainActivity.kt` invoca `window.__METROPOLITANO_HANDLE_BACK__()` al pulsar Atrás, emite `metropolitano-lifecycle` (`pause`/`resume`) y expone `MetropolitanoNativeHttp.fetchBase64()` para descargar assets desde GitHub Releases sin bloqueo CORS en WebView.
- `tsconfig.json` debe mantener `"include": ["src"]` para que `npm run lint` no analice archivos binarios `.js` en `src-tauri/target/`.
- `PlayingHUD` espera coordenadas de minimapa en rango `[-38, 38]` (X, Z) consistentes con `metropolitanoColliders.json`, y prioriza controles táctiles ergonómicos móviles sin pistas de teclado/PC en UI.

## Comandos de Validación
```bash
npm run lint
npm run build
npx tauri android build --debug --apk --ci --target aarch64   # APK 64 bits (arm64-v8a)
npx tauri android build --debug --apk --ci --target armv7     # APK 32 bits (armeabi-v7a)
```
