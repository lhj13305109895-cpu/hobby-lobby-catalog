import * as THREE from "three";
import { CUP62, createCup62 } from "./studio-cup62.ts";
import { configure322BodyPrint } from "./studio-model-322.ts";
import { tagPaletteMaterial, type PaletteCapacity } from "./studio-palettes.ts";
import type { PotDirectionKey } from "./studio-pot-directions.ts";

export const SET_POTS = { "319": ["1.6", "2.0"], "318": ["1.2", "145"] } as const;
export type SetFamily = keyof typeof SET_POTS;
export type SetPot = typeof SET_POTS[SetFamily][number];

export function setFamily(pot: SetPot): SetFamily {
  return pot === "1.6" || pot === "2.0" ? "319" : "318";
}

export function resolveSetPot(family: string | null, capacity?: string | null): SetPot | null {
  if (family !== "319" && family !== "318") return null;
  const [small, large] = SET_POTS[family];
  return capacity === small ? small : large;
}

export function setTargets(pot: SetPot): PotDirectionKey[] {
  return [{capacity: pot, slot: 0}, {capacity: "cup62", slot: 0}, {capacity: "cup62", slot: 1}];
}

export function setIndex(capacity: PaletteCapacity, slot: number) {
  return capacity === "cup62" ? slot + 1 : 0;
}

// Each cup owns its print material. Only the shell receives the pattern.
export function makeSetCup(color: string, height: number, texture?: THREE.Texture) {
  const cup = createCup62();
  const shell = cup.getObjectByName(CUP62.bodyName) as THREE.Mesh;
  const material = new THREE.MeshPhysicalMaterial({
    color, map: texture ?? null, roughness: 0.48, metalness: 0, clearcoat: 0.1,
    envMapIntensity: 0.55, specularIntensity: 0.42, ior: 1.46,
  });
  tagPaletteMaterial(material, "cup62");
  configure322BodyPrint(material, height, CUP62.maxPrintHeight);
  shell.material = material;
  return {cup, shell, material};
}

// The Studio normalizes each GLB to a display size. Recover the physical scale
// from the original print band (never the cropped artwork) or full 318 scan.
export function arrangeSet(pot: THREE.Group, cups: [THREE.Group, THREE.Group],
  kind: SetPot, referenceMm: number) {
  const group = new THREE.Group();
  group.name = "POT_GROUP";
  pot.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(pot, true);
  const reference = kind === "145" ? pot : pot.getObjectByName(
    kind === "1.2" ? "BODY_PRINT_MIXED_PAIR_OVERLAY" : "BODY_PRINT_365_99x183",
  );
  if (!reference) throw new Error("Missing print reference for " + kind);
  const unitsPerMm = new THREE.Box3().setFromObject(reference, true)
    .getSize(new THREE.Vector3()).y / referenceMm;
  pot.name = "POT_SLOT_0";
  group.add(pot);
  const gap = 8 * unitsPerMm;
  const diameter = CUP62.rimDiameter * unitsPerMm;
  cups.forEach((cup, index) => {
    cup.name = "POT_SLOT_" + (index + 1);
    cup.scale.setScalar(1000 * unitsPerMm);
    cup.position.set(bounds.max.x + gap + diameter / 2 + index * (diameter + gap), bounds.min.y, 0);
    group.add(cup);
  });
  group.updateMatrixWorld(true);
  return group;
}
