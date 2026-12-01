-- ============================================================================
-- Script Lua 5.5: Definición balística y mecánica de armas
-- Cargado y ejecutado en tiempo real por el motor Lua 5.5 WebAssembly (wasmoon)
-- ============================================================================

global math, string, table

global WEAPONS = {
  ak47 = {
    id = "ak47",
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
    shellVelocity = { x = 2.6, y = 2.2, z = 0.35 },
    soundProfile = "rifle_762"
  },
  glock18 = {
    id = "glock18",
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
    shellVelocity = { x = 2.1, y = 1.9, z = 0.2 },
    soundProfile = "pistol_9mm"
  }
}

global function get_weapon_dps(id)
  local w = WEAPONS[id]
  if not w then return 0 end
  return math.floor(w.damage * (w.rpm / 60.0))
end
