# Metropolitano: Operación Táctica 3D

Juego de disparos táctico en primera persona (FPS) 3D para navegador y Android APK (Tauri v2), construido con **Three.js**, **Rust WebAssembly**, **Lua 5.5**, **modelos GLB de Blender** y **audio real CC0**.

## Stack Tecnológico

- **Frontend / UI**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`src/App.tsx`, `src/components/`).
- **Empaquetado Nativo (Tauri v2)**: `src-tauri/` (`tauri 2`, `tauri-plugin-opener 2`) con configuración para Desktop y **Android Debug APK** (`scripts/configure-android-manifest.mjs` para permisos `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `MODIFY_AUDIO_SETTINGS`, `VIBRATE`, OpenGL ES 3.0 y orientación `sensorLandscape`).
- **Canal Alpha Tester (GitHub Raw)**: `src/game/alphaRawUpdater.ts` + pestaña **ALPHA TESTER (RAW)** en Ajustes (`SettingsScreen.tsx`), permitiendo aceptar los riesgos experimentales y descargar en vivo `weapons.lua`, `match_rules.lua` y `metropolitanoColliders.json` desde la rama `main` de `https://github.com/LuisAlejandro544/Poly` sin recompilar el APK.
- **Renderizado 3D**: Three.js (`RoomEnvironment`, PBR, animaciones NLA de Blender, viewmodels, fogonazos, trazadoras e impactos sin GC en `src/game/fpsEngine.ts`).
- **Núcleo Físico (Rust WASM)**: `rust-engine/` (`Edition 2024`, MSRV `1.100`, `wasm-bindgen 0.2.130`), colisiones AABB contra `metropolitanoColliders.json`, raycasting de escenario y física de casquillos eyectados (`src/wasm/pkg/`).
- **Scripting en Vivo (Lua 5.5)**: `wasmoon@2.0.0-next.0` ejecutando Lua 5.5 sobre WebAssembly (`public/scripts/weapons.lua`, `public/scripts/match_rules.lua` con declaración explícita `global math, string, table`) y editor en caliente desde Ajustes.
- **IA Táctica A\***: `src/game/tacticalAi.ts` con grilla de navegación 72×72, pathfinding A* con *string-pulling*, entrada por puertas a las 4 casas/edificios, búsqueda de cobertura, asomo (*peek*), flanqueo, memoria de última amenaza vista y percepción acústica.
- **Audio Táctico**: Muestras reales `.ogg` (CC0) en `public/audio/` decodificadas con Web Audio API, atenuación 3D por distancia y paneo estéreo posicional (`src/audio/soundEngine.ts`).
- **Activos 3D**: Scripts reproducibles de Blender en `blender_scripts/` exportando `.glb` hacia `public/models/`.

## Desarrollo Local

```bash
npm install
npm run dev       # Inicia Vite en http://0.0.0.0:3000
npm run lint      # Verificación de tipos TypeScript (tsc --noEmit)
npm run build     # Compila bundle de producción en dist/
```

### Recompilar Rust WASM (requiere `rustup` 1.100+ y `wasm-pack`)

```bash
cd rust-engine
wasm-pack build --target web --out-dir ../src/wasm/pkg
```

### Compilar Android Debug APK con Tauri v2 y GitHub Actions

El repositorio incluye el workflow `.github/workflows/android-debug-apk.yml` con caché de `npm`, Rust (`rust-engine` + `src-tauri`) y Gradle. En cada `push` a `main` o ejecución manual (`workflow_dispatch`):
1. Instala Node 22, JDK 17, Rust `stable` (`1.100+` con targets WASM + Android) y `wasm-pack`.
2. Compila `rust-engine` hacia `src/wasm/pkg/` y valida los scripts Lua 5.5 + `npm run lint`.
3. Inicializa `src-tauri/gen/android` (`npx tauri android init --ci --skip-targets-install`), inyecta los permisos Android mediante `scripts/configure-android-manifest.mjs` y genera el APK Debug (`npx tauri android build --debug --apk --ci`).
4. Publica el `.apk` en los **Artifacts** de la ejecución en GitHub Actions (`metropolitano-android-debug-apk`).

## Controles Principales

- **Moverse**: `W A S D` o flechas · **Esprintar**: `Shift` · **Saltar**: `Espacio`
- **Apuntar / Disparar / ADS**: Ratón (Pointer Lock) · Clic izquierdo disparar · Clic derecho apuntar
- **Recargar / Cambiar arma**: `R` recargar · `1` AK-47 · `2` Glock 18 · `Q` alternar
- **Pausa**: `Esc` o `P`
- **Táctil Horizontal**: Joystick izquierdo (esprinta al empujar al borde) + zona derecha para apuntar/disparar.
