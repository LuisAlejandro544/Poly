# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación móvil horizontal Android APK (Tauri v2) y web (Vite + React 19 + TypeScript) que renderiza un FPS táctico 3D con Three.js, físicas AABB + balística + **IA Táctica A\*** unificadas en Rust WebAssembly y balanceo dinámico extensible de armas y reglas en Lua 5.5 (`wasmoon`), con canal **Alpha** automático pre-arranque (`alpha-latest` + GitHub Raw).

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` (fuentes offline `@fontsource/*`; si Alpha está activo, ejecuta `syncAlphaReleaseBeforeBoot` / `syncAlphaRawFromGithub` antes de arrancar, reinicia automáticamente si cambió `.wasm`, y arranca `alpha-release/web/alpha-app.js` + `alpha-app.css` desde `Blob` URL con respaldo automático a `src/App.tsx`)
- **Shell Nativo Tauri v2**: `src-tauri/src/lib.rs` (comandos de disco DLC/caché) + `src-tauri/tauri.conf.json` (`frontendDist: ../dist`)
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`, calidad gráfica, suspensión térmica, transición `Holster` -> cambio -> `Draw`, posturas `stand`/`crouch`/`prone`, domo celeste e IBL en `skyAtmosphere.ts`, skins de soldados y armas PBR en `pbrMaterialEnhancer.ts`, verticalidad en `mapDestructionAndClimb.ts` + `surfacePhysics.ts`)
- **Núcleo Físico e IA Táctica A\***: `rust-engine/src/lib.rs` → `src/wasm/pkg/tactical_core.js` (`TacticalWorld`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/` + `playGunshot`/`playReloadSequence`/`playWeaponSwitch` extensibles por `soundProfile`)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`, catálogo dinámico de armas `WEAPONS` incluyendo `ak47`, `mp40`, `awm` y `glock18`, estado limpio por recarga y soporte Alpha Release/Raw)
- **Almacenamiento Nativo y Ajustes**: `src/game/nativeStorageBridge.ts` + `src/game/settingsStorage.ts` + `src/game/alphaRawUpdater.ts` + `src/game/alphaReleaseUpdater.ts`
- **Puente Móvil / APK Inmersivo**: `src/game/mobileDeviceBridge.ts` + `scripts/configure-android-manifest.mjs` (`AndroidManifest.xml`, `MainActivity.kt` con `MetropolitanoNativeHttp`, botón Atrás y `onPause`/`onResume`, `themes.xml` y Adaptive Icon oscuro)
- **CI Manuales**: `.github/workflows/android-debug-apk.yml` (APKs 32/64 bits, solo `workflow_dispatch`) y `.github/workflows/alpha-latest-release.yml` (Pre-release `alpha-latest` incremental contra tag previo: compila/empaqueta solo `.wasm`, `alpha-app.js`/`alpha-app.css`, `.lua`, `metropolitanoColliders.json` y `.glb`/`.ogg` modificados, solo `workflow_dispatch`)

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) recibe `reset_match(allies, hostiles, targetScore, botAccuracy)` y, cuando está presente en el `.wasm`, `set_ai_profile(...)`, `sync_player_elevation(y)` y `set_player_eye_height(eyeHeight)`.
- `WeaponId` es `string`; `ArmoryScreen`, `PlayingHUD`, `TouchControls`, `blenderAssetLoader` y `weaponRigManager` leen `weaponOrder` y `WEAPONS` dinámicamente desde Lua (`ak47`, `mp40`, `awm`, `glock18` o cualquier arma futura).
- Al reaparecer el jugador tras una eliminación (`!wasAlive && alive` en `fpsEngine.ts`), se restaura munición completa (`createFullAmmoState`), se reinicia la postura a `stand` y se cancela cualquier recarga o enfunde pendiente.
- `src/main.tsx` ejecuta `bootstrap()` protegido por `window.__METROPOLITANO_ALPHA_BOOTED__` y `sessionStorage` anti-bucle al reiniciar por cambios `.wasm`: si `alpha-release/web/alpha-app.js` falla o no hay red, monta `./App.tsx` sin bloquear el juego offline.
- `LuaRuntimeState` requiere creación de `createState()` nuevo en cada `evaluateScripts()` y cada `.lua` con `global` debe declarar `global math, string, table` en cabecera.
- `tsconfig.json` debe mantener `"include": ["src"]` para que `npm run lint` no analice archivos binarios `.js` en `src-tauri/target/`.

## Comandos de Validación
```bash
npm run lint
npm run build
npx tsx src/game/rules.test.ts
npx tauri android build --debug --apk --ci --target aarch64   # APK 64 bits (arm64-v8a)
npx tauri android build --debug --apk --ci --target armv7     # APK 32 bits (armeabi-v7a)
```

