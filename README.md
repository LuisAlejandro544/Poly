# Metropolitano: Operación Táctica 3D

Juego de disparos táctico en primera persona (FPS) 3D móvil en formato horizontal para Android APK (Tauri v2) y navegador, construido con **Three.js**, **Rust WebAssembly**, **Lua 5.5**, **modelos GLB de Blender** y **audio real CC0**.

## Stack Tecnológico

- **Frontend / UI**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`src/App.tsx`, `src/components/`) con tipografías empaquetadas localmente (`@fontsource/*`) para experiencia 100% offline y selector de **Calidad Gráfica (Baja/Media/Alta)** + **Límite de FPS (30/60)** persistentes.
- **Empaquetado Nativo (Tauri v2), Almacenamiento en Disco y Acabado Android**: `src-tauri/` (`tauri 2`, `tauri-plugin-opener 2`, `@tauri-apps/api`) con comandos Rust de disco (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats` en `src-tauri/src/lib.rs`) y `scripts/configure-android-manifest.mjs` para permisos, OpenGL ES 3.0, orientación `sensorLandscape`, modo inmersivo real en `MainActivity.kt`, manejo nativo del botón **Atrás** (`OnBackPressedCallback`), pausa automática en `onPause`/`onResume`, arranque oscuro `#0B0E12` sin destello blanco y Adaptive Icon (`ic_launcher_background.xml` + `ic_launcher_round.xml`).
- **Canal Alpha Tester (GitHub Raw)**: `src/game/alphaRawUpdater.ts` + `src/game/nativeStorageBridge.ts` + pestaña **ALPHA TESTER (RAW)** en Ajustes (`SettingsScreen.tsx`), permitiendo aceptar los riesgos experimentales y descargar en vivo `weapons.lua`, `match_rules.lua` y `metropolitanoColliders.json` desde la rama `main` de `https://github.com/LuisAlejandro544/Poly` con caché persistente en disco nativo del APK sin recompilar.
- **Renderizado 3D**: Three.js (`RoomEnvironment`, PBR, animaciones NLA de Blender, viewmodels, fogonazos, trazadoras e impactos sin GC en `src/game/fpsEngine.ts`) con escalado dinámico de resolución, sombras (`512px`/`1024px`/desactivadas), partículas y pools según la calidad gráfica elegida.
- **Núcleo Físico e IA Táctica A\* (Rust WASM)**: `rust-engine/` (`Edition 2024`, MSRV `1.100`, `wasm-bindgen 0.2.130`) gestiona colisiones AABB contra `metropolitanoColliders.json`, raycasting de escenario y hitboxes, física de casquillos eyectados y la IA táctica A\* completa (grilla 72×72, *string-pulling*, entrada por puertas a las 4 casas, búsqueda de cobertura, flanqueo, ráfagas, recarga y percepción acústica).
- **Scripting en Vivo (Lua 5.5)**: `wasmoon@2.0.0-next.0` ejecutando Lua 5.5 sobre WebAssembly (`public/scripts/weapons.lua`, `public/scripts/match_rules.lua` con declaración `global math, string, table`) creando un estado `LuaEngine` limpio en cada evaluación/parche en vivo para evitar colisiones de globales.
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
3. Inicializa `src-tauri/gen/android` (`npx tauri android init --ci --skip-targets-install`), inyecta permisos, `MainActivity.kt` inmersivo en pantalla completa y temas vía `scripts/configure-android-manifest.mjs`, y compila dos APKs Debug ARM separados limpiando `jniLibs` entre compilaciones (sin arquitecturas x86/x86_64 de PC):
   - **64 bits (`arm64-v8a`)**: `npx tauri android build --debug --apk --ci --target aarch64`
   - **32 bits (`armeabi-v7a`)**: `npx tauri android build --debug --apk --ci --target armv7`
4. Verifica las librerías nativas de cada APK y publica ambos archivos por separado en los **Artifacts** de GitHub Actions (`metropolitano-android-arm64-debug-apk` y `metropolitano-android-armv7-debug-apk`).

## Controles Táctiles (Móvil Horizontal)

- **Joystick Izquierdo**: Desliza para caminar; empuja al borde superior para esprintar automáticamente.
- **Zona Derecha de Mira**: Desliza el pulgar para apuntar con precisión.
- **FUEGO**: Botón principal en la esquina inferior derecha; mantén pulsado y desliza el pulgar para seguir objetivos.
- **MIRA (ADS) / RECARGAR / SALTAR / Cambio de Arma**: Botones ergonómicos agrupados en arco alrededor del pulgar derecho.
