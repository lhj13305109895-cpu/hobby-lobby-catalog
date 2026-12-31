import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTurntableMotion, turntableAngle, videoFileExtension } from '../src/studio-video-export.ts';
import { attachPotTurntables, createPotDirections } from '../src/studio-pot-directions.ts';

function assertVector(actual, expected) {
  assert.ok(actual.distanceTo(expected) < 1e-8, `${actual.toArray()} != ${expected.toArray()}`);
}
function assertMatrix(actual, expected) {
  actual.elements.forEach((n,i) => assert.ok(Math.abs(n - expected.elements[i]) < 1e-8));
}
function product(x) {
  const root = new THREE.Group();
  root.position.set(x, 0.15, -0.4);
  root.scale.setScalar(0.75);
  root.rotation.y = -Math.PI / 7;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,2,20), new THREE.MeshBasicMaterial());
  body.name = 'BODY_PRINT_TEST';
  body.position.set(-.2,.3,.1);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.25,.9,.2), new THREE.MeshBasicMaterial());
  handle.position.set(.8,.45,.1);
  root.add(body, handle);
  return {root,body,handle};
}
const center = obj => new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());

test('one full turn has fixed body axis, rigid handle and exact restore', () => {
  const scene = new THREE.Scene();
  const {root,body,handle} = product(1);
  scene.add(root);
  root.updateWorldMatrix(true,true);
  const axis = center(body);
  const original = [body.matrixWorld.clone(), handle.matrixWorld.clone()];
  const startHandle = handle.getWorldPosition(new THREE.Vector3());
  const sourceGeometry = body.geometry.attributes.position.array.slice();
  const motion = createTurntableMotion(root, [], body);
  for (const f of [0,.25,.5,.75,1]) {
    motion.setFraction(f);
    assertVector(center(body), axis);
    assertVector(handle.getWorldPosition(new THREE.Vector3()), startHandle.clone().sub(axis).applyAxisAngle(new THREE.Vector3(0,1,0),f*Math.PI*2).add(axis));
    assert.deepEqual(body.geometry.attributes.position.array, sourceGeometry);
  }
  assertMatrix(body.matrixWorld, original[0]);
  assertMatrix(handle.matrixWorld, original[1]);
  motion.setFraction(.31);
  motion.restore();
  assertMatrix(body.matrixWorld, original[0]);
  assertMatrix(handle.matrixWorld, original[1]);
});

test('multi-product turns rotate each vessel in place without changing stored angles', () => {
  const group = new THREE.Group();
  const products = [product(-2), product(2)];
  group.add(...products.map(p=>p.root));
  const storage = createPotDirections();
  storage['1.2'][0] = 35;
  storage['1.2'][1] = -90;
  const pivots = attachPotTurntables(group, products.map((_,slot)=>({capacity:'1.2',slot})), storage);
  group.updateWorldMatrix(true,true);
  const axes = products.map(p => center(p.body));
  const original = products.map(p=>p.handle.matrixWorld.clone());
  const beforeDirections = structuredClone(storage);
  const motion = createTurntableMotion(group,pivots.map(p=>p.pivot));
  motion.setFraction(.5);
  products.forEach((p,i)=>assertVector(center(p.body),axes[i]));
  assert.deepEqual(storage,beforeDirections);
  motion.restore();
  products.forEach((p,i)=>assertMatrix(p.handle.matrixWorld,original[i]));
});

test('full-turn fraction is bounded and output extension matches container', () => {
  assert.equal(turntableAngle(-1),0);
  assert.equal(turntableAngle(.5),Math.PI);
  assert.equal(turntableAngle(1),2*Math.PI);
  assert.equal(turntableAngle(4),2*Math.PI);
  assert.equal(videoFileExtension('video/mp4;codecs=avc1.420028'),'mp4');
  assert.equal(videoFileExtension('video/webm;codecs=vp9'),'webm');
});

import { recordTurntableCanvas, TURNTABLE_VIDEO_DURATION_MS, TURNTABLE_VIDEO_FPS } from '../src/studio-video-export.ts';

function fakeBrowser(t, { cancelDuring = false, earlyStop = false } = {}) {
  let now = 0, stopped = 0, attempted = [], trackStops = 0, nextId = 0;
  const jobs = new Map();
  const doc = new EventTarget();
  doc.hidden = false;
  const original = {};
  const define = (key, value) => {
    original[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable:true,writable:true,value});
  };
  define('document',doc);
  define('window',{setTimeout,clearTimeout});
  define('performance',{now:()=>now});
  define('requestAnimationFrame', callback => {
    const id = ++nextId;
    jobs.set(id,setImmediate(()=>{
      jobs.delete(id);
      now += TURNTABLE_VIDEO_DURATION_MS / 8;
      callback(now);
    }));
    return id;
  });
  define('cancelAnimationFrame', id => {
    clearImmediate(jobs.get(id));
    jobs.delete(id);
  });
  class FakeRecorder {
    static isTypeSupported(type) { return type === 'video/mp4' || type === 'video/webm;codecs=vp8'; }
    constructor(_stream,{mimeType}) {
      attempted.push(mimeType);
      if (mimeType === 'video/mp4') throw new Error('no H264 encoder');
      this.state = 'inactive';
      this.mimeType = mimeType;
    }
    start() {
      this.state = 'recording';
      if (earlyStop) setImmediate(()=>this.stop());
    }
    stop() {
      this.state = 'inactive';
      stopped++;
      this.ondataavailable?.({data:new Blob(['fake video'],{type:this.mimeType})});
      this.onstop?.();
    }
  }
  define('MediaRecorder',FakeRecorder);
  const canvas = {captureStream(fps) {
    assert.equal(fps,TURNTABLE_VIDEO_FPS);
    return {getTracks:()=>[{stop:()=>trackStops++}]};
  }};
  t.after(()=>{
    for (const job of jobs.values()) clearImmediate(job);
    for (const [key,descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  return {canvas,attempted,get stopped(){return stopped},get trackStops(){return trackStops}};
}

test('recording falls back from failed MP4 encoder, completes full turn, stops tracks', async t=>{
  const fake=fakeBrowser(t);
  const frames=[],progress=[];
  const result=await recordTurntableCanvas(fake.canvas,f=>frames.push(f),new AbortController().signal,p=>progress.push(p));
  assert.deepEqual(fake.attempted,['video/mp4','video/webm;codecs=vp8']);
  assert.equal(frames[0],0);
  assert.equal(frames.at(-1),1);
  assert.equal(progress.at(-1),100);
  assert.equal(result.type,'video/webm;codecs=vp8');
  assert.equal(fake.stopped,1);
  assert.equal(fake.trackStops,1);
});
test('cancellation stops the recorder and releases its capture stream', async t=>{
  const fake=fakeBrowser(t);
  const controller=new AbortController();
  await assert.rejects(recordTurntableCanvas(fake.canvas,f=>{if(f>.2)controller.abort()},controller.signal,()=>{}),{name:'AbortError'});
  assert.equal(fake.stopped,1);
  assert.equal(fake.trackStops,1);
});
test('premature recorder stop rejects instead of downloading an incomplete turn', async t=>{
  const fake=fakeBrowser(t,{earlyStop:true});
  await assert.rejects(recordTurntableCanvas(fake.canvas,()=>{},new AbortController().signal,()=>{}),/提前结束/);
  assert.equal(fake.trackStops,1);
});

import { createVideoCamera } from '../src/studio-video-export.ts';
import { readFileSync } from 'node:fs';

test('video camera preserves actual user orbit and zoom instead of fitting the swept pot',()=>{
  for(const distance of [2.7,5.2,12.0]){
    const camera=new THREE.PerspectiveCamera(34,0.86,.01,100);
    camera.position.set(distance*.6,1.1,distance*.8);
    camera.zoom=1.35;
    camera.lookAt(.2,.1,-.2);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const original=camera.position.clone();
    const video=createVideoCamera(camera);
    assertVector(video.position,original);
    assert.deepEqual(camera.quaternion.toArray(),video.quaternion.toArray());
    assert.equal(video.zoom,1.35);
    assert.equal(video.fov,34);
    assert.equal(video.aspect,1);
    assert.equal(camera.aspect,.86);
    // The output is square but the projected vertical scale is unchanged.
    const point=new THREE.Vector3(.2,.55,-.2);
    assert.ok(Math.abs(point.clone().project(video).y-point.clone().project(camera).y)<1e-10);
    camera.position.multiplyScalar(2);
    assertVector(video.position,original);
  }
});
test('video export snapshots the current camera before awaiting autosave and never auto-fits',()=>{
  const studio=readFileSync(new URL('../src/PatternStudio.tsx',import.meta.url),'utf8');
  const block=studio.slice(studio.indexOf('const exportVideo = async'),studio.indexOf('const downloadTemplate ='));
  assert.ok(block.indexOf('createVideoCamera(camera)') < block.indexOf('await flushDraft()'));
  assert.doesNotMatch(block,/cameraDistanceToFitBox|sweptBounds|videoCamera\.position\.copy/);
  assert.match(block,/renderer\.render\(root, videoCamera\)/);
});
