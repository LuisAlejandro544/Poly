# Estructura del Proyecto (`STRUCTURE.md`)

```text
.
├── .github/
│   └── workflows/
│       └── android-debug-apk.yml # CI/CD: Rust WASM + Lua 5.5 + 2 APKs Debug Tauri v2 (64 bits y 32 bits)
├── blender_scripts/              # Generadores Python/Blender para modelos .glb y colisiones
│   ├── common_utils.py           # Utilidades PBR, bmesh y exportador glTF/GLB
│   ├── build_metropolitano.py    # Mapa urbano + exportador de metropolitanoColliders.json
│   ├── build_soldier_bot.py      # Soldado táctico con animaciones NLA (Idle/Run/Shoot/Death)
│   └── build_weapons.py          # Viewmodels AK-47, Glock 18 y casquillo de latón
├── public/
│   ├── audio/                    # Muestras de audio reales CC0 (.ogg) para armas, pasos e impactos
│   ├── models/                   # Activos 3D binarios .glb cargados por Three.js
│   └── scripts/                  # Scripts Lua 5.5 editables en vivo (con `global math, string, table`)
│       ├── weapons.lua           # Estadísticas balísticas y DPS de armas
│       └── match_rules.lua       # Reglas de partida, precisión de bots y fórmula de puntuación
├── rust-engine/                  # Crate Rust (Edition 2024, MSRV 1.100, wasm-bindgen 0.2.130)
│   ├── Cargo.toml
│   └── src/lib.rs                # TacticalWorld: colisiones AABB, raycasting, casquillos e IA táctica A* 72×72
├── scripts/
│   └── configure-android-manifest.mjs # Parchea AndroidManifest.xml, MainActivity.kt inmersivo y themes.xml tras tauri android init
├── src/
│   ├── App.tsx                   # Orquestador de pantallas y ciclo de vida del motor WebGL
│   ├── audio/
│   │   └── soundEngine.ts        # Reproductor Web Audio API sobre muestras .ogg + paneo 3D
│   ├── components/               # UI modular React móvil horizontal (Título, Carga, Armería, Ajustes/Lua/Alpha, HUD, Táctil)
│   ├── game/
│   │   ├── alphaRawUpdater.ts    # Descarga y caché Alpha Tester desde GitHub Raw (LuisAlejandro544/Poly)
│   │   ├── blenderAssetLoader.ts # Cargador cacheado de .glb con clonación de esqueletos
│   │   ├── fpsEngine.ts          # Motor principal Three.js + bucle de render sincronizado con Rust WASM
│   │   ├── metropolitanoColliders.json # 46 cajas AABB sincronizadas con Metropolitano
│   │   ├── mobileDeviceBridge.ts # Puente móvil/APK: pantalla completa, WakeLock, bloqueo horizontal y vibración
│   │   ├── rules.ts / rules.test.ts    # Reglas puras de dispersión, munición y formato de reloj
│   │   └── types.ts              # Tipos compartidos HUD, colisiones, ajustes y entrada virtual
│   ├── lua/
│   │   └── luaRuntime.ts         # Wrapper tipado de wasmoon 2.0 (Lua 5.5 WebAssembly) con estado limpio por evaluación
│   └── wasm/pkg/                 # Salida compilada de wasm-pack consumida por el frontend
├── src-tauri/                    # Shell nativo Tauri v2 (Desktop + Android APK)
│   ├── Cargo.toml                # Dependencias Rust Tauri 2 + tauri-plugin-opener
│   ├── build.rs                  # Script tauri_build
│   ├── tauri.conf.json           # Config Vite port 3000, dist/, Android minSdkVersion 24 y CSP WebGL/WASM
│   ├── capabilities/default.json # Permisos Tauri v2 multiplataforma
│   ├── icons/                    # Íconos generados para Desktop, Android mipmaps, iOS y MSIX
│   └── src/
│       ├── main.rs               # Punto de entrada Desktop
│       └── lib.rs                # Punto de entrada móvil (`#[tauri::mobile_entry_point]`)
├── index.html                    # Entrada HTML y metadatos
├── package.json                  # Dependencias npm y scripts (dev, build, lint, tauri)
├── tsconfig.json                 # Configuración TypeScript
└── vite.config.ts                # Configuración Vite 8 (puerto 3000, host 0.0.0.0)
```
