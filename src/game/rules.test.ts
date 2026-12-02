import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReloadComplete,
  canStartReload,
  checkConquestVictory,
  clampFpsLimit,
  computeAccuracyPercent,
  computeWeaponSpread,
  consumeAmmo,
  createFullAmmoState,
  formatBytesLabel,
  formatMatchClock,
  getAlphaCategoryFromPath,
  getAvailableSpawnSectors,
  getBotDifficultyProfile,
  getEffectiveFrameIntervalMs,
  getGraphicsQualityProfile,
  getNextWeaponId,
  isAllowedGithubReleaseUrl,
  isSafeAlphaLogicalPath,
  parseAlphaReleaseManifest,
  sampleWalkableSurfaceHeight,
  sanitizeGameSettings,
  shouldRunRenderLoop,
  stepSectorCapture,
} from './rules';
import { FALLBACK_WEAPONS } from './defaults';
import { TrenchWarfareSimulation } from './trenchWarfareEngine';
import { resolveVerticalClimbStep } from './engine/surfacePhysics';
import type { GameSettings, SectorId, SectorOwner, SectorState, WalkableSurface } from './types';
import type { WeaponSpec } from '../lua/luaRuntime';

const MOCK_AK: WeaponSpec = {
  id: 'ak47',
  slot: 1,
  name: 'AK-47',
  category: 'Fusil',
  modelUrl: '/models/rifle_762.glb',
  damage: 34,
  headshotMultiplier: 2.4,
  rpm: 600,
  magSize: 30,
  reserveMax: 150,
  reloadDuration: 2.13,
  automatic: true,
  baseSpread: 0.012,
  adsSpread: 0.003,
  moveSpread: 0.028,
  recoilPitch: 0.032,
  recoilYaw: 0.014,
  adsFov: 54,
  drawTime: 0.45,
  holsterTime: 0.25,
  armoryScale: 1.65,
  hipPos: { x: 0.23, y: -0.22, z: -0.44 },
  adsPos: { x: 0.0, y: -0.155, z: -0.35 },
  shellVelocity: { x: 2.6, y: 2.2, z: 0.35 },
  soundProfile: 'rifle_762',
  dps: 340,
};

test('consumeAmmo decrements magazine and blocks empty chamber', () => {
  const first = consumeAmmo({ mag: 1, reserve: 30 });
  assert.equal(first.fired, true);
  assert.equal(first.next.mag, 0);

  const empty = consumeAmmo(first.next);
  assert.equal(empty.fired, false);
  assert.equal(empty.next.mag, 0);
});

test('reload validation and ammo transfer obey magazine capacity', () => {
  assert.equal(canStartReload({ mag: 30, reserve: 90 }, 30, false), false);
  assert.equal(canStartReload({ mag: 12, reserve: 0 }, 30, false), false);
  assert.equal(canStartReload({ mag: 12, reserve: 10 }, 30, true), false);
  assert.equal(canStartReload({ mag: 12, reserve: 10 }, 30, false), true);

  const fullReload = applyReloadComplete({ mag: 12, reserve: 90 }, 30);
  assert.deepEqual(fullReload, { mag: 30, reserve: 72 });

  const partialReload = applyReloadComplete({ mag: 10, reserve: 8 }, 30);
  assert.deepEqual(partialReload, { mag: 18, reserve: 0 });
});

test('ADS and crouch/prone stances tighten spread while movement and bloom widen it', () => {
  const hipStand = computeWeaponSpread(MOCK_AK, false, false, 0, 'stand');
  const hipCrouch = computeWeaponSpread(MOCK_AK, false, false, 0, 'crouch');
  const hipProne = computeWeaponSpread(MOCK_AK, false, false, 0, 'prone');
  const adsStill = computeWeaponSpread(MOCK_AK, false, true, 0, 'stand');
  const hipMove = computeWeaponSpread(MOCK_AK, true, false, 0.02, 'stand');
  assert.ok(hipProne < hipCrouch);
  assert.ok(hipCrouch < hipStand);
  assert.ok(adsStill < hipStand);
  assert.ok(hipMove > hipStand);
});

test('accuracy, clock formatting, and extensible weapon cycle behave accurately', () => {
  assert.equal(computeAccuracyPercent(0, 0), 0);
  assert.equal(computeAccuracyPercent(40, 15), 38);
  assert.equal(formatMatchClock(125), '02:05');
  assert.equal(getNextWeaponId('ak47'), 'mp40');
  assert.equal(getNextWeaponId('mp40'), 'awm');
  assert.equal(getNextWeaponId('awm'), 'glock18');
  assert.equal(getNextWeaponId('glock18'), 'ak47');
  assert.equal(getNextWeaponId('glock18', ['ak47', 'mp40', 'awm', 'glock18', 'custom_lmg']), 'custom_lmg');
  assert.equal(getNextWeaponId('custom_lmg', ['ak47', 'mp40', 'awm', 'glock18', 'custom_lmg']), 'ak47');
});

test('graphics quality profiles scale shadows, pixel ratio, and pools safely', () => {
  const low = getGraphicsQualityProfile('low', false, 3);
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.dustVisible, false);
  assert.equal(low.pixelRatio, 0.85);
  assert.equal(low.maxCasings, 12);

  const medium = getGraphicsQualityProfile('medium', false, 3);
  assert.equal(medium.shadowsEnabled, true);
  assert.equal(medium.shadowMapSize, 1024);
  assert.equal(medium.pixelRatio, 1.25);
  assert.equal(medium.shadowUpdateInterval, 3);

  const mobileMedium = getGraphicsQualityProfile('medium', false, 3, true);
  assert.equal(mobileMedium.pixelRatio, 1);
  assert.equal(mobileMedium.shadowUpdateInterval, 3);

  const high = getGraphicsQualityProfile('high', false, 3);
  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowMapSize, 1024);
  assert.equal(high.pixelRatio, 2);

  const mobileHigh = getGraphicsQualityProfile('high', false, 3, true);
  assert.equal(mobileHigh.pixelRatio, 1.5);
  assert.equal(mobileHigh.shadowUpdateInterval, 2);

  const sw = getGraphicsQualityProfile('high', true, 2);
  assert.equal(sw.shadowsEnabled, false);
  assert.equal(sw.pixelRatio, 1);
});

test('render loop pauses when hidden, suspended, paused, or covered by opaque screens', () => {
  assert.equal(shouldRunRenderLoop('playing', false, false), true);
  assert.equal(shouldRunRenderLoop('title', false, false), true);
  assert.equal(shouldRunRenderLoop('match-setup', false, false), true);
  assert.equal(shouldRunRenderLoop('armory', false, false), true);
  assert.equal(shouldRunRenderLoop('paused', false, false), false);
  assert.equal(shouldRunRenderLoop('gameover', false, false), false);
  assert.equal(shouldRunRenderLoop('settings', false, false), false);
  assert.equal(shouldRunRenderLoop('loading', false, false), false);
  assert.equal(shouldRunRenderLoop('playing', true, false), false);
  assert.equal(shouldRunRenderLoop('playing', false, true), false);

  assert.equal(getEffectiveFrameIntervalMs('title', 60, false), 40);
  assert.equal(getEffectiveFrameIntervalMs('match-setup', 60, false), 40);
  assert.equal(getEffectiveFrameIntervalMs('playing', 60, false), 15);
  assert.equal(getEffectiveFrameIntervalMs('playing', 30, false), 31.5);
  assert.equal(getEffectiveFrameIntervalMs('playing', 60, true), 80);
});

test('clampFpsLimit and sanitizeGameSettings enforce valid bounds and migrate botsPerTeam', () => {
  assert.equal(clampFpsLimit(30), 30);
  assert.equal(clampFpsLimit(60), 60);
  assert.equal(clampFpsLimit(120), 60);

  const defaults: GameSettings = {
    gameMode: 'skirmish',
    conquestPrimaryWeapon: 'ak47',
    sensitivity: 1.0,
    fov: 74,
    alliesCount: 4,
    hostilesCount: 5,
    botDifficulty: 'tactical',
    targetScore: 20,
    volume: 0.75,
    touchMode: 'auto',
    graphicsQuality: 'medium',
    fpsLimit: 60,
  };

  const sanitized = sanitizeGameSettings(
    {
      gameMode: 'conquest64',
      conquestPrimaryWeapon: 'mg42',
      sensitivity: 99,
      fov: 10,
      alliesCount: -2,
      hostilesCount: 99,
      botDifficulty: 'veteran',
      graphicsQuality: 'low',
      fpsLimit: 30,
      touchMode: 'always',
    },
    defaults
  );
  assert.equal(sanitized.gameMode, 'conquest64');
  assert.equal(sanitized.conquestPrimaryWeapon, 'mg42');
  assert.equal(sanitized.sensitivity, 2.5);
  assert.equal(sanitized.fov, 60);
  assert.equal(sanitized.alliesCount, 0);
  assert.equal(sanitized.hostilesCount, 8);
  assert.equal(sanitized.botDifficulty, 'veteran');
  assert.equal(sanitized.graphicsQuality, 'low');
  assert.equal(sanitized.fpsLimit, 30);
  assert.equal(sanitized.touchMode, 'always');

  const fallbackPrimary = sanitizeGameSettings(
    { conquestPrimaryWeapon: 'glock18' },
    defaults
  );
  assert.equal(fallbackPrimary.conquestPrimaryWeapon, 'ak47');

  const migrated = sanitizeGameSettings({ botsPerTeam: 3 }, defaults);
  assert.equal(migrated.alliesCount, 3);
  assert.equal(migrated.hostilesCount, 4);
  assert.equal(migrated.botDifficulty, 'tactical');
});

test('createFullAmmoState resets magazine and reserve for extensible Lua weapons on respawn', () => {
  const full = createFullAmmoState({
    ak47: { magSize: 30, reserveMax: 150 },
    mp40: { magSize: 32, reserveMax: 160 },
    awm: { magSize: 5, reserveMax: 25 },
    mg42: { magSize: 100, reserveMax: 300 },
    glock18: { magSize: 20, reserveMax: 120 },
  });
  assert.deepEqual(full, {
    ak47: { mag: 30, reserve: 150 },
    mp40: { mag: 32, reserve: 160 },
    awm: { mag: 5, reserve: 25 },
    mg42: { mag: 100, reserve: 300 },
    glock18: { mag: 20, reserve: 120 },
  });
});

function makeSector(id: SectorId, owner: SectorOwner, locked = false, stronghold = false): SectorState {
  return {
    id,
    label: id,
    subtitle: `Sector ${id}`,
    x: 0,
    z: 0,
    radius: 12,
    owner,
    captureProgress: owner === 'invader' ? 1 : owner === 'defender' ? -1 : 0,
    lockedUncapturable: locked,
    isFinalStronghold: stronghold,
    canPlayerSpawn: false,
  };
}

test('conquest 64vs64 spawn sectors enforce uncapturable E and D1/D2 last-stand rules', () => {
  const sectors: SectorState[] = [
    makeSector('E', 'invader', true, false),
    makeSector('A1', 'invader'),
    makeSector('A2', 'invader'),
    makeSector('B1', 'invader'),
    makeSector('B2', 'invader'),
    makeSector('C1', 'invader'),
    makeSector('C2', 'invader'),
    makeSector('D1', 'defender', false, true),
    makeSector('D2', 'defender', false, true),
  ];

  assert.deepEqual(getAvailableSpawnSectors(sectors, 'defender'), ['D1', 'D2']);
  assert.deepEqual(
    getAvailableSpawnSectors(sectors, 'invader'),
    ['E', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']
  );

  // Punto E debe permanecer bajo dominio invasor incluso con defensores dentro
  const lockedE = stepSectorCapture(sectors[0], 10, 0, 5);
  assert.equal(lockedE.owner, 'invader');
  assert.equal(lockedE.captureProgress, 1);

  // Captura de A1 por invasores cuando dominan en número
  let a1 = makeSector('A1', 'defender');
  for (let i = 0; i < 40; i++) {
    a1 = stepSectorCapture(a1, 0, 4, 0.25);
  }
  assert.equal(a1.owner, 'invader');
  assert.equal(a1.captureProgress, 1);

  // Sin alcanzar 6000 puntos ni conquista total, la partida sigue en curso
  assert.equal(checkConquestVictory(sectors, 5995, 4500, 6000), null);
  // Victoria al alcanzar 6000 puntos
  assert.equal(checkConquestVictory(sectors, 6000, 4500, 6000), 'defender');
  assert.equal(checkConquestVictory(sectors, 5200, 6000, 6000), 'invader');
  // Victoria invasora si captura todos los sectores A1..D2
  const allCaptured = sectors.map((s) => ({ ...s, owner: 'invader' as const }));
  assert.equal(checkConquestVictory(allCaptured, 120, 40, 6000), 'invader');
});

test('conquest 64vs64 simulation awards +5 per elimination and +1 every 7s per occupied point up to 6000', () => {
  const sim = new TrenchWarfareSimulation();
  sim.resetMatch(FALLBACK_WEAPONS, 'tactical', 0.46, 8, 0, 6000, 5, 7, 'defender');
  assert.equal(sim.maxScore, 6000);
  assert.equal(sim.defenderScore, 0);
  assert.equal(sim.invaderScore, 0);

  // Eliminación de jugador otorga +5 puntos al bando contrario
  sim.recordPlayerEliminated();
  assert.equal(sim.invaderScore, 5);

  // Tras 7s con los 8 sectores A1..D2 ocupados por defensores y 0 por invasores -> +8 pts a defensores
  const noopCallbacks = {
    onBotShot: () => {},
    onPlayerDamaged: () => {},
    onPlayerKilled: () => {},
    onKillFeed: () => {},
  };
  for (let i = 0; i < 7; i++) {
    sim.step(1.0, noopCallbacks);
  }
  assert.ok(sim.defenderScore >= 8);
});

test('getBotDifficultyProfile scales reaction, turn speed, accuracy, and damage monotonically', () => {
  const recruit = getBotDifficultyProfile('recruit', 0.46);
  const tactical = getBotDifficultyProfile('tactical', 0.46);
  const veteran = getBotDifficultyProfile('veteran', 0.46);
  const elite = getBotDifficultyProfile('elite', 0.46);

  assert.ok(recruit.accuracy < tactical.accuracy);
  assert.ok(tactical.accuracy < veteran.accuracy);
  assert.ok(veteran.accuracy < elite.accuracy);

  assert.ok(recruit.reactionSec > tactical.reactionSec);
  assert.ok(tactical.reactionSec > veteran.reactionSec);
  assert.ok(veteran.reactionSec > elite.reactionSec);

  assert.ok(recruit.turnSpeedRad < tactical.turnSpeedRad);
  assert.ok(tactical.turnSpeedRad < veteran.turnSpeedRad);
  assert.ok(veteran.turnSpeedRad < elite.turnSpeedRad);
  assert.ok(recruit.damageScale < elite.damageScale);
});

test('walkable surfaces and resolveVerticalClimbStep climb ramps and elevated decks cleanly', () => {
  const ramp: WalkableSurface = {
    minX: -1,
    maxX: 1,
    minZ: 0,
    maxZ: 10,
    yStart: 0,
    yEnd: 4,
    slopeAxis: 'z',
    thickness: 0.3,
    tag: 'test_ramp',
  };
  const midHeight = sampleWalkableSurfaceHeight(ramp, 0, 5);
  assert.equal(midHeight, 2);

  // Al avanzar desde z=0 (h=0) hasta z=1 (h=0.4), dentro de STEP_UP_MAX=0.58, debe subir suavemente
  const stepUp = resolveVerticalClimbStep([ramp], 0, 0, 0, 1, false, true, 1 / 60);
  assert.equal(stepUp.grounded, true);
  assert.ok(Math.abs(stepUp.y - 0.4) < 1e-4);

  // Salto desde una plataforma plana de altura 2.65m debe despegar hacia arriba
  const deck: WalkableSurface = {
    minX: 4,
    maxX: 8,
    minZ: -2,
    maxZ: 2,
    yStart: 2.65,
    yEnd: 2.65,
    slopeAxis: 'flat',
    thickness: 0.3,
    tag: 'test_deck',
  };
  const jump = resolveVerticalClimbStep([deck], 6, 2.65, 0, 0, true, true, 1 / 60);
  assert.equal(jump.grounded, false);
  assert.ok(jump.y > 2.65);
  assert.ok(jump.vy > 7.0);
});

test('alpha-latest manifest parser filters unsafe paths and validates URLs', () => {
  assert.equal(isSafeAlphaLogicalPath('wasm/tactical_core_bg.wasm'), true);
  assert.equal(isSafeAlphaLogicalPath('web/alpha-app.js'), true);
  assert.equal(isSafeAlphaLogicalPath('web/alpha-app.css'), true);
  assert.equal(isSafeAlphaLogicalPath('scripts/weapons.lua'), true);
  assert.equal(isSafeAlphaLogicalPath('config/metropolitanoColliders.json'), true);
  assert.equal(isSafeAlphaLogicalPath('models/metropolitano.glb'), true);
  assert.equal(isSafeAlphaLogicalPath('audio/ak47_shot.ogg'), true);
  assert.equal(isSafeAlphaLogicalPath('../secret.wasm'), false);
  assert.equal(isSafeAlphaLogicalPath('scripts/evil.js'), false);

  assert.equal(getAlphaCategoryFromPath('wasm/tactical_core_bg.wasm'), 'wasm');
  assert.equal(getAlphaCategoryFromPath('web/alpha-app.js'), 'web');
  assert.equal(getAlphaCategoryFromPath('web/alpha-app.css'), 'web');
  assert.equal(getAlphaCategoryFromPath('scripts/weapons.lua'), 'scripts');
  assert.equal(getAlphaCategoryFromPath('config/metropolitanoColliders.json'), 'scripts');
  assert.equal(getAlphaCategoryFromPath('models/rifle_762.glb'), 'models');
  assert.equal(getAlphaCategoryFromPath('audio/ui_click.ogg'), 'audio');
  assert.equal(getAlphaCategoryFromPath('other/file.txt'), null);

  assert.equal(
    isAllowedGithubReleaseUrl('https://github.com/LuisAlejandro544/Poly/releases/download/alpha-latest/tactical_core_bg.wasm'),
    true
  );
  assert.equal(
    isAllowedGithubReleaseUrl('https://api.github.com/repos/LuisAlejandro544/Poly/releases/tags/alpha-latest'),
    true
  );
  assert.equal(isAllowedGithubReleaseUrl('http://github.com/LuisAlejandro544/Poly/releases/download/alpha-latest/a.wasm'), false);
  assert.equal(isAllowedGithubReleaseUrl('https://evil.example.com/a.wasm'), false);

  const parsed = parseAlphaReleaseManifest(
    JSON.stringify({
      tag: 'alpha-latest',
      commitSha: 'abc1234',
      builtAt: '2026-12-01T12:00:00Z',
      files: [
        {
          assetName: 'tactical_core_bg.wasm',
          logicalPath: 'wasm/tactical_core_bg.wasm',
          bytes: 185000,
          sha256: 'a'.repeat(64),
        },
        {
          assetName: '../bad.glb',
          logicalPath: '../bad.glb',
          bytes: 100,
          sha256: null,
        },
      ],
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.tag, 'alpha-latest');
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].assetName, 'tactical_core_bg.wasm');
  assert.equal(formatBytesLabel(512000), '500 KB');
  assert.equal(formatBytesLabel(2 * 1024 * 1024), '2.00 MB');
});
