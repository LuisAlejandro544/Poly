# AGENTS.md

Guía operativa para agentes de código que trabajen en **Metropolitano: Operación Táctica 3D**.

## Reglas de Trabajo

1. **Verificación obligatoria tras cambios**:
   - Ejecutar `npm run lint` (`tsc --noEmit`) y `npm run build` (`vite build`) antes de dar por terminada cualquier tarea.
2. **Sincronización de colisiones y mapa**:
   - Nunca editar manualmente coordenadas en `src/game/metropolitanoColliders.json` si se modifica la geometría en `blender_scripts/build_metropolitano.py`; mantener ambos sincronizados.
   - Tanto `TacticalWorld` (Rust) como `TacticalAiManager` (TypeScript) consumen `metropolitanoColliders.json` como fuente única de verdad.
3. **Rendimiento en el bucle 60fps (`src/game/fpsEngine.ts`)**:
   - Evitar asignaciones de objetos `THREE.Vector3`, `Quaternion` o `Euler` dentro de `updateFrame`; reutilizar las constantes scratch (`_vecA`, `_vecB`, `_vecC`, `_quatA`, `_eulerA`).
   - Mantener la emisión de estado hacia React (`emitHudSnapshot`) limitada (~15 Hz).
4. **Audio y Recursos**:
   - Los sonidos viven en `public/audio/*.ogg` bajo licencia CC0 y se cargan mediante `soundEngine.preloadSounds()`. No introducir dependencias con licencias incompatibles ni URLs externas en tiempo de ejecución sin caché local.
5. **Scripts Lua 5.5**:
   - Mantener compatibilidad con `wasmoon@2.0.0-next.0` (Lua 5.5) y probar cualquier cambio de esquema en `public/scripts/*.lua` contra `src/lua/luaRuntime.ts`.
6. **Seguridad**:
   - No incrustar secretos ni claves API en el cliente. Cualquier integración externa debe usar variables de entorno documentadas en `.env.example`.
