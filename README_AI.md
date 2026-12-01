# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación SPA (Vite + React 19 + TypeScript) y móvil Android APK (Tauri v2) que renderiza un FPS táctico 3D con Three.js, físicas AABB en Rust WebAssembly, balanceo dinámico en Lua 5.5 (`wasmoon`) y pathfinding A* en TypeScript, con canal opcional Alpha Tester vía GitHub Raw.

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` → `src/App.tsx`
- **Shell Nativo Tauri v2**: `src-tauri/src/lib.rs` + `src-tauri/tauri.conf.json` (`frontendDist: ../dist`)
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`)
- **IA Táctica**: `src/game/tacticalAi.ts` (`TacticalAiManager`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/`)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`, con respaldo automático si falla un parche Alpha Raw)
- **Actualizador Alpha Raw**: `src/game/alphaRawUpdater.ts` (`syncAlphaRawFromGithub` → `LuisAlejandro544/Poly` rama `main`)
- **Puente Móvil / APK**: `src/game/mobileDeviceBridge.ts` + `scripts/configure-android-manifest.mjs`
- **Bridge Rust WASM**: `src/wasm/pkg/tactical_core.js` ← compilado desde `rust-engine/src/lib.rs`
- **CI Android Debug APK**: `.github/workflows/android-debug-apk.yml`

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) se instancia con `reset_match(0, 0, ...)` para delegar la IA de bots a `TacticalAiManager` manteniendo colisiones del jugador, raycasts de escenario y casquillos en WASM hasta que CI/local recompile `tactical_core_bg.wasm`.
- `LuaRuntimeState` requiere `Lua.load({ wasmFile })` + `createState()` de `wasmoon 2.0`, y cada archivo `.lua` que use `global` debe declarar `global math, string, table` en cabecera para Lua 5.5.
- `PlayingHUD` espera coordenadas de minimapa en rango `[-38, 38]` (X, Z) consistentes con `metropolitanoColliders.json`.

## Comandos de Validación
```bash
npm run lint
npm run build
npx tauri android build --debug --apk --ci   # En entorno Android SDK/NDK + Rust 1.100.1
```
