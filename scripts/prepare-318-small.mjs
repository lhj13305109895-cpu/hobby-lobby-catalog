// Rebuild the short 318 with the same moulded parts as the large 318.
// Both original scans remain inputs. Run with node scripts/prepare-318-small.mjs.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const assets = new URL('../public/', import.meta.url);
function scan(name) {
  const bytes = fs.readFileSync(new URL(name, assets));
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length));
  const arrays = json.accessors.map((a, i) => {
    const view = json.bufferViews[a.bufferView];
    const stride = [12, 12, 8, 4][i];
    assert.equal(view.byteStride ?? stride, stride);
    assert.equal(a.componentType, i === 3 ? 5125 : 5126);
    return new (i === 3 ? Uint32Array : Float32Array)(bytes.buffer,
      bytes.byteOffset + 28 + length + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * stride / 4);
  });
  return { json, arrays };
}

const small = scan('pot-454.glb');
const large = scan('pot-145.glb');
const pos = [], normal = [], uv = [], indices = [];
const joint = 0.575;
// Both files have a +90° X node rotation. In source space -Z is height.
// Match the fitted neck circles, rotating the large handle from +X to -Y.
const scale = 0.2427 / 0.208;
function append({ arrays: [p, n, tex, faces] }, plastic) {
  const cache = new Map();
  const cut = plastic ? 0.7342 : joint;
  function vertex(i) {
    if (cache.has(i)) return cache.get(i);
    const [x,y,z] = p.subarray(i*3, i*3+3);
    const [nx,ny,nz] = n.subarray(i*3, i*3+3);
    const v = plastic
      ? [(y+0.00066)*scale-0.00053, 0.06738-(x+0.04812)*scale, (z+cut)*scale-joint, ny,-nx,nz]
      : [x,y,z,nx,ny,nz];
    v.push(tex[2*i], tex[2*i+1]);
    cache.set(i,v);
    return v;
  }
  function emit(v) {
    if (v.index === undefined) {
      v.index = pos.length/3;
      pos.push(v[0],v[1],v[2]);
      normal.push(v[3],v[4],v[5]);
      uv.push(v[6],v[7]);
    }
    return v.index;
  }
  function intersect(i,j) {
    const key = Math.min(i,j) + '/' + Math.max(i,j);
    if (cache.has(key)) return cache.get(key);
    const a = vertex(i), b = vertex(j);
    const t = (-joint-a[2])/(b[2]-a[2]);
    const v = a.map((x,k) => x+(b[k]-x)*t);
    const length = Math.hypot(v[3],v[4],v[5]);
    for (let k=3;k<6;k++) v[k] /= length;
    cache.set(key,v);
    return v;
  }
  for (let f=0;f<faces.length;f+=3) {
    const ids = faces.subarray(f,f+3);
    // Below the joint there is clear air between vessel and handle.
    const handle = plastic ? p[ids[0]*3] > 0.30 : p[ids[0]*3+1] < -0.33;
    if (handle && !plastic) continue;
    const keep = i => handle || (plastic ? -p[3*i+2] >= cut : -p[3*i+2] <= cut);
    if (!ids.some(keep)) continue;
    const polygon = [], edge = [];
    for (let k=0;k<3;k++) {
      const i = ids[k], j = ids[(k+1)%3];
      if (keep(i)) polygon.push(emit(vertex(i)));
      if (keep(i) !== keep(j)) {
        const v = intersect(i,j);
        polygon.push(emit(v));
        edge.push(v);
      }
    }
    for (let k=2;k<polygon.length;k++) indices.push(polygon[0],polygon[k-1],polygon[k]);
    // Close the underside of the plastic lip over the small scan's uneven rim.
    if (plastic && edge.length === 2) {
      const [a,b] = edge;
      const lip = (v,s) => emit([v[0]*s,0.06738+(v[1]-0.06738)*s,-joint,0,0,1,0,0]);
      const u=lip(a,1), v=lip(b,1), w=lip(b,0.94), x=lip(a,0.94);
      indices.push(u,v,w,u,w,x);
    }
  }
}
append(small,false);
append(large,true);

// Keep the original 1.2 L node transform and print coordinate system.
const { json } = small;
const data = [new Float32Array(pos),new Float32Array(normal),new Float32Array(uv),new Uint32Array(indices)];
let size = 0;
for (const [i,values] of data.entries()) {
  const a = json.accessors[i], view = json.bufferViews[a.bufferView];
  view.byteOffset = size;
  view.byteLength = values.byteLength;
  size += view.byteLength;
  const stride = [3,3,2,1][i];
  a.count = values.length / stride;
  a.min = Array(stride).fill(Infinity);
  a.max = Array(stride).fill(-Infinity);
  values.forEach((v,k) => {
    const axis = k%stride;
    a.min[axis] = Math.min(a.min[axis],v);
    a.max[axis] = Math.max(a.max[axis],v);
  });
}
json.buffers[0].byteLength = size;
const text = Buffer.from(JSON.stringify(json));
const padded = Buffer.alloc(Math.ceil(text.length/4)*4,32);
text.copy(padded);
const words = (...values) => Buffer.from(new Uint32Array(values).buffer);
fs.writeFileSync(new URL('pot-318-small.glb',assets),Buffer.concat([
  words(0x46546c67,2,28+padded.length+size,padded.length,0x4e4f534a),padded,
  words(size,0x004e4942), ...data.map(a=>Buffer.from(a.buffer)),
]));
console.log('318 1.2 L', pos.length/3, 'vertices', indices.length/3, 'triangles');
