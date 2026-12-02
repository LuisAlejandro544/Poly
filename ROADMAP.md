# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + gran mapa de guerra **Trincheras (`trincheras.glb`)** con playa en pendiente, océano, red de trincheras excavadas, búnkeres casamata, cráteres, alambre de púas, **7 casas rurales fortificadas** tierra adentro y **6 lanchas anfibias blindadas de hierro tipo Higgins LCVP** con rampa abatible.
- [x] **Modo Guerra de Trincheras 64 vs 64 (`conquest64`)** con carga explícita en `LoadingScreen`, partida larga hasta **6000 puntos** (**+5 puntos** por eliminación y **+1 punto cada 7 segundos** por punto ocupado), bando aleatorio (**Defensor** con 10 s de preparación en tierra o **Invasor** esperando 10 s en vista táctica superior hasta el desembarco), sectores **`A1`–`D2`** (`D1` y `D2` en las casas como último punto posible de reaparición defensora) y punto **`E`** inexpugnable en las lanchas invasoras.
- [x] Renderizado instanciado de **128 combatientes** (`instancedBotRenderer.ts` + `trenchWarfareEngine.ts`) equipados con armas variadas entre aliados y enemigos, más límite de **máx. 1 arma principal + Glock 18** configurable antes de entrar a Conquista.
- [x] Arsenal dinámico en Blender GLB (`AK-47`, `MP40`, `AWM .338`, **ametralladora `MG42`**, `Glock 18`), casquillos y soldado articulado definido en `public/scripts/weapons.lua`, con animaciones `Idle`, `Fire`, `Reload`, `Draw` y `Holster` más mira telescópica mil-dot 10x para **AWM .338**.
- [x] Skins tácticos reales para soldados aliados y hostiles (`enhanceSoldierBotVisuals` + `build_soldier_bot.py`) y sistema completo de posturas (**Agacharse `Crouch`**, **Acostarse `Prone`** y **Levantarse `StandUp`**) sincronizado con `set_player_eye_height` en `rust-engine/src/lib.rs`.
- [x] Motor físico AABB, raycasting, física de casquillos e **IA Táctica A\* 72×72** unificados en Rust WebAssembly (`rust-engine/`).
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con soporte estricto `global math, string, table`, estado limpio por recarga y editor en vivo de armas y reglas.
- [x] Audio real `.ogg` (CC0) con Web Audio API, perfiles dinámicos de sonido (`rifle_762`, `smg_9mm`, `sniper_338`, `lmg_792`, `pistol_9mm`), desenfunde/enfunde y paneo estéreo 3D.
- [x] Empaquetado **Tauri v2** (`src-tauri/`), modo inmersivo real, botón **Atrás**, ciclo de vida Android, almacenamiento nativo en disco y Adaptive Icon.
- [x] Canal **Alpha automático pre-arranque (`src/main.tsx` + `alphaReleaseUpdater.ts` + `alphaRawUpdater.ts`)**: si Alpha está activo, verifica y descarga lo último de `alpha-latest` (incluidos scripts `.lua`/colisiones) antes de entrar a la app y reinicia el motor automáticamente si cambió `.wasm`, con respaldo offline seguro.
- [x] Cielo procedural PBR IBL (`skyAtmosphere.ts`), sombras `1024px`, verticalidad escalable y destrucción urbana (`mapDestructionAndClimb.ts` + `surfacePhysics.ts`), `MatchSetupScreen.tsx` y 4 niveles de dificultad IA humana.

## Corto Plazo (Siguiente Iteración)
- [ ] Compilar el nuevo Debug APK en GitHub Actions y publicar la compilación `alpha-latest` completa con `trincheras.glb`, `lmg_mg42.glb`, `smg_mp40.glb`, `sniper_338.glb`, `soldier_bot.glb` y el nuevo `.wasm`.
- [ ] Granadas tácticas (fragmentación y humo/cegadora) con rebote físico y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo.

## Mediano Plazo
- [ ] Vehículos pesados operativos y rachas tácticas (UAV de reconocimiento, helicóptero de apoyo y artillería).
- [ ] Modo Eliminación por Rondas en mapas nocturnos/desérticos adicionales.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.

