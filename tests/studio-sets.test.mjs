import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { arrangeSet, makeSetCup, resolveSetPot, setFamily, setIndex, setTargets } from '../src/studio-sets.ts';
import { attachPotTurntables, createPotDirections, setPotDirection } from '../src/studio-pot-directions.ts';

test('set links select the right family and retain compatible pot sizes', () => {
  assert.equal(resolveSetPot('319'), '2.0');
  assert.equal(resolveSetPot('318'), '145');
  assert.equal(resolveSetPot('318','2.0'), '145');
  assert.equal(resolveSetPot('319','1.6'), '1.6');
  assert.equal(resolveSetPot('318','1.2'), '1.2');
  assert.equal(resolveSetPot(null,'145'), null);
  assert.equal(resolveSetPot('322','322'), null);
});

const close = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' vs ' + b);
for (const [kind, mm] of [['1.6',183], ['2.0',235], ['145',197.51], ['1.2',91]]) {
  test(setFamily(kind) + ' ' + kind + ': one pot, two 62 mm cups, separate prints and turns', () => {
    const pot = new THREE.Group();
    const reference = new THREE.Mesh(new THREE.BoxGeometry(160,mm,110));
    reference.name = kind === '1.2' ? 'BODY_PRINT_MIXED_PAIR_OVERLAY' : 'BODY_PRINT_365_99x183';
    pot.add(reference);
    pot.scale.setScalar(0.009);
    pot.position.set(-0.2,0.3,0);
    const a = makeSetCup('#faf8f0',45,new THREE.Texture());
    const b = makeSetCup('#faf8f0',25,new THREE.Texture());
    assert.notEqual(a.material.map,b.material.map);
    assert.notEqual(a.material.customProgramCacheKey(), b.material.customProgramCacheKey());
    const group = arrangeSet(pot,[a.cup,b.cup],kind,mm);
    assert.equal(group.children.length,3);
    const boxes = group.children.map(obj => new THREE.Box3().setFromObject(obj,true));
    for (const i of [1,2]) {
      close(boxes[i].min.y, boxes[0].min.y);
      close(boxes[i].min.x - boxes[i-1].max.x, 8*0.009);
      close(boxes[i].max.y - boxes[i].min.y, 62*0.009);
    }
    const keys = setTargets(kind);
    assert.deepEqual(keys.map(k => setIndex(k.capacity,k.slot)),[0,1,2]);
    const angles = createPotDirections();
    const turns = attachPotTurntables(group, keys, angles);
    setPotDirection(turns,angles,keys[2],90);
    assert.deepEqual(angles.cup62,[0,90,0,0]);
    close(turns[2].pivot.rotation.y,Math.PI/2);
    close(turns[1].pivot.rotation.y,0);
    close(turns[0].pivot.rotation.y,0);
  });
}
