# AGENTS.md

Guía operativa para agentes de código que trabajen en **Metropolitano: Operación Táctica 3D**.

## Reglas de Trabajo

1. **Verificación obligatoria tras cambios**:
   - Ejecutar `npm run lint` (`tsc --noEmit`) y `npm run build` (`vite build`) antes de dar por terminada cualquier tarea.
   - Si se modifican archivos `.lua`, validar su ejecución directa con `wasmoon` en Node.js.
2. **Sincronización de colisiones y mapa**:
   - Nunca editar manualmente coordenadas en `src/game/metropolitanoColliders.json` si se modifica la geometría en `blender_scripts/build_metropolitano.py`; mantener ambos sincronizados.
   - Tanto `TacticalWorld` (Rust) como `TacticalAiManager` (TypeScript) consumen `metropolitanoColliders.json` como fuente única de verdad (y soportan parches en vivo mediante `FpsEngine.updateCollidersFromJson`).
3. **Rendimiento en el bucle 60fps (`src/game/fpsEngine.ts`)**:
   - Evitar asignaciones de objetos `THREE.Vector3`, `Quaternion` o `Euler` dentro de `updateFrame`; reutilizar las constantes scratch (`_vecA`, `_vecB`, `_vecC`, `_quatA`, `_eulerA`).
   - Mantener la emisión de estado hacia React (`emitHudSnapshot`) limitada (~15 Hz).
4. **Audio y Recursos**:
   - Los sonidos viven en `public/audio/*.ogg` bajo licencia CC0 y se cargan mediante `soundEngine.preloadSounds()`. No introducir dependencias con licencias incompatibles.
5. **Scripts Lua 5.5**:
   - Mantener compatibilidad estricta con `wasmoon@2.0.0-next.0` (Lua 5.5): incluir siempre `global math, string, table` al principio de cualquier chunk que utilice `global`, y probar cualquier cambio contra `src/lua/luaRuntime.ts`.
6. **Tauri v2 y Android APK**:
   - Mantener `src-tauri/gen/` y `src-tauri/target/` fuera de Git (`.gitignore`); cualquier permiso adicional de Android debe agregarse en `scripts/configure-android-manifest.mjs` para que se aplique automáticamente tras `tauri android init`.
   - El canal Alpha Tester (`alphaRawUpdater.ts`) debe exigir aceptación explícita del usuario antes de descargar scripts desde `github.com/LuisAlejandro544/Poly` y nunca romper el arranque si una descarga falla.
7. **Seguridad**:
   - No incrustar secretos ni claves API en el cliente. Cualquier integración externa debe usar variables de entorno documentadas en `.env.example`.
