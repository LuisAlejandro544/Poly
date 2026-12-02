# README_AI.md — Guía Técnica Rápida para Agentes y Automatización

## Resumen Ejecutivo
Aplicación móvil horizontal Android APK (Tauri v2) y web (Vite + React 19 + TypeScript) que renderiza un FPS táctico 3D con Three.js, físicas AABB + balística + **IA Táctica A\*** unificadas en Rust WebAssembly y balanceo dinámico extensible de armas y reglas en Lua 5.5 (`wasmoon`), con canal **Alpha** automático pre-arranque (`alpha-latest` + GitHub Raw).

## Puntos de Entrada Clave
- **Inicio Web**: `index.html` → `src/main.tsx` (fuentes offline `@fontsource/*`; si Alpha está activo, ejecuta `syncAlphaReleaseBeforeBoot` / `syncAlphaRawFromGithub` antes de arrancar, reinicia automáticamente si cambió `.wasm`, y arranca `alpha-release/web/alpha-app.js` + `alpha-app.css` desde `Blob` URL con respaldo automático a `src/App.tsx`)
- **Shell Nativo Tauri v2**: `src-tauri/src/lib.rs` (comandos de disco DLC/caché) + `src-tauri/tauri.conf.json` (`frontendDist: ../dist`)
- **Motor 3D**: `src/game/fpsEngine.ts` (`FpsEngine`, modo dual `skirmish`/`conquest64`, carga diferida `ensureConquestMapLoaded`, cámara cenital de despliegue, transición `Holster`->`Draw`, posturas, cielo PBR en `skyAtmosphere.ts`, `pbrMaterialEnhancer.ts`, verticalidad en `mapDestructionAndClimb.ts` + `surfacePhysics.ts`)
- **Guerra de Trincheras 64 vs 64**: `src/game/trenchWarfareEngine.ts` + `src/game/engine/instancedBotRenderer.ts` + `src/game/trincherasLayout.ts` + `src/game/trincherasColliders.json` + `src/components/ConquestSpawnOverlay.tsx` (128 combatientes con armas variadas, meta 6000 pts: +5 por eliminación y +1 cada 7s por punto ocupado, 6 lanchas Higgins LCVP con rampa abatible, 7 casas rurales, sectores `E` inexpugnable + `A1`–`D2`)
- **Núcleo Físico e IA Táctica A\* (Escuadrón)**: `rust-engine/src/lib.rs` → `src/wasm/pkg/tactical_core.js` (`TacticalWorld`)
- **Motor de Audio**: `src/audio/soundEngine.ts` (`TacticalSoundEngine`, `.ogg` CC0 en `public/audio/` + `playGunshot`/`playReloadSequence`/`playWeaponSwitch` extensibles por `soundProfile`: `rifle_762`, `smg_9mm`, `sniper_338`, `lmg_792`, `pistol_9mm`)
- **VM Lua 5.5**: `src/lua/luaRuntime.ts` (`initLuaRuntime`, catálogo dinámico `WEAPONS` incluyendo `ak47`, `mp40`, `awm`, `mg42` y `glock18`, reglas `conquestTeamSize`/`conquestPrepSeconds`/`conquestMaxScore`/`conquestPointsPerKill`/`conquestFlagPointIntervalSec`, estado limpio por recarga y soporte Alpha Release/Raw)
- **Almacenamiento Nativo y Ajustes**: `src/game/nativeStorageBridge.ts` + `src/game/settingsStorage.ts` + `src/game/alphaRawUpdater.ts` + `src/game/alphaReleaseUpdater.ts`
- **Puente Móvil / APK Inmersivo**: `src/game/mobileDeviceBridge.ts` + `scripts/configure-android-manifest.mjs` (`AndroidManifest.xml`, `MainActivity.kt` con `MetropolitanoNativeHttp`, botón Atrás y `onPause`/`onResume`, `themes.xml` y Adaptive Icon oscuro)
- **CI Manuales**: `.github/workflows/android-debug-apk.yml` (APKs 32/64 bits, solo `workflow_dispatch`) y `.github/workflows/alpha-latest-release.yml` (Pre-release `alpha-latest` incremental contra tag previo: compila/empaqueta solo `.wasm`, `alpha-app.js`/`alpha-app.css`, `.lua`, `metropolitanoColliders.json` y `.glb`/`.ogg` modificados, solo `workflow_dispatch`)

## Contratos Críticos
- `TacticalWorld` (`src/wasm/pkg/tactical_core.d.ts`) recibe `reset_match(allies, hostiles, targetScore, botAccuracy)` y, cuando está presente en el `.wasm`, `set_ai_profile(...)`, `sync_player_elevation(y)` y `set_player_eye_height(eyeHeight)`.
- `WeaponId` es `string`; `ArmoryScreen`, `PlayingHUD`, `MatchSetupScreen`, `TouchControls`, `blenderAssetLoader` y `weaponRigManager` leen `weaponOrder` y `WEAPONS` dinámicamente desde Lua (`ak47`, `mp40`, `awm`, `mg42`, `glock18` o cualquier arma futura). En `conquest64` el jugador lleva exactamente `[settings.conquestPrimaryWeapon, 'glock18']`.
- Las reglas puras de sectores de Conquista (`getAvailableSpawnSectors`, `stepSectorCapture`, `checkConquestVictory`) en `src/game/rules.ts` garantizan que `E` sea inexpugnable para invasores, `D1`/`D2` permanezcan como último bastión defensor y la partida larga concluya a los **6000 puntos** (+5 por eliminación, +1 cada 7s por punto ocupado) o por conquista total.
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

