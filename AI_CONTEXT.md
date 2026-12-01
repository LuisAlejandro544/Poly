# AI Context (`AI_CONTEXT.md`)

Documento de referencia rápida para asistentes de IA y desarrolladores que trabajen sobre este repositorio.

## Arquitectura y Flujo de Datos

1. **Inicialización (`FpsEngine.initializeCoreAssets`)**:
   - Carga el módulo Rust WASM (`src/wasm/pkg/tactical_core.js`).
   - Inicializa Lua 5.5 (`wasmoon@2.0.0-next.0`) cargando `/scripts/weapons.lua` y `/scripts/match_rules.lua`.
   - Precarga y decodifica las muestras `.ogg` reales en `src/audio/soundEngine.ts`.
   - Carga los `.glb` de `public/models/` vía `GLTFLoader` y prepara `RoomEnvironment` PBR.

2. **Sistema de Coordenadas y Colisiones**:
   - Three.js usa `Y` arriba y `-Z` como frente (`yaw = 0` mira hacia `-Z`).
   - En `blender_scripts/build_metropolitano.py`, Blender `(X, Y, Z)` se convierte a Three.js `(X, Z, -Y)` y genera `src/game/metropolitanoColliders.json` (46 AABBs en `[-38, 38]`).
   - Las 4 casas/edificios están centrados en `(±22, ±14)` con puertas de `2.6m` de ancho en `X = ±16.5, Z = ±14.0`.

3. **Reparto de Simulación por Frame (`FpsEngine.updateFrame`)**:
   - **Rust WASM (`TacticalWorld`)**: físicas del jugador (`step_player`), raycasting contra escenario (`fire_player_shot` con `reset_match(0, 0, ...)` para 0 bots WASM en runtime web) y física de hasta 48 casquillos (`spawn_casing` / `get_casing_data`).
   - **IA Táctica TS (`TacticalAiManager`)**: ejecuta A* sobre la grilla `72×72` derivada de `metropolitanoColliders.json`, coordina combate, cobertura, recargas, entrada a edificios y retorna eventos de disparo/daño/bajas hacia `fpsEngine.ts`.
   - **HUD React**: recibe snapshots a ~15 Hz (`emitHudSnapshot`) para evitar re-renders innecesarios a 60 fps.

4. **Restricciones Importantes**:
   - El servidor de desarrollo siempre corre en `0.0.0.0:3000`.
   - Si no hay `rustc`/`wasm-pack` en el entorno, los cambios en `rust-engine/src/lib.rs` no actualizan automáticamente `src/wasm/pkg/tactical_core_bg.wasm` hasta compilar con `wasm-pack`.
   - En `wasmoon 2.0` (Lua 5.5), los scripts que usen la palabra clave `global` activan declaración explícita de globales para ese chunk.
