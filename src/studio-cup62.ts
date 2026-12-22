import * as THREE from "three";

export const CUP62 = {
  height: 62, rimDiameter: 62, wrapWidth: 179, maxPrintHeight: 45,
  // Estimated from the sample: leave 8 mm at the foot and 9 mm at the rim.
  printBottom: 8, bodyName: "BODY_PRINT_CUP62", color: "#faf8f0",
} as const;

// The same radius/height Béziers (mm) as the 62 mm CAD model.
// Revolve the outside separately so neither the lip nor the liner can receive ink.
export function createCup62() {
  const point = (r: number, h: number) => new THREE.Vector2(r, h);
  let path = [point(0, 0.55), point(9.1, 0.55)];
  function curve(steps: number, r1: number, h1: number, r2: number, h2: number, r: number, h: number) {
    const arc = new THREE.CubicBezierCurve(path[path.length - 1], point(r1,h1), point(r2,h2), point(r,h));
    path.push(...arc.getPoints(steps).slice(1));
  }
  function revolve() {
    const geometry = new THREE.LatheGeometry(path, 160, -Math.PI);
    geometry.normalizeNormals();
    geometry.scale(0.001, 0.001, 0.001);
    return geometry;
  }

  curve(8, 9.95,0.55, 9.94,0, 10.63,0);
  path.push(point(11.25, 0));
  curve(10, 12.46,0, 13.76,1.04, 14.8,2);
  curve(24, 18.77,5.665, 19.87,10.94, 20.85,16.9);
  curve(22, 22.3,25.72, 23.97,40.23, 25.03,47.36);
  curve(24, 26.07,54.36, 28.62,56.34, 30.78,60.62);
  curve(6, 30.9096,60.8768, 31,61.06, 31,61.245);
  const exterior = revolve();
  // u=0/1 at the back, u=0.5 at the front. Use axial height, not arc length.
  // Leave v outside [0,1] on the unprinted shoulders for the shader to mask.
  const uv = exterior.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, (path[i % path.length].y - CUP62.printBottom) / CUP62.maxPrintHeight);
  }
  const body = new THREE.Mesh(exterior);
  body.name = CUP62.bodyName;
  path = [path[path.length - 1]];
  curve(10, 31,61.78, 30.57,62, 30.02,62);
  curve(10, 29.38,62, 29.015,61.77, 28.90,61.32);
  curve(20, 28.35,59.168, 25.43,55.94, 24.30,52.33);
  curve(12, 23.69,50.38, 22.36,50.54, 21.98,47.64);
  curve(22, 20.87,39.17, 19.72,26.13, 18.03,16.94);
  curve(24, 16.78,10.14, 14.99,5.2, 8.1,5.2);
  path.push(point(0, 5.2));
  const liner = new THREE.Mesh(revolve(), new THREE.MeshStandardMaterial({
    color: 0xe4e4e4, roughness: 0.23, metalness: 0.92,
  }));
  liner.name = "CUP62_RIM_LINER";
  const group = new THREE.Group();
  group.add(body, liner);
  return group;
}
