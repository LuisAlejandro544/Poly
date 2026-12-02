# Metropolitano: Operación Táctica 3D

Juego de disparos táctico en primera persona (FPS) 3D móvil en formato horizontal para Android APK (Tauri v2) y navegador, construido con **Three.js**, **Rust WebAssembly**, **Lua 5.5**, **modelos GLB de Blender** y **audio real CC0**.

## Stack Tecnológico

- **Frontend / UI y Arsenal Extensible**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (`src/App.tsx`, `src/components/`) con tipografías empaquetadas localmente (`@fontsource/*`), pantalla dedicada previa al despliegue (**`MatchSetupScreen.tsx`**) para alternar entre **Metropolitano (Escuadrón)** y **Guerra de Trincheras 64 vs 64 (Captura de Banderas)**, elegir **arma principal (máx. 1 + Glock 18)** para Conquista o configurar bots/dificultad en Escuadrón, selector de **Calidad Gráfica (Baja/Media/Alta)** + **Límite de FPS (30/60)**, HUD dinámico desacoplado, vista cenital táctica (**`ConquestSpawnOverlay.tsx`**), pantalla de carga dedicada (`LoadingScreen.tsx`) y mira telescópica mil-dot 10x para rifles de francotirador (`adsFov <= 35`).
- **Modo Guerra de Trincheras 64 vs 64 (`conquest64` · `trincheras.glb`)**:
  - **Mapa 3D de gran escala (`public/models/trincheras.glb` + `src/game/trincherasLayout.ts` + `src/game/trincherasColliders.json`)**: Océano con marea, playa en pendiente, **6 lanchas blindadas de desembarco Higgins LCVP** con rampa abatible de hierro (`HigginsRamp_0..5`), red de trincheras excavadas (`-0.92 m`) con parapetos/tablones y rampas, 7 búnkeres casamata de hormigón, cráteres de obús, alambre de púas, erizos checos y **7 casas rurales fortificadas transitables tierra adentro**.
  - **Captura de Banderas y Reaparición por Sectores (`E`, `A1`–`D2`)**: Partida larga hasta **6000 puntos** (**+5 puntos** por cada eliminación y **+1 punto cada 7 segundos** por cada punto ocupado entre `A1`–`D2`). Bando aleatorio al desplegar (**Defensor** en tierra con 10 s de preparación, o **Invasor** esperando 10 s en vista táctica superior antes de bajar las rampas de las lanchas Higgins). **`E`** es la base anfibia inexpugnable de los invasores; **`A1`, `A2`, `B1`, `B2`, `C1`, `C2`, `D1` y `D2`** se disputan en tierra, quedando **`D1` y `D2`** (en las casas) como último bastión de reaparición para los defensores.
  - **Simulación 128 Combatientes (`trenchWarfareEngine.ts` + `instancedBotRenderer.ts`)**: 64 vs 64 soldados renderizados mediante `InstancedMesh` con equipamiento variado por escuadra (`AK-47`, `MP40`, `AWM .338`, `MG42` y `Glock 18`).
- **Arsenal Dinámico (`AK-47`, `MP40`, `AWM .338`, `MG42`, `Glock 18` + futuras armas)**: Todo el catálogo de armas en primera persona, estadísticas balísticas, ranura (`slot`), escalado de Armería y rutas `.glb` se define dinámicamente en `public/scripts/weapons.lua` sin acoplamiento rígido en TypeScript/HUD. Cada arma cuenta con animaciones NLA **`Idle`**, **`Fire`**, **`Reload`**, **`Draw`** (desenfunde) y **`Holster`** (enfunde).
- **Empaquetado Nativo (Tauri v2), Almacenamiento en Disco y Acabado Android**: `src-tauri/` (`tauri 2`, `tauri-plugin-opener 2`, `@tauri-apps/api`) con comandos Rust de disco (`save_dlc_text`, `load_dlc_text`, `save_dlc_bytes`, `load_dlc_bytes`, `delete_dlc_dir`, `get_storage_stats` en `src-tauri/src/lib.rs`) y `scripts/configure-android-manifest.mjs` para permisos, OpenGL ES 3.0, orientación `sensorLandscape`, modo inmersivo real en `MainActivity.kt`, puente HTTP nativo (`MetropolitanoNativeHttp`), manejo nativo del botón **Atrás** (`OnBackPressedCallback`), pausa automática en `onPause`/`onResume`, arranque oscuro `#0B0E12` y Adaptive Icon.
- **Canal Alpha Automático Pre-Arranque (`alpha-latest` y GitHub Raw)**:
  - **Sincronización Automática al Iniciar (`src/main.tsx`)**: Si el usuario activó Alpha en Ajustes, antes de iniciar el juego se comprueba y descarga automáticamente lo último desde `alpha-latest` (y Raw si está activo), **reiniciando el motor automáticamente** si hubo cambio en WebAssembly (`.wasm`), sin requerir descargas manuales por separado ni romper el modo offline si no hay red.
  - **Release (`src/game/alphaReleaseUpdater.ts` + `src/components/AlphaReleasePanel.tsx`)**: descarga incremental por hash SHA-256 desde el Pre-release `alpha-latest` de `alpha-app.js`/`alpha-app.css`, `tactical_core_bg.wasm`, scripts `.lua`/`metropolitanoColliders.json`, modelos `.glb` y audios `.ogg`.
  - **Raw (`src/game/alphaRawUpdater.ts`)**: sincronización en vivo de `weapons.lua`, `match_rules.lua` y `metropolitanoColliders.json` desde la rama `main` de `https://github.com/LuisAlejandro544/Poly`.
- **Renderizado 3D, Skins Militares, Posturas y Verticalidad**: Three.js con cielo procedural e IBL (`skyAtmosphere.ts`), pieles militares PBR en soldados aliados/hostiles (camuflaje digital/desierto, chaleco Kevlar Cordura, rostro visible con pasamontañas, rodilleras, cartucheras y visor IFF táctico en `pbrMaterialEnhancer.ts` + `build_soldier_bot.py`), posturas de **Agacharse (`Crouch`)**, **Acostarse (`Prone`)** y **Levantarse (`StandUp`)** con reducción de silueta/dispersión y altura de cámara física (`1.54m` / `0.98m` / `0.42m`), rampas escalables, pasarelas y destrucción urbana.
- **Núcleo Físico e IA Táctica Humana A\* (Rust WASM)**: `rust-engine/` (`Edition 2024`, MSRV `1.100`, `wasm-bindgen 0.2.130`) gestiona colisiones AABB, raycasting con altura de mira dinámica (`set_player_eye_height`), casquillos e IA táctica A* 72×72 calibrable (`set_ai_profile`, tiempo de reacción, giro suave, cobertura dinámica).
- **Scripting en Vivo (Lua 5.5)**: `wasmoon@2.0.0-next.0` ejecutando Lua 5.5 (`public/scripts/weapons.lua`, `public/scripts/match_rules.lua` con `global math, string, table`) creando un estado `LuaEngine` limpio por recarga.
- **Audio Táctico**: Muestras reales `.ogg` (CC0) en `public/audio/` sintetizadas/adaptadas por perfil (`rifle_762`, `smg_9mm`, `sniper_338`, `lmg_792`, `pistol_9mm`), más efectos de desenfunde/enfunde en `src/audio/soundEngine.ts`.
- **Activos 3D**: Scripts modulares de Blender en `blender_scripts/` generando `.glb` hacia `public/models/` (`rifle_762.glb`, `smg_mp40.glb`, `sniper_338.glb`, `lmg_mg42.glb`, `pistol_9mm.glb`, `soldier_bot.glb`, `metropolitano.glb`, `trincheras.glb`, `shell_casing.glb`).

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

Ambos workflows se ejecutan **únicamente bajo demanda manual (`workflow_dispatch`)**:

1. **`Build Android Debug APK` (`.github/workflows/android-debug-apk.yml`)**: compila `rust-engine`, valida Lua 5.5 + TypeScript y empaqueta los APKs Debug ARM (`arm64-v8a` y `armeabi-v7a`) con `MainActivity.kt` inmersivo + `MetropolitanoNativeHttp`.
2. **`Build Alpha Latest Release` (`.github/workflows/alpha-latest-release.yml`)**: detecta cambios desde el tag `alpha-latest` previo y sube incrementalmente solo lo nuevo (`.wasm`, `alpha-app.js`/`alpha-app.css`, `.lua`, `metropolitanoColliders.json`, `.glb` y `.ogg`) junto con `alpha-manifest.json`.

## Controles (Táctiles y Teclado/Ratón)

- **Joystick Izquierdo / `WASD`**: Desliza para caminar; empuja al borde superior (o `Shift`) para esprintar automáticamente (levanta de postura si estabas agachado/acostado).
- **Zona Derecha de Mira / Ratón**: Apunta con precisión y gira la cámara.
- **Posturas (`AGACHAR` / `ACOSTAR` · teclas `C` / `Z` o `Ctrl`)**: Alterna entre de pie, agachado y acostado reduciendo la dispersión y la altura de cámara; **`SALTAR`/`ARRIBA` (`Espacio`)** levanta al operador o salta si ya está de pie.
- **FUEGO / MIRA (ADS) / RECARGAR / CAMBIAR ARMA (`Q`, rueda o `1`–`9`)**: Con transiciones de **enfunde (`Holster`)** y **desenfunde (`Draw`)** entre `AK-47`, `MP40`, `AWM .338`, `MG42`, `Glock 18` y cualquier arma agregada en Lua (en Conquista 64vs64 se lleva máx. 1 arma principal + Glock 18).

