-- ============================================================================
-- Script Lua 5.5: Definición balística y mecánica extensible de armas
-- Cargado y ejecutado en tiempo real por el motor Lua 5.5 WebAssembly (wasmoon)
-- Para agregar una nueva arma en el futuro, añade una entrada en WEAPONS con
-- su `slot`, `modelUrl`, `soundProfile` y parámetros balísticos.
-- ============================================================================

global math, string, table

global WEAPONS = {
  ak47 = {
    id = "ak47",
    slot = 1,
    name = "AK-47",
    category = "Fusil de Asalto · 7.62x39mm",
    modelUrl = "/models/rifle_762.glb",
    damage = 34,
    headshotMultiplier = 2.4,
    rpm = 600,
    magSize = 30,
    reserveMax = 150,
    reloadDuration = 2.13,
    automatic = true,
    baseSpread = 0.012,
    adsSpread = 0.003,
    moveSpread = 0.028,
    recoilPitch = 0.032,
    recoilYaw = 0.014,
    adsFov = 54,
    drawTime = 0.45,
    holsterTime = 0.25,
    armoryScale = 1.65,
    hipPos = { x = 0.23, y = -0.22, z = -0.44 },
    adsPos = { x = 0.0, y = -0.155, z = -0.35 },
    shellVelocity = { x = 2.6, y = 2.2, z = 0.35 },
    soundProfile = "rifle_762"
  },
  mp40 = {
    id = "mp40",
    slot = 2,
    name = "MP40",
    category = "Subfusil Táctico · 9x19mm",
    modelUrl = "/models/smg_mp40.glb",
    damage = 25,
    headshotMultiplier = 2.1,
    rpm = 540,
    magSize = 32,
    reserveMax = 160,
    reloadDuration = 1.90,
    automatic = true,
    baseSpread = 0.014,
    adsSpread = 0.004,
    moveSpread = 0.020,
    recoilPitch = 0.020,
    recoilYaw = 0.011,
    adsFov = 58,
    drawTime = 0.38,
    holsterTime = 0.22,
    armoryScale = 1.72,
    hipPos = { x = 0.22, y = -0.21, z = -0.42 },
    adsPos = { x = 0.0, y = -0.148, z = -0.33 },
    shellVelocity = { x = 2.3, y = 2.0, z = 0.28 },
    soundProfile = "smg_9mm"
  },
  awm = {
    id = "awm",
    slot = 3,
    name = "AWM .338",
    category = "Rifle Francotirador · .338 Lapua",
    modelUrl = "/models/sniper_338.glb",
    damage = 92,
    headshotMultiplier = 2.5,
    rpm = 56,
    magSize = 5,
    reserveMax = 25,
    reloadDuration = 2.60,
    automatic = false,
    baseSpread = 0.024,
    adsSpread = 0.0005,
    moveSpread = 0.044,
    recoilPitch = 0.068,
    recoilYaw = 0.016,
    adsFov = 28,
    drawTime = 0.55,
    holsterTime = 0.30,
    armoryScale = 1.38,
    hipPos = { x = 0.24, y = -0.23, z = -0.47 },
    adsPos = { x = 0.0, y = -0.165, z = -0.30 },
    shellVelocity = { x = 2.4, y = 2.3, z = 0.42 },
    soundProfile = "sniper_338"
  },
  glock18 = {
    id = "glock18",
    slot = 4,
    name = "Glock 18",
    category = "Pistola Automática · 9x19mm",
    modelUrl = "/models/pistol_9mm.glb",
    damage = 21,
    headshotMultiplier = 2.1,
    rpm = 950,
    magSize = 20,
    reserveMax = 120,
    reloadDuration = 1.60,
    automatic = true,
    baseSpread = 0.016,
    adsSpread = 0.005,
    moveSpread = 0.024,
    recoilPitch = 0.022,
    recoilYaw = 0.011,
    adsFov = 62,
    drawTime = 0.32,
    holsterTime = 0.18,
    armoryScale = 2.65,
    hipPos = { x = 0.21, y = -0.20, z = -0.40 },
    adsPos = { x = 0.0, y = -0.140, z = -0.31 },
    shellVelocity = { x = 2.1, y = 1.9, z = 0.2 },
    soundProfile = "pistol_9mm"
  }
}

global function get_weapon_dps(id)
  local w = WEAPONS[id]
  if not w then return 0 end
  return math.floor(w.damage * (w.rpm / 60.0))
end
