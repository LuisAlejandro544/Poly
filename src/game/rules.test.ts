import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReloadComplete,
  canStartReload,
  computeAccuracyPercent,
  computeWeaponSpread,
  consumeAmmo,
  formatMatchClock,
  getNextWeaponId,
} from './rules';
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
