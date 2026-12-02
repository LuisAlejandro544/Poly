# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación móvil horizontal Android APK (Tauri v2) y web (Vite + React 19 + TypeScript) que renderiza un FPS táctico 3D con Three.js, físicas AABB + balística + **IA Táctica A\*** unificadas en Rust WebAssembly y balanceo dinámico en Lua 5.5 (`wasmoon`), con canal opcional Alpha Tester vía GitHub Raw.

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` (fuentes offline `@fontsource/*`) → `src/App.tsx`
- **Shell Nativo Tauri v2**: `src-tauri/src/lib.rs` (comandos de disco DLC/caché) + `src-tauri/tauri.conf.json` (`frontendDist: ../dist`)
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`, calidad gráfica `low`/`medium`/`high` y límite `30`/`60` FPS)
- **Núcleo Físico e IA Táctica A\***: `rust-engine/src/lib.rs` → `src/wasm/pkg/tactical_core.js` (`TacticalWorld`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/`, pausa en segundo plano)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`, crea estado limpio en cada recarga + respaldo automático Alpha)
- **Almacenamiento Nativo y Ajustes**: `src/game/nativeStorageBridge.ts` + `src/game/settingsStorage.ts` + `src/game/alphaRawUpdater.ts`
- **Puente Móvil / APK Inmersivo**: `src/game/mobileDeviceBridge.ts` + `scripts/configure-android-manifest.mjs` (`AndroidManifest.xml`, `MainActivity.kt` con botón Atrás + `onPause`/`onResume`, `themes.xml` y Adaptive Icon oscuro)
- **CI Android Debug APK**: `.github/workflows/android-debug-apk.yml`

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) recibe `reset_match(allies, hostiles, targetScore, botAccuracy)` y ejecuta en Rust WASM la simulación completa de bots (A* 72×72 + cobertura + combate), jugador, marcador, colisiones, raycasts y casquillos.
- `LuaRuntimeState` requiere `Lua.load({ wasmFile })` + creación de `createState()` nuevo en cada `evaluateScripts()` para evitar el error `global 'WEAPONS' already defined` en Lua 5.5; cada `.lua` con `global` debe incluir `global math, string, table` en cabecera.
- `MainActivity.kt` invoca `window.__METROPOLITANO_HANDLE_BACK__()` al pulsar Atrás y emite `metropolitano-lifecycle` (`pause`/`resume`) para pausar partidas y WebAudio automáticamente.
- `tsconfig.json` debe mantener `"include": ["src"]` para que `npm run lint` no analice archivos binarios `.js` en `src-tauri/target/`.
- `PlayingHUD` espera coordenadas de minimapa en rango `[-38, 38]` (X, Z) consistentes con `metropolitanoColliders.json`, y prioriza controles táctiles ergonómicos móviles sin pistas de teclado/PC en UI.

## Comandos de Validación
```bash
npm run lint
npm run build
npx tauri android build --debug --apk --ci --target aarch64   # APK 64 bits (arm64-v8a)
npx tauri android build --debug --apk --ci --target armv7     # APK 32 bits (armeabi-v7a)
```
