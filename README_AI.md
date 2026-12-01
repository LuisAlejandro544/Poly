# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación SPA (Vite + React 19 + TypeScript) que renderiza un FPS táctico 3D con Three.js, físicas AABB en Rust WebAssembly, balanceo dinámico en Lua 5.5 (`wasmoon`) y pathfinding A* en TypeScript.

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` → `src/App.tsx`
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`)
- **IA Táctica**: `src/game/tacticalAi.ts` (`TacticalAiManager`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/`)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`)
- **Bridge Rust WASM**: `src/wasm/pkg/tactical_core.js` ← compilado desde `rust-engine/src/lib.rs`

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) se instancia con `reset_match(0, 0, ...)` para delegar la IA de bots a `TacticalAiManager` manteniendo colisiones del jugador, raycasts de escenario y casquillos en WASM hasta la próxima compilación de `tactical_core_bg.wasm`.
- `LuaRuntimeState` requiere `Lua.load({ wasmFile })` + `createState()` de `wasmoon 2.0`.
- `PlayingHUD` espera coordenadas de minimapa en rango `[-38, 38]` (X, Z) consistentes con `metropolitanoColliders.json`.

## Comandos de Validación
```bash
npm run lint
npm run build
```
