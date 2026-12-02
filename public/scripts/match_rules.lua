-- ============================================================================
-- Script Lua 5.5: Reglas de partida e IA de escuadrones para "Metropolitano"
-- ============================================================================

global math, string, table

global MATCH_RULES = {
  mapName = "Metropolitano",
  mapSubtitle = "Zona Cero · Asalto Urbano",
  mapModelUrl = "/models/metropolitano.glb",
  botModelUrl = "/models/soldier_bot.glb",
  casingModelUrl = "/models/shell_casing.glb",
  alliesCount = 4,
  hostilesCount = 5,
  targetScore = 20,
  respawnDelay = 3.2,
  botAccuracy = 0.46,
  conquestMapModelUrl = "/models/trincheras.glb",
  conquestTeamSize = 64,
  conquestPrepSeconds = 10,
  conquestMaxScore = 6000,
  conquestPointsPerKill = 5,
  conquestFlagPointIntervalSec = 7
}

global function compute_match_rating(kills, deaths, headshots)
  local ratio = kills / math.max(1, deaths)
  local bonus = headshots * 150
  return math.floor(kills * 100 + ratio * 250 + bonus)
end
