# Estructura del Proyecto (`STRUCTURE.md`)

```text
.
├── .github/
│   └── workflows/
│       ├── android-debug-apk.yml    # CI manual (workflow_dispatch): Rust WASM + Lua 5.5 + 2 APKs Debug Tauri v2 (64 bits y 32 bits)
│       └── alpha-latest-release.yml # CI manual incremental (workflow_dispatch): compila solo lo nuevo (.wasm, alpha-app.js/css, .lua/.json, .glb/.ogg) en Pre-release alpha-latest
├── blender_scripts/                 # Generadores modulares Python/Blender para modelos .glb y colisiones
│   ├── common_utils.py              # Utilidades PBR, bmesh, pistas NLA y exportador glTF/GLB
│   ├── build_metropolitano.py       # Punto de entrada CLI del mapa urbano Metropolitano
│   ├── build_trincheras.py          # Punto de entrada CLI del mapa Guerra de Trincheras 64vs64
│   ├── build_soldier_bot.py         # Soldado táctico con equipamiento militar y clips NLA (Idle/Run/Shoot/Death/Crouch/Prone/StandUp)
│   ├── build_weapons.py             # Punto de entrada CLI de armas en primera persona y casquillo
│   ├── maps/                        # Librería modular de mapas y coberturas Blender
│   │   ├── __init__.py
│   │   ├── collider_registry.py     # Registro y exportador de AABBs (Blender Z-up → Three.js/Rust Y-up)
│   │   ├── props.py                 # Piezas modulares reutilizables (edificios, vehículos, contenedores, barreras, sacos)
│   │   ├── metropolitano.py         # Ensamblador del mapa Metropolitano + metropolitanoColliders.json
│   │   └── trincheras.py            # Ensamblador de Trincheras 64vs64 (lanchas Higgins, búnkeres, casas y trincheras)
│   └── weapons/                     # Librería modular de viewmodels de armas Blender
│       ├── __init__.py
│       ├── arms.py                  # Brazos y mangas tácticas para postura de rifle o pistola
│       ├── ak47.py                  # Rifle AK-47 (rifle_762.glb) con NLA Idle/Fire/Reload/Draw/Holster
│       ├── mp40.py                  # Subfusil MP40 (smg_mp40.glb) con NLA Idle/Fire/Reload/Draw/Holster
│       ├── awm.py                   # Rifle francotirador AWM .338 (sniper_338.glb) con mira telescópica y cerrojo
│       ├── mg42.py                  # Ametralladora ligera MG42 7.92mm (lmg_mg42.glb) con cinta y bípode
│       ├── glock18.py               # Pistola Glock 18 (pistol_9mm.glb) con NLA Idle/Fire/Reload/Draw/Holster
│       └── shell_casing.py          # Casquillo de latón eyectado (shell_casing.glb)
├── public/
│   ├── audio/                       # Muestras de audio reales CC0 (.ogg) para perfiles de armas, pasos e impactos
│   ├── models/                      # Activos 3D binarios .glb (metropolitano, trincheras, soldier_bot, rifle_762, smg_mp40, sniper_338, lmg_mg42, pistol_9mm, shell_casing)
│   └── scripts/                     # Scripts Lua 5.5 editables en vivo (con `global math, string, table`)
│       ├── weapons.lua              # Estadísticas balísticas y DPS de armas (incluye MG42)
│       └── match_rules.lua          # Reglas de Escuadrón y Conquista 64vs64 (6000 pts, +5 baja, +1/7s por bandera, prep 10s)
├── rust-engine/                     # Crate Rust (Edition 2024, MSRV 1.100, wasm-bindgen 0.2.130)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs                   # Orquestador `TacticalWorld` (#[wasm_bindgen]) + pruebas unitarias
│       ├── types.rs                 # Constantes físicas, estructuras (Aabb, Bot, Casing, BuildingZone) y PRNG
│       ├── physics.rs               # Colisiones circulares/AABB, raycast balístico, LoS y rayo-esfera
│       ├── navigation.rs            # Grilla táctica 72×72, nodos de cobertura/puertas y pathfinding A* con string-pulling
│       ├── bot_ai.rs                # Roles de bots, memoria espacial, percepción acústica, ráfagas y anti-atasco
│       └── casings.rs               # Pool circular de casquillos eyectados con gravedad y rebote
├── scripts/
│   └── configure-android-manifest.mjs # Parchea AndroidManifest.xml, MainActivity.kt (inmersivo, MetropolitanoNativeHttp, Atrás y ciclo de vida), themes.xml e íconos adaptativos
├── src/
│   ├── main.tsx                     # Arranque offline (@fontsource/*), auto-sync Alpha pre-arranque + reinicio auto en cambio WASM y carga de alpha-app.js
│   ├── App.tsx                      # Orquestador de pantallas, estado de partida/armería y motor WebGL
│   ├── hooks/
│   │   └── useAndroidBridge.ts      # Hooks para botón Atrás Android, ciclo de vida (onPause/onResume) y detección táctil/entorno
│   ├── audio/
│   │   └── soundEngine.ts           # Reproductor Web Audio API extensible por soundProfile (.ogg) + efectos desenfunde/enfunde
│   ├── components/                  # UI modular React móvil horizontal
│   │   ├── TitleScreen.tsx          # Pantalla de título con fondo cinemático
│   │   ├── MatchSetupScreen.tsx     # Selección de modo (Metropolitano vs Trincheras 64vs64), arma principal máx. 1 o bots/dificultad
│   │   ├── LoadingScreen.tsx        # Carga de motor WASM/GLB/Lua/Audio y del mapa trincheras.glb
│   │   ├── ConquestSpawnOverlay.tsx # Vista cenital táctica de Conquista 64vs64 (E, A1-D2, espera 10s y reaparición)
│   │   ├── ArmoryScreen.tsx         # Armería 3D dinámica extensible desde Lua con prueba de fuego y recarga
│   │   ├── PlayingHUD.tsx           # Marcador (hasta 6000 pts), banderas de Conquista, vida, selector de armas, postura, mira AWM 10x y killfeed
│   │   ├── TouchControls.tsx        # Controles táctiles FPS móviles (joystick, disparo, recarga, Agachar/Acostar/Saltar, cambio de arma)
│   │   ├── GameModals.tsx           # Modales de Pausa y Fin de Partida (Escuadrón y Conquista 64vs64)
│   │   ├── ControlsModal.tsx        # Guía modal de controles teclado/ratón/táctil (incluye posturas y armas 1-9)
│   │   ├── AlphaReleasePanel.tsx    # Panel Alpha-only de actualización incremental desde Pre-release alpha-latest
│   │   ├── SettingsScreen.tsx       # Contenedor de pestañas de Configuración
│   │   └── settings/                # Pestañas y controles modulares de Ajustes
│   │       ├── RangeControl.tsx     # Control deslizante táctico reutilizable
│   │       ├── EngineSettingsTab.tsx# Gráficos (Baja/Media/Alta), FPS (30/60), cámara y audio
│   │       ├── LuaEditorTab.tsx     # Editor en vivo de scripts Lua 5.5 con validación wasmoon
│   │       └── AlphaRawTab.tsx      # Canal Alpha Tester Raw desde GitHub
│   ├── game/
│   │   ├── alphaRawUpdater.ts       # Descarga y caché Alpha Tester desde GitHub Raw con respaldo en disco nativo
│   │   ├── alphaReleaseUpdater.ts   # Descarga incremental SHA-256 (alpha-app.js/css, .wasm, scripts .lua, .glb, .ogg) y syncAlphaReleaseBeforeBoot
│   │   ├── blenderAssetLoader.ts    # Cargador cacheado dinámico de .glb por URL desde Lua (incluye trincheras.glb bajo demanda)
│   │   ├── defaults.ts              # Configuración inicial (`INITIAL_SETTINGS`), HUD inicial y estadísticas fallback de 5 armas
│   │   ├── fpsEngine.ts             # Bucle Three.js dual (Metropolitano WASM / Trincheras 64vs64), cámara cenital, Holster/Draw y posturas
│   │   ├── trincherasLayout.ts      # Fuente única de sectores (E, A1-D2), lanchas Higgins, trincheras, casas, búnkeres y colisiones
│   │   ├── trincherasColliders.json # 189 cajas AABB sincronizadas con el mapa Trincheras 64vs64
│   │   ├── trenchWarfareEngine.ts   # Simulación táctica 64 vs 64 (127 bots + jugador), armas variadas, banderas y 6000 pts (+5 baja, +1/7s)
│   │   ├── engine/                  # Submódulos Zero-GC del motor 3D FPS
│   │   │   ├── types.ts             # Tipos internos de rigs, posturas de bots, tracers, impactos y opciones
│   │   │   ├── rendererSetup.ts     # Detección SwiftShader/móvil, WebGLRenderer, luces, sombras y niebla
│   │   │   ├── skyAtmosphere.ts     # Domo de cielo procedural (sol, nubes) y cubemap PBR IBL del cielo
│   │   │   ├── pbrMaterialEnhancer.ts # Skins de soldados, UVs triplanares, mapa Trincheras PBR y armas dinámicas
│   │   │   ├── instancedBotRenderer.ts # Renderizado InstancedMesh para 128 combatientes, armas variadas y astas de bandera 3D
│   │   │   ├── mapDestructionAndClimb.ts # Rampas hacia techo Metro/2ª planta, pasarelas, cajas, cráteres y escombros
│   │   │   ├── surfacePhysics.ts    # Físicas verticales de rampas/plataformas y compensación de disparo elevado
│   │   │   ├── vfxPool.ts           # Pool Zero-GC de trazadoras, chispas, polvo, fogonazos y casquillos
│   │   │   ├── weaponRigManager.ts  # Instanciación dinámica y AnimationMixers (Idle/Fire/Reload/Draw/Holster) desde Lua
│   │   │   ├── botVisualSync.ts     # Sincronización visual 3D de bots en Escuadrón con skins militares y clips de postura
│   │   │   └── inputController.ts   # Teclado (1-9, Q, C, Z/Ctrl), rueda, ratón (PointerLock) y entrada táctil
│   │   ├── metropolitanoColliders.json # 46 cajas AABB sincronizadas con Metropolitano
│   │   ├── mobileDeviceBridge.ts    # Puente móvil/APK: pantalla completa, WakeLock, bloqueo horizontal y vibración
│   │   ├── nativeStorageBridge.ts   # Puente de almacenamiento en disco nativo Tauri v2 (texto y binarios) con respaldo IndexedDB/localStorage
│   │   ├── rules.ts / rules.test.ts # Reglas puras de munición/respawn, Conquista 64vs64 (E, A1-D2), perfiles IA y manifiestos alpha-latest
│   │   ├── settingsStorage.ts       # Persistencia de configuración en disco nativo APK + localStorage
│   │   └── types.ts                 # Tipos compartidos HUD, sectores de Conquista, superficies escalables, dificultad IA y entrada virtual
│   ├── lua/
│   │   └── luaRuntime.ts            # Wrapper tipado de wasmoon 2.0 (Lua 5.5 WebAssembly) con estado limpio por evaluación
│   └── wasm/pkg/                    # Salida compilada de wasm-pack consumida por el frontend
├── src-tauri/                       # Shell nativo Tauri v2 (Desktop + Android APK)
│   ├── Cargo.toml                   # Dependencias Rust Tauri 2 + tauri-plugin-opener
│   ├── build.rs                     # Script tauri_build
│   ├── tauri.conf.json              # Config Vite port 3000, dist/, Android minSdkVersion 24 y CSP WebGL/WASM
│   ├── capabilities/default.json    # Permisos Tauri v2 multiplataforma
│   ├── icons/                       # Íconos generados + fondo oscuro #0B0E12 para Adaptive Icon Android
│   └── src/
│       ├── main.rs                  # Punto de entrada Desktop
│       └── lib.rs                   # Punto de entrada móvil + comandos Rust de disco para DLC/caché/ajustes
├── index.html                       # Entrada HTML y metadatos (100% offline, sin fuentes externas)
├── package.json                     # Dependencias npm (@tauri-apps/api, @fontsource/*, etc.) y scripts
├── tsconfig.json                    # Configuración TypeScript acotada a src/ (excluye src-tauri y rust-engine)
└── vite.config.ts                   # Configuración Vite 8 (puerto 3000, host 0.0.0.0 y modo VITE_ALPHA_BUNDLE=true)
```
