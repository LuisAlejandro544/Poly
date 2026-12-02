# Metropolitano: Operación Táctica 3D

Juego de disparos táctico en primera persona (FPS) 3D móvil en formato horizontal para Android APK (Tauri v2) y navegador, construido con **Three.js**, **Rust WebAssembly**, **Lua 5.5**, **modelos GLB de Blender** y **audio real CC0**.

## Stack Tecnológico

- **Frontend / UI**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`src/App.tsx`, `src/components/`) con tipografías empaquetadas localmente (`@fontsource/*`) para experiencia 100% offline y selector de **Calidad Gráfica (Baja/Media/Alta)** + **Límite de FPS (30/60)** persistentes.
- **Empaquetado Nativo (Tauri v2), Almacenamiento en Disco y Acabado Android**: `src-tauri/` (`tauri 2`, `tauri-plugin-opener 2`, `@tauri-apps/api`) con comandos Rust de disco (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats` en `src-tauri/src/lib.rs`) y `scripts/configure-android-manifest.mjs` para permisos, OpenGL ES 3.0, orientación `sensorLandscape`, modo inmersivo real en `MainActivity.kt`, puente HTTP nativo (`MetropolitanoNativeHttp`), manejo nativo del botón **Atrás** (`OnBackPressedCallback`), pausa automática en `onPause`/`onResume`, arranque oscuro `#0B0E12` sin destello blanco y Adaptive Icon (`ic_launcher_background.xml` + `ic_launcher_round.xml`).
- **Canal Alpha Tester (GitHub Raw) y Alpha Release (`alpha-latest`)**:
  - **Raw (`src/game/alphaRawUpdater.ts`)**: pestaña **ALPHA TESTER (RAW)** en Ajustes para descargar en vivo `weapons.lua`, `match_rules.lua` y `metropolitanoColliders.json` desde la rama `main` de `https://github.com/LuisAlejandro544/Poly` sin recompilar.
  - **Release (`src/game/alphaReleaseUpdater.ts` + `src/components/AlphaReleasePanel.tsx` + `src/main.tsx`)**: pestaña **ALPHA RELEASE** en Ajustes para descargar de forma **incremental por hash SHA-256** desde el Pre-release `alpha-latest` la app React compilada (`alpha-app.js` / `alpha-app.css`), el núcleo WebAssembly (`tactical_core_bg.wasm`), modelos `.glb` y audios `.ogg` hacia disco nativo del APK (o IndexedDB en web), con validación de cabeceras y respaldo automático al bundle local.
- **Renderizado 3D**: Three.js (domo de cielo procedural con nubes y sol en `src/game/engine/skyAtmosphere.ts`, cubemap PBR IBL horneado desde el cielo para reflejos dinámicos en armas y carros, mejora cromática/UV procedural para Glock 18 bitono, vehículos y edificios en `src/game/engine/pbrMaterialEnhancer.ts`, sombras direccionales `1024px` con recepción en armas, fogonazos compartidos y pools Zero-GC en `src/game/fpsEngine.ts`) con optimización térmica móvil (pausa automática de `requestAnimationFrame` en menús/segundo plano, MSAA desactivado en móvil y escalado dinámico de `pixelRatio`/sombras).
- **Núcleo Físico e IA Táctica A\* (Rust WASM)**: `rust-engine/` (`Edition 2024`, MSRV `1.100`, `wasm-bindgen 0.2.130`) gestiona colisiones AABB contra `metropolitanoColliders.json`, raycasting de escenario y hitboxes, física de casquillos eyectados (con reposo automático cuando no hay casquillos activos) y la IA táctica A\* completa (grilla 72×72, *string-pulling*, caché temporal de línea de visión entre bots, entrada por puertas a las 4 casas, búsqueda de cobertura, flanqueo, ráfagas, recarga y percepción acústica).
- **Scripting en Vivo (Lua 5.5)**: `wasmoon@2.0.0-next.0` ejecutando Lua 5.5 sobre WebAssembly (`public/scripts/weapons.lua`, `public/scripts/match_rules.lua` con declaración `global math, string, table`) creando un estado `LuaEngine` limpio en cada evaluación/parche en vivo para evitar colisiones de globales.
- **Audio Táctico**: Muestras reales `.ogg` (CC0) en `public/audio/` decodificadas con Web Audio API, atenuación 3D por distancia y paneo estéreo posicional (`src/audio/soundEngine.ts`).
- **Activos 3D**: Scripts reproducibles de Blender en `blender_scripts/` exportando `.glb` hacia `public/models/`.

## Desarrollo Local

```bash
npm install
npm run dev       # Inicia Vite en http://0.0.0.0:3000
npm run lint      # Verificación de tipos TypeScript (tsc --noEmit)
npm run build     # Compila bundle de producción en dist/
VITE_ALPHA_BUNDLE=true npm run build  # Compila paquete modular único alpha-app.js + alpha-app.css
```

### Recompilar Rust WASM (requiere `rustup` 1.100+ y `wasm-pack`)

```bash
cd rust-engine
wasm-pack build --target web --out-dir ../src/wasm/pkg
```

### Compilar Android Debug APK y Paquete `alpha-latest` con GitHub Actions (100% Manual)

Ambos workflows del repositorio se ejecutan **únicamente bajo demanda manual (`workflow_dispatch`)** para evitar compilaciones automáticas innecesarias:

1. **`Build Android Debug APK` (`.github/workflows/android-debug-apk.yml`)**:
   - Instala Node 22, JDK 17, Rust `stable` (`1.100+` con targets WASM + Android) y `wasm-pack`.
   - Compila `rust-engine` hacia `src/wasm/pkg/` y valida los scripts Lua 5.5 + `npm run lint`.
   - Inicializa `src-tauri/gen/android` (`npx tauri android init --ci --skip-targets-install`), inyecta permisos, `MainActivity.kt` inmersivo + `MetropolitanoNativeHttp` y temas vía `scripts/configure-android-manifest.mjs`, y compila dos APKs Debug ARM separados limpiando `jniLibs` entre compilaciones (sin arquitecturas x86/x86_64 de PC):
     - **64 bits (`arm64-v8a`)**: `npx tauri android build --debug --apk --ci --target aarch64`
     - **32 bits (`armeabi-v7a`)**: `npx tauri android build --debug --apk --ci --target armv7`
   - Verifica las librerías nativas de cada APK y los publica en **Artifacts** (`metropolitano-android-arm64-debug-apk` y `metropolitano-android-armv7-debug-apk`).

2. **`Build Alpha Latest Release` (`.github/workflows/alpha-latest-release.yml`)**:
   - También se activa **solo manualmente (`workflow_dispatch`)**, con opción `force_rebuild_all` para forzar reconstrucción total si se necesita.
   - Compara el tag `alpha-latest` previo contra `HEAD` (`detect-changes`) y **solo compila y sube lo que cambió**:
     - Compila `rust-engine` hacia WebAssembly únicamente si cambió `rust-engine/` (o en la primera ejecución).
     - Compila React/UI en un módulo ES autocontenido (`alpha-app.js` + `alpha-app.css` vía `VITE_ALPHA_BUNDLE=true`) únicamente si cambió `src/`, `index.html`, `package.json`, `vite.config.ts` o `rust-engine/` (reutilizando el glue `tactical_core*` del release si Rust no cambió).
     - Empaqueta solo los `.glb`, `.ogg`, `.lua` y `metropolitanoColliders.json` nuevos o modificados, fusiona sus hashes SHA-256 con el `alpha-manifest.json` anterior y los publica con `--clobber` en el Pre-release **`alpha-latest`**.

## Controles Táctiles (Móvil Horizontal)

- **Joystick Izquierdo**: Desliza para caminar; empuja al borde superior para esprintar automáticamente.
- **Zona Derecha de Mira**: Desliza el pulgar para apuntar con precisión.
- **FUEGO**: Botón principal en la esquina inferior derecha; mantén pulsado y desliza el pulgar para seguir objetivos.
- **MIRA (ADS) / RECARGAR / SALTAR / Cambio de Arma**: Botones ergonómicos agrupados en arco alrededor del pulgar derecho.
