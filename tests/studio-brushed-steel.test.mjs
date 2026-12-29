import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { setBrushedSteel } from "../src/studio-brushed-steel.ts";
import { configure318PartColors, update318FixtureColor } from "../src/studio-parts-318.ts";
import { configure322BodyPrint } from "../src/studio-model-322.ts";

function compile(material) {
  const shader = { ...THREE.ShaderLib.physical, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test("318 steel affects just the chosen body and leaves its plastic colour independent", () => {
  const [small, large] = ["1.2", "145"].map(capacity => {
    const material = new THREE.MeshPhysicalMaterial();
    const mesh = new THREE.Mesh();
    configure318PartColors(material, mesh, mesh, capacity, "#ffeec2");
    return material;
  });
  const a = compile(small), b = compile(large);
  assert.equal(a.uniforms.uBrushedSteel.value, false);
  setBrushedSteel(small, true);
  update318FixtureColor(small, "#29292b");
  assert.equal(a.uniforms.uBrushedSteel.value, true);
  assert.equal(b.uniforms.uBrushedSteel.value, false);
  assert.match(a.fragmentShader, /brushedBody\(normal, normalize\(vViewPosition\)\), part318Body\)/);
  setBrushedSteel(small, false);
  assert.equal(a.uniforms.uBrushedSteel.value, false);
  assert.equal(a.uniforms.u318FixtureColor.value.getHexString(), "29292b");
});

test("322 composites ink over steel and keeps the finish when print height changes", () => {
  const material = new THREE.MeshPhysicalMaterial();
  setBrushedSteel(material, true);
  for (const height of [151, 100]) {
    configure322BodyPrint(material, height);
    const { uniforms, fragmentShader } = compile(material);
    assert.equal(uniforms.uBrushedSteel.value, true);
    assert.equal(uniforms.print322HeightRatio.value, height / 151);
    assert.match(fragmentShader, /#include <tonemapping_fragment>[\s\S]*if \(uBrushedSteel\)[\s\S]*coverage \* printColor\.a[\s\S]*#include <colorspace_fragment>/);
  }
});
