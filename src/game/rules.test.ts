import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReloadComplete,
  canStartReload,
  clampFpsLimit,
  computeAccuracyPercent,
  computeWeaponSpread,
  consumeAmmo,
  formatMatchClock,
  getGraphicsQualityProfile,
  getNextWeaponId,
  sanitizeGameSettings,
} from './rules';
import type { GameSettings } from './types';
import type { WeaponSpec } from '../lua/luaRuntime';

const MOCK_AK: WeaponSpec = {
  id: 'ak47',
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

test('ADS tightens spread while movement and bloom widen it', () => {
  const hipStill = computeWeaponSpread(MOCK_AK, false, false, 0);
  const adsStill = computeWeaponSpread(MOCK_AK, false, true, 0);
  const hipMove = computeWeaponSpread(MOCK_AK, true, false, 0.02);
  assert.ok(adsStill < hipStill);
  assert.ok(hipMove > hipStill);
});

test('accuracy, clock formatting, and weapon toggle behave accurately', () => {
  assert.equal(computeAccuracyPercent(0, 0), 0);
  assert.equal(computeAccuracyPercent(40, 15), 38);
  assert.equal(formatMatchClock(125), '02:05');
  assert.equal(getNextWeaponId('ak47'), 'glock18');
  assert.equal(getNextWeaponId('glock18'), 'ak47');
});

test('graphics quality profiles scale shadows, pixel ratio, and pools safely', () => {
  const low = getGraphicsQualityProfile('low', false, 3);
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.dustVisible, false);
  assert.equal(low.pixelRatio, 0.85);
  assert.equal(low.maxCasings, 12);

  const medium = getGraphicsQualityProfile('medium', false, 3);
  assert.equal(medium.shadowsEnabled, true);
  assert.equal(medium.shadowMapSize, 512);
  assert.equal(medium.pixelRatio, 1.25);

  const high = getGraphicsQualityProfile('high', false, 3);
  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowMapSize, 1024);
  assert.equal(high.pixelRatio, 2);

  const sw = getGraphicsQualityProfile('high', true, 2);
  assert.equal(sw.shadowsEnabled, false);
  assert.equal(sw.pixelRatio, 1);
});

test('clampFpsLimit and sanitizeGameSettings enforce valid bounds', () => {
  assert.equal(clampFpsLimit(30), 30);
  assert.equal(clampFpsLimit(60), 60);
  assert.equal(clampFpsLimit(120), 60);

  const defaults: GameSettings = {
    sensitivity: 1.0,
    fov: 74,
    botsPerTeam: 4,
    targetScore: 20,
    volume: 0.75,
    touchMode: 'auto',
    graphicsQuality: 'medium',
    fpsLimit: 60,
  };

  const sanitized = sanitizeGameSettings(
    {
      sensitivity: 99,
      fov: 10,
      graphicsQuality: 'low',
      fpsLimit: 30,
      touchMode: 'always',
    },
    defaults
  );
  assert.equal(sanitized.sensitivity, 2.5);
  assert.equal(sanitized.fov, 60);
  assert.equal(sanitized.graphicsQuality, 'low');
  assert.equal(sanitized.fpsLimit, 30);
  assert.equal(sanitized.touchMode, 'always');
  assert.equal(sanitized.botsPerTeam, 4);
});
