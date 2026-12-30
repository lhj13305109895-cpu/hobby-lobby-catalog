import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createPotDirections } from "../src/studio-pot-directions.ts";
import { createCapacityPalettes } from "../src/studio-palettes.ts";

const bytes = fs.readFileSync(new URL("../public/pot-tall.glb", import.meta.url));
const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
const body = scene.getObjectByName("BODY_PRINT_358_5x286_3");
const {position, uv, normal} = body.geometry.attributes;
const close = (x, target, eps = 1e-4) => assert.ok(Math.abs(x - target) < eps, `${x} vs ${target}`);

test("358.5 × 286.3 mm artwork covers the entire straight vessel once, upright", () => {
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * 1000, z = position.getZ(i) * 1000;
    const y = position.getY(i) * 1000;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    close(Math.hypot(x, z) * 2 * Math.PI, 358.5);
    close(y, 6.1 + 286.3 * (1 - uv.getY(i)));
    const angle = uv.getX(i) * 2 * Math.PI;
    close(normal.getX(i), Math.cos(angle));
    close(normal.getZ(i), -Math.sin(angle));
    close(x, Math.cos(angle) * 358.5 / (2 * Math.PI));
    close(z, -Math.sin(angle) * 358.5 / (2 * Math.PI));
  }
  close(minY, 6.1);
  close(maxY - minY, 286.3);
});

test("handle seam uses separate U endpoints and no triangle jumps across the artwork", () => {
  const {index} = body.geometry;
  const ends = [0, 1].map(u => Array.from({length: uv.count}, (_, i) => i)
    .filter(i => uv.getX(i) === u).map(i => [position.getX(i), position.getY(i), position.getZ(i)]));
  assert.ok(ends[0].length >= 2);
  assert.deepEqual(ends[0], ends[1]);
  for (const [x,,z] of ends[0]) { assert.ok(x > 0); close(z, 0); }
  for (let i = 0; i < index.count; i += 3) {
    const us = [i, i+1, i+2].map(id => uv.getX(index.getX(id)));
    assert.ok(Math.max(...us) - Math.min(...us) <= 1/256 + 1e-6);
  }
});

test("one printable mesh, removable stopper and independent hardware", () => {
  const printed = [];
  scene.traverse(o => { if (o.isMesh && o.geometry.attributes.uv) printed.push(o.name); });
  assert.deepEqual(printed, [body.name]);
  const cap = scene.getObjectByName("STOPPER_Assembly");
  for (const name of ["CAP_RecessedGrip", "CAP_PushButton", "CAP_HelicalThread"]) {
    assert.ok(cap.getObjectByName(name).isMesh);
  }
  for (const name of ["FOOT_Ring","COLLAR_PourSpout","HANDLE_SoftSquare","CAP_RecessedGrip"]) {
    assert.notEqual(scene.getObjectByName(name).material, body.material);
  }
  const template = fs.readFileSync(new URL("../public/pot-tall-template.svg", import.meta.url),"utf8");
  assert.match(template, /width="358.5mm" height="286.3mm" viewBox="0 0 358.5 286.3"/);
  const slots = createPotDirections();
  assert.deepEqual(slots.tall, [0,0,0,0]);
  const colors = createCapacityPalettes("#ffffff","#222222");
  assert.notEqual(colors.tall, colors["322"]);
});

test("tall prints blend after display encoding like the 318/319 transparent artwork layer", async () => {
  const THREE = await import("three");
  const {configure322BodyPrint} = await import("../src/studio-model-322.ts");
  const material = new THREE.MeshPhysicalMaterial();
  configure322BodyPrint(material, 100, 286.3, true);
  const shader = { uniforms:{}, vertexShader:THREE.ShaderLib.physical.vertexShader,
    fragmentShader:THREE.ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader);
  const fs = shader.fragmentShader;
  assert.ok(fs.indexOf("sRGBTransferOETF(printColor)") > fs.indexOf("#include <colorspace_fragment>"));
  assert.ok(fs.includes("mix(gl_FragColor.rgb, ink, coverage * printColor.a)"));
  assert.equal(shader.uniforms.print322HeightRatio.value,100/286.3);
  // The deer PNG band has 194/255 alpha. A white background should not
  // desaturate dark red-brown ink through a linear-light interpolation.
  const onWhite = rgb => rgb.map(v => Math.round(v * 194 / 255 + 61));
  assert.deepEqual(onWhite([72,43,45]), [116,94,95]);
  assert.deepEqual(onWhite([116,64,53]), [149,110,101]);
});

test("plaids require both translucent inks and preview changes are reversible", async () => {
  const { isPlaidRow, shadePlaid, setPlaidProof } = await import("../src/studio-plaid.ts");
  const inks = [72,43,45,194, 116,64,53,194];
  const edge = [69,44,44,255, 90,80,60,0, 80,50,32,72];
  const original = new Uint8ClampedArray([...inks,...edge]);
  assert.equal(isPlaidRow(original.subarray(0,8)), true);
  assert.equal(isPlaidRow(original.subarray(0,4)), false);
  assert.equal(isPlaidRow(original.subarray(8)), false);
  assert.equal(isPlaidRow(new Uint8Array([72,43,45,255,116,64,53,255])), false);
  for (const [mode,expected] of [
    ["alpha",inks], ["viewer",[61,44,49,255,90,59,56,255]], ["board",[76,59,60,255,106,75,67,255]]
  ]) {
    const pixels = original.slice();
    shadePlaid(pixels,mode);
    assert.deepEqual(Array.from(pixels),[...expected,...edge]);
  }
  const tex = { image: {}, needsUpdate: false };
  const proof = {original,look:"viewer"};
  setPlaidProof(tex,proof,"alpha");
  assert.strictEqual(tex.image, original);
  assert.equal(proof.look,"alpha");
  assert.equal(tex.needsUpdate,true);
});
