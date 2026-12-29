import type * as THREE from "three";

type Shader = Parameters<THREE.MeshPhysicalMaterial["onBeforeCompile"]>[0];

// Keep this uniform alive across artwork changes, which recompile the 322 shader.
function steelUniform(material: THREE.Material) {
  return material.userData.brushedSteel ??= { value: false };
}

export function setBrushedSteel(material: THREE.Material, enabled: boolean) {
  steelUniform(material).value = enabled;
}

// A brushed cylinder reflects narrow vertical light panels, with much more
// blur along its height. Fit the panel widths and warm falloff to the sample.
// Work in display-linear space after tone mapping, before compositing the ink.
const shading = `
varying vec3 vSteelPoint;
varying vec3 vSteelRadius;
uniform bool uBrushedSteel;

float steelBand(float x, float center, float width) {
  float delta = (x - center) / width;
  return exp(-delta * delta);
}

float steelNoise(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z) - 0.5;
}

// Blend adjacent strokes around the curved surface so a change in grain
// never leaves a vertical seam, including at the artwork wrap.
float steelStrokes(vec3 p) {
  vec3 cell = floor(p);
  vec3 t = smoothstep(vec3(0.0), vec3(1.0), fract(p));
  vec3 dx = vec3(1.0, 0.0, 0.0);
  vec3 dy = vec3(0.0, 1.0, 0.0);
  vec3 dz = vec3(0.0, 0.0, 1.0);
  float a = mix(steelNoise(cell), steelNoise(cell + dx), t.x);
  float b = mix(steelNoise(cell + dz), steelNoise(cell + dz + dx), t.x);
  float c = mix(steelNoise(cell + dy), steelNoise(cell + dy + dx), t.x);
  float d = mix(steelNoise(cell + dy + dz), steelNoise(cell + dy + dz + dx), t.x);
  return mix(mix(a, b, t.z), mix(c, d, t.z), t.y);
}

vec3 brushedBody(vec3 n, vec3 eye) {
  vec3 up = viewMatrix[1].xyz;
  float slope = dot(n, up);
  vec3 radial = normalize(vSteelRadius);
  vec3 side = normalize(mix(radial, n - slope * up, 0.32));
  // Horizontal half-angle between the reflected ray and the studio centre.
  float x = clamp(side.x - 0.5 * eye.x * side.z, -1.0, 1.0);
  float roll = smoothstep(0.08, 0.85, abs(slope));
  float blur = 1.0 + 0.32 * roll;
  float left = steelBand(x, -0.39, 0.097 * blur);
  float right = steelBand(x, 0.46, 0.10 * blur);
  float strip = steelBand(x, -0.70, 0.053 * blur);
  float fill = 0.21 * steelBand(x, -0.40, 0.255)
             + 0.24 * steelBand(x, 0.46, 0.33);
  float flags = 0.15 * steelBand(x, -0.95, 0.043)
              + 0.23 * steelBand(x, 0.87, 0.067);
  float grazing = smoothstep(0.94, 1.0, abs(x));
  float level = 0.46 + fill - flags + 0.17 * grazing
              + (0.34 * left + 0.23 * right + 0.32 * strip) * (1.0 - 0.35 * roll);
  level *= 1.0 - 0.35 * smoothstep(0.10, 0.84, -slope);
  level = mix(level, 0.76, smoothstep(0.62, 1.0, slope) * 0.62);

  // Grain is fixed in model millimetres. Filter sub-pixel lines at low zoom.
  vec3 p = vSteelPoint;
  float footprint = fwidth(p.y);
  float grain = steelStrokes(p * vec3(0.09, 7.5, 0.09))
              * 0.072 * (1.0 - smoothstep(0.10, 0.47, footprint))
              + steelStrokes(p * vec3(0.035, 2.75, 0.035))
              * 0.033 * (1.0 - smoothstep(0.35, 1.15, footprint));
  vec3 warmth = vec3(0.017, 0.002, -0.018) * (1.0 - max(left, right) + 0.45 * strip);
  vec3 silver = clamp(vec3(level + grain) + warmth, 0.0, 1.0);
  return sRGBTransferEOTF(vec4(silver, 1.0)).rgb;
}
`;

export function addSteelShader(shader: Shader, material: THREE.Material,
  mask: string, localPoint: string, radialDirection: string) {
  shader.uniforms.uBrushedSteel = steelUniform(material);
  shader.vertexShader = `varying vec3 vSteelPoint;
varying vec3 vSteelRadius;
${shader.vertexShader}`.replace("#include <project_vertex>", `#include <project_vertex>
vSteelPoint = ${localPoint};
vSteelRadius = ${radialDirection};`);
  shader.fragmentShader = shading + shader.fragmentShader.replace(
    "#include <tonemapping_fragment>", `#include <tonemapping_fragment>
if (uBrushedSteel) {
  gl_FragColor.rgb = mix(gl_FragColor.rgb, brushedBody(normal, normalize(vViewPosition)), ${mask});
}`);
}
