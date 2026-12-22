import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CUP62, createCup62 } from '../src/studio-cup62.ts';
import { createPotDirections } from '../src/studio-pot-directions.ts';

test('62 mm cup has a separate liner and an independent group', () => {
  const model = createCup62();
  const bounds = new THREE.Box3().setFromObject(model);
  for (const axis of ['x','y','z']) assert.ok(Math.abs(bounds.getSize(new THREE.Vector3())[axis] - 0.062) < 1e-7);
  assert.ok(model.getObjectByName('CUP62_RIM_LINER').material.metalness > 0.8);
  const angles = createPotDirections();
  angles.cup62[3] = 45;
  assert.deepEqual(angles['145'], [0,0,0,0]);
  assert.deepEqual(angles.cup62, [0,0,0,45]);
});

test('179 × 45 artwork wraps once, upright from 8 to 53 mm with seam at back', () => {
  assert.equal(CUP62.wrapWidth, 179);
  assert.equal(CUP62.maxPrintHeight, 45);
  const {position,uv} = createCup62().getObjectByName(CUP62.bodyName).geometry.attributes;
  const sides = new Set();
  for (let i=0; i<uv.count; i++) {
    const h = position.getY(i)*1000;
    assert.ok(Math.abs(h - (8+45*uv.getY(i))) < 0.00001);
    if (h<8 || h>53) continue;
    const u = uv.getX(i);
    if ([0,0.5,1].includes(u)) {
      assert.ok(Math.abs(position.getX(i)) < 1e-7);
      assert.equal(position.getZ(i)>0, u===0.5);
      sides.add(u);
    }
  }
  assert.equal(sides.size, 3);
});
