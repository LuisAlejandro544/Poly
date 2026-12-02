# Roadmap — Metropolitano: Operación Táctica 3D

## Completado
- [x] Escenario urbano *Metropolitano* + arsenal dinámico en Blender GLB (`AK-47`, `MP40`, `AWM .338`, `Glock 18`), casquillos y soldado articulado.
- [x] Catálogo de armas totalmente desacoplado y extensible en `public/scripts/weapons.lua`, `luaRuntime.ts`, `weaponRigManager.ts`, `ArmoryScreen`, `PlayingHUD` y `TouchControls`: basta añadir una nueva entrada en Lua y su `.glb` para incorporarla sin tocar lógica fija.
- [x] Transiciones reales de **enfunde (`Holster`)** y **desenfunde (`Draw`)** en todas las armas, junto con mira telescópica mil-dot 10x para el rifle **AWM .338**.
- [x] Skins tácticos reales para soldados aliados y hostiles (`enhanceSoldierBotVisuals` + `build_soldier_bot.py`): camuflaje digital/desierto, chaleco Kevlar Cordura, casco con montura NVG, rostro visible con pasamontañas, hombreras, cartucheras, rodilleras y visor IFF.
- [x] Sistema completo de posturas (**Agacharse `Crouch`**, **Acostarse `Prone`** y **Levantarse `StandUp`**) en jugador (teclado + botones táctiles, reducción de dispersión y cámara física) y en clips NLA de soldados, más `set_player_eye_height` en `rust-engine/src/lib.rs`.
- [x] Motor físico AABB, raycasting, física de casquillos e **IA Táctica A\* 72×72** unificados en Rust WebAssembly (`rust-engine/`).
- [x] Runtime Lua 5.5 (`wasmoon 2.0`) con soporte estricto `global math, string, table`, estado limpio por recarga y editor en vivo de armas y reglas.
- [x] Audio real `.ogg` (CC0) con Web Audio API, perfiles dinámicos de sonido (`rifle_762`, `smg_9mm`, `sniper_338`, `pistol_9mm`), desenfunde/enfunde y paneo estéreo 3D.
- [x] Empaquetado **Tauri v2** (`src-tauri/`), modo inmersivo real, botón **Atrás**, ciclo de vida Android, almacenamiento nativo en disco y Adaptive Icon.
- [x] Canal **Alpha automático pre-arranque (`src/main.tsx` + `alphaReleaseUpdater.ts` + `alphaRawUpdater.ts`)**: si Alpha está activo, verifica y descarga lo último de `alpha-latest` (incluidos scripts `.lua`/colisiones) antes de entrar a la app y reinicia el motor automáticamente si cambió `.wasm`, con respaldo offline seguro.
- [x] Cielo procedural PBR IBL (`skyAtmosphere.ts`), sombras `1024px`, verticalidad escalable y destrucción urbana (`mapDestructionAndClimb.ts` + `surfacePhysics.ts`), `MatchSetupScreen.tsx` y 4 niveles de dificultad IA humana.

## Corto Plazo (Siguiente Iteración)
- [ ] Compilar el nuevo Debug APK en GitHub Actions y publicar la compilación `alpha-latest` completa con los modelos `smg_mp40.glb`, `sniper_338.glb`, `soldier_bot.glb` y el nuevo `.wasm`.
- [ ] Granadas tácticas (fragmentación y humo/cegadora) con rebote físico en Rust y reacción de bots.
- [ ] Indicador direccional de daño en el HUD y tabla de puntuaciones en vivo.

## Mediano Plazo
- [ ] Nuevo modo de juego con vehículos operativos, rachas tácticas (UAV, helicóptero de apoyo) y mapas adicionales.
- [ ] Modos de juego adicionales: Capturar Sector y Eliminación por Rondas.

## Largo Plazo
- [ ] Multijugador cooperativo/PvP autoritativo mediante WebSockets / WebRTC.
- [ ] Estadísticas persistentes y perfiles de jugador.

