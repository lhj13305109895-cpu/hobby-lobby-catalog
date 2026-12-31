"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import "./pattern-studio-source.css";
import { POT_322_WRAP_WIDTH_MM, POT_322_BODY_HEIGHT_MM, POT_322_DIAMETER_MM, POT_322_VARIANTS, is322Capacity, get322BodyHeightMm, infer322ArtworkPrintHeight, configure322ModelHeight, configure322BodyPrint, configure322FixtureColor } from "./studio-model-322";
import { configure318PartColors, update318FixtureColor, is318Capacity } from "./studio-parts-318";
import { createCapacityPalettes, setPaletteColor, tagPaletteMaterial, getMaterialPalette, getPairCapacities, CAPACITY_LABELS, ALL_322_SIZES } from "./studio-palettes";
import { createPotDirections, attachPotTurntables, setPotDirection, applyPotTurnDrag, directionIndexForObject, type PotTurntable, type PotTurnStart } from "./studio-pot-directions";
import { SET_POTS, resolveSetPot, setFamily, setTargets, setIndex, makeSetCup, arrangeSet, type SetPot, type SetFamily } from "./studio-sets";
import { PLAID_LOOKS, findPlaid, setPlaidProof, type PlaidProof, type PlaidLook } from "./studio-plaid";
import { CUP62, createCup62 } from "./studio-cup62";
import { clearOrbitMomentum } from "./studio-view-controls";
import { addSteelShader, setBrushedSteel } from "./studio-brushed-steel";
import { createTurntableMotion, recordTurntableCanvas, TURNTABLE_VIDEO_SIZE, videoFileExtension } from "./studio-video-export";
import { STUDIO_WRAP_SIZES, inferWrapHeightAtWidth } from "./studio-wrap-dimensions";
import { chooseDraftLayout, draftArtworkKey, draftLayoutKey, readStudioDraft, saveStudioState, saveStudioArtwork, removeStudioArtwork, type StudioDraft, type StudioDraftArtwork, type StudioDraftState, type DraftView } from "./studio-draft";

type Finish = "matte" | "satin" | "gloss";
type Capacity = keyof typeof CAPACITY_LABELS;
type PairMode = "none" | "319" | "318" | "322" | "322-all";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

async function renderPdfArtwork(file: File): Promise<File> {
  // AI files saved with Illustrator's “Create PDF Compatible File” option
  // contain a PDF preview. It is rendered locally: no artwork is uploaded.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(3, Math.max(1, 2400 / Math.max(baseViewport.width, baseViewport.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("无法创建图案预览画布");
  await page.render({ canvasContext: context, viewport }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  pdf.destroy();
  if (!blob) throw new Error("无法生成图案预览");
  return new File([blob], `${file.name.replace(/\.(ai|pdf)$/i, "")}.png`, { type: "image/png" });
}

type TextureSettings = {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
};

const INITIAL_SETTINGS: TextureSettings = {
  scaleX: 1,
  scaleY: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
};

const TALL = {
  wrapWidth: 358.5,
  height: 286.3,
  bodyName: "BODY_PRINT_358_5x286_3",
  path: "/pot-tall.glb",
} as const;

const TALL_PARTS = { lid: "旋盖", spout: "壶嘴外圈", handle: "把手", foot: "底圈" } as const;
type TallPart = keyof typeof TALL_PARTS;
type TallTrim = Record<Exclude<TallPart, "lid">, string>;
const TALL_TRIM_MESHES: Record<string, keyof TallTrim> = {
  COLLAR_PourSpout: "spout", HANDLE_SoftSquare: "handle", FOOT_Ring: "foot",
};
const TALL_SWATCHES = [
  ["#ffffff", "纯白"], ["#ffeec2", "奶油白"], ["#d7a74f", "金杏"], ["#754239", "栗棕"],
  ["#762936", "酒红"], ["#486b6b", "松绿"], ["#b6b18f", "橄榄"], ["#29292b", "炭黑"],
] as const;

const WRAP_WIDTH_MM = STUDIO_WRAP_SIZES["1.6"].width;
const TWO_LITER_WRAP_WIDTH_MM = STUDIO_WRAP_SIZES["2.0"].width;
const STANDARD_WRAP_HEIGHT_MM = STUDIO_WRAP_SIZES["1.6"].height;
const TWO_LITER_WRAP_HEIGHT_MM = STUDIO_WRAP_SIZES["2.0"].height;
const NEW_POT_DIAMETER_MM = 145;
const NEW_POT_BODY_HEIGHT_MM = 171;
const NEW_POT_OVERALL_HEIGHT_MM = 197.51;
const NEW_POT_WRAP_WIDTH_MM = STUDIO_WRAP_SIZES["145"].width;
const NEW_POT_WRAP_HEIGHT_MM = STUDIO_WRAP_SIZES["145"].height;
const POT_12_WRAP_WIDTH_MM = STUDIO_WRAP_SIZES["1.2"].width;
const POT_12_BODY_HEIGHT_MM = 108;
const POT_12_WRAP_HEIGHT_MM = STUDIO_WRAP_SIZES["1.2"].height;
const POT_12_PRINT_BOTTOM = 0.03;
const POT_12_BODY_TOP = 0.575;
const POT_12_PRINT_TOP = POT_12_PRINT_BOTTOM
  + (POT_12_BODY_TOP - POT_12_PRINT_BOTTOM) * (POT_12_WRAP_HEIGHT_MM / POT_12_BODY_HEIGHT_MM);
const POT_12_CENTER_Z = 0.072;
const POT_12_CAMERA_POSITION = new THREE.Vector3(0, 1.25, 7.2);
const POT_12_CAMERA_TARGET = new THREE.Vector3(0, 0.08, 0);
const PAIR_CAMERA_POSITION = new THREE.Vector3(0, 1.35, 9.4);
const PAIR_CAMERA_TARGET = new THREE.Vector3(0, 0.1, 0);
const PAIR_LOCKED_POLAR_ANGLE = Math.atan2(
  Math.hypot(PAIR_CAMERA_POSITION.x - PAIR_CAMERA_TARGET.x, PAIR_CAMERA_POSITION.z - PAIR_CAMERA_TARGET.z),
  PAIR_CAMERA_POSITION.y - PAIR_CAMERA_TARGET.y,
);
const POT_319_ROW_VIEW_DIRECTION = new THREE.Vector3(0, Math.cos(PAIR_LOCKED_POLAR_ANGLE), Math.sin(PAIR_LOCKED_POLAR_ANGLE));
const POT_12_LOCKED_POLAR_ANGLE = Math.atan2(
  Math.hypot(POT_12_CAMERA_POSITION.x - POT_12_CAMERA_TARGET.x, POT_12_CAMERA_POSITION.z - POT_12_CAMERA_TARGET.z),
  POT_12_CAMERA_POSITION.y - POT_12_CAMERA_TARGET.y,
);
const POT_12_RADIUS_PROFILE: Array<[number, number]> = [
  [0.03, 0.334], [0.055, 0.344], [0.085, 0.347], [0.14, 0.347],
  [0.22, 0.347], [0.286, 0.344], [0.343, 0.336], [0.4, 0.321],
  [0.458, 0.299], [0.486, 0.285], [0.512, 0.267], [0.543, 0.2475],
  [0.572, 0.2425], [0.602, 0.2385],
];
// The visible joint at the upper edge of the raised ring is the single split:
// lid above, body and artwork below.
// Keep the narrow collar below the lid visually continuous with the vessel.
// The duplicate artwork-carrier surface is hidden separately to prevent the
// dark overlap line that previously appeared around this boundary.
const SEAM_RING_HEIGHT_RATIO = 0.012;
const PRINTABLE_BODY_TOP_RATIO = 1 - SEAM_RING_HEIGHT_RATIO;
// Keep the artwork carrier coincident with the vessel. Geometric stretching or
// vertical offsets are visible as a loose flap when the pot turns side-on;
// material polygon offset handles depth separation without changing silhouette.
// The 319 source silhouette reads a fraction of a degree left-heavy even when
// its geometric centre is vertical. A tiny X-by-Y shear corrects that optical
// lean while keeping every horizontal lid/body seam perfectly level.
const POT_319_OPTICAL_SHEAR_X_BY_Y = 0.0045;
const LOCKED_POLAR_ANGLE = Math.atan2(Math.hypot(3.2, 4.8), 1.35 - 0.15);
const NEW_POT_CAMERA_POSITION = new THREE.Vector3(0, 1.35, 9.15);
const NEW_POT_CAMERA_TARGET = new THREE.Vector3(0, 0.08, 0);
const NEW_POT_LOCKED_POLAR_ANGLE = Math.atan2(
  Math.hypot(NEW_POT_CAMERA_POSITION.x - NEW_POT_CAMERA_TARGET.x, NEW_POT_CAMERA_POSITION.z - NEW_POT_CAMERA_TARGET.z),
  NEW_POT_CAMERA_POSITION.y - NEW_POT_CAMERA_TARGET.y,
);
const DEFAULT_BODY_COLOR = "#ffeec2";
const DEFAULT_LID_COLOR = "#ffeec2";
const CHARCOAL_LID_COLOR = "#29292b";
const FINISH_SURFACE: Record<Finish, { roughness: number; clearcoat: number; clearcoatRoughness: number }> = {
  // A fine, molded matte finish: soft enough to avoid the white-model look,
  // while retaining broad highlights that describe the curved vessel.
  matte: { roughness: 0.5, clearcoat: 0.024, clearcoatRoughness: 0.68 },
  satin: { roughness: 0.42, clearcoat: 0.08, clearcoatRoughness: 0.5 },
  gloss: { roughness: 0.15, clearcoat: 0.68, clearcoatRoughness: 0.1 },
};
// The 319 lid, handle, spout and press tab are molded plastic, not enamel.
// Keep this independent from the vessel finish for the same appearance in
// single-pot, multi-pot and mixed-size presentations.
const MATTE_PLASTIC_SURFACE = { roughness: 0.72, clearcoat: 0, clearcoatRoughness: 0.8 };

type CapacityArtwork = {
  plaid?: PlaidProof;
  texture: THREE.Texture;
  preview: string;
  name: string;
  aspectRatio: number | null;
};

function maximumPrintHeightForCapacity(capacity: Capacity) {
  if (capacity === "tall") return TALL.height;
  if (capacity === "cup62") return CUP62.maxPrintHeight;
  if (is322Capacity(capacity)) return get322BodyHeightMm(capacity);
  if (capacity === "2.0") return TWO_LITER_WRAP_HEIGHT_MM;
  if (capacity === "1.6") return STANDARD_WRAP_HEIGHT_MM;
  if (capacity === "1.2") return POT_12_WRAP_HEIGHT_MM;
  return NEW_POT_WRAP_HEIGHT_MM;
}

function inferArtworkPrintHeight(capacity: Capacity, width: number, height: number) {
  if (is322Capacity(capacity)) return infer322ArtworkPrintHeight(width, height, get322BodyHeightMm(capacity));
  const printWidth = capacity === "tall" ? TALL.wrapWidth : capacity === "cup62" ? CUP62.wrapWidth
    : capacity === "145" ? NEW_POT_WRAP_WIDTH_MM : capacity === "1.2" ? POT_12_WRAP_WIDTH_MM
    : capacity === "2.0" ? TWO_LITER_WRAP_WIDTH_MM : WRAP_WIDTH_MM;
  return inferWrapHeightAtWidth(printWidth, maximumPrintHeightForCapacity(capacity), width, height);
}

function formatMillimetres(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function applyArtworkTextureTransform(texture: THREE.Texture, settings: TextureSettings, capacity?: Capacity) {
  const image = texture.image as { width?: number } | undefined;
  // On 319 1.6L, sample at the centre of the first pixel inside the edge.
  // This skips a translucent outer pixel without the larger three-pixel trim.
  const edgeInsetPixels = capacity === "1.6" ? 1.5 : 3;
  const horizontalInset = capacity !== "tall" && capacity !== "cup62" && !is322Capacity(capacity) && image?.width
    ? Math.min(0.01, edgeInsetPixels / image.width)
    : 0;
  texture.wrapS = THREE.RepeatWrapping;
  // Both 318 bands have a visible upper edge. Do not blend bottom-row
  // colours into their transparent top row when filtering at v=1.
  texture.wrapT = capacity === "tall" || capacity === "cup62" || is322Capacity(capacity) || capacity === "1.2" || capacity === "145"
    ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.repeat.set(
    settings.scaleX * (1 - horizontalInset * 2),
    settings.scaleY,
  );
  texture.offset.set(settings.offsetX, settings.offsetY);
  texture.center.set(0.5, 0.5);
  texture.rotation = THREE.MathUtils.degToRad(settings.rotation);
  texture.needsUpdate = true;
}

function pot12RadiusAt(y: number) {
  for (let index = 0; index < POT_12_RADIUS_PROFILE.length - 1; index += 1) {
    const current = POT_12_RADIUS_PROFILE[index];
    const next = POT_12_RADIUS_PROFILE[index + 1];
    if (y <= next[0]) {
      const amount = (y - current[0]) / (next[0] - current[0]);
      return THREE.MathUtils.lerp(current[1], next[1], THREE.MathUtils.clamp(amount, 0, 1));
    }
  }
  return POT_12_RADIUS_PROFILE[POT_12_RADIUS_PROFILE.length - 1][1];
}

function createPot12PrintGeometry() {
  const radialSegments = 256;
  const heightSegments = 72;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= heightSegments; row += 1) {
    const v = row / heightSegments;
    const y = THREE.MathUtils.lerp(POT_12_PRINT_BOTTOM, POT_12_PRINT_TOP, v);
    // Keep the full carrier a stable, tiny distance outside the enamel. The
    // former top-row inward tuck intersected the production shoulder and made
    // its upper edge inherit the source mesh's broken triangle contour.
    const radius = pot12RadiusAt(y) + 0.0015;
    for (let column = 0; column <= radialSegments; column += 1) {
      const u = column / radialSegments;
      const angle = Math.PI + u * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, y, POT_12_CENTER_Z + Math.sin(angle) * radius);
      uvs.push(1 - u, v);
    }
  }
  for (let row = 0; row < heightSegments; row += 1) {
    for (let column = 0; column < radialSegments; column += 1) {
      const a = row * (radialSegments + 1) + column;
      const b = a + radialSegments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createConformingPot12PrintGeometry(source: THREE.Mesh, model: THREE.Object3D) {
  const sourceGeometry = source.geometry as THREE.BufferGeometry;
  const workingGeometry = sourceGeometry.index ? sourceGeometry.toNonIndexed() : sourceGeometry.clone();
  const position = workingGeometry.getAttribute("position");
  const normal = workingGeometry.getAttribute("normal");
  if (!position || !normal) return sourceGeometry.clone();

  // Convert the production mesh into the model-local space used by the
  // calibrated 454.27 × 91 mm band. This retains the real asymmetric shoulder
  // instead of intersecting it with a mathematically perfect cylinder.
  const toModel = model.matrixWorld.clone().invert().multiply(source.matrixWorld);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(toModel);
  const printHeight = POT_12_PRINT_TOP - POT_12_PRINT_BOTTOM;
  const outputPositions: number[] = [];
  const outputNormals: number[] = [];
  const outputUvs: number[] = [];
  const localPosition = new THREE.Vector3();
  const localNormal = new THREE.Vector3();

  for (let triangle = 0; triangle + 2 < position.count; triangle += 3) {
    const trianglePositions: THREE.Vector3[] = [];
    const triangleNormals: THREE.Vector3[] = [];
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let centerY = 0;
    let centerRadius = 0;

    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = triangle + corner;
      const vertexPosition = localPosition
        .fromBufferAttribute(position, vertex)
        .applyMatrix4(toModel)
        .clone();
      const vertexNormal = localNormal
        .fromBufferAttribute(normal, vertex)
        .applyMatrix3(normalMatrix)
        .normalize()
        .clone();
      const surfaceRadius = Math.hypot(
        vertexPosition.x,
        vertexPosition.z - POT_12_CENTER_Z,
      );
      // Keep the copied artwork surface just outside the enamel in the radial
      // direction. Preserve Y exactly so every triangle meets one continuous
      // 91 mm top plane rather than inheriting a faceted normal offset.
      if (surfaceRadius > Number.EPSILON) {
        const radialClearance = 0.006;
        vertexPosition.x += vertexPosition.x / surfaceRadius * radialClearance;
        vertexPosition.z += (vertexPosition.z - POT_12_CENTER_Z) / surfaceRadius * radialClearance;
      }
      const radius = surfaceRadius + 0.006;
      trianglePositions.push(vertexPosition);
      triangleNormals.push(vertexNormal);
      minY = Math.min(minY, vertexPosition.y);
      maxY = Math.max(maxY, vertexPosition.y);
      centerY += vertexPosition.y / 3;
      centerRadius += radius / 3;
    }

    if (maxY < POT_12_PRINT_BOTTOM || minY > POT_12_PRINT_TOP) continue;
    // Reject lid, spout, and handle triangles from the single-mesh GLB. The
    // printable body stays close to its measured radial profile. Do not reject
    // by normal direction: the production surface turns sharply where the
    // handle joins the shoulder, and that test punched small white holes in
    // an otherwise valid section of the body.
    if (centerRadius > pot12RadiusAt(centerY) + 0.022) continue;

    for (let corner = 0; corner < 3; corner += 1) {
      const vertexPosition = trianglePositions[corner];
      const vertexNormal = triangleNormals[corner];
      const angle = Math.atan2(
        vertexPosition.z - POT_12_CENTER_Z,
        vertexPosition.x,
      );
      outputPositions.push(vertexPosition.x, vertexPosition.y, vertexPosition.z);
      outputNormals.push(vertexNormal.x, vertexNormal.y, vertexNormal.z);
      outputUvs.push(
        0.5 - angle / (Math.PI * 2),
        THREE.MathUtils.clamp(
          (vertexPosition.y - POT_12_PRINT_BOTTOM) / printHeight,
          0.005,
          0.98,
        ),
      );
    }

    const last = outputUvs.length - 6;
    const u0 = outputUvs[last];
    const u1 = outputUvs[last + 2];
    const u2 = outputUvs[last + 4];
    if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > 0.5) {
      if (u0 < 0.5) outputUvs[last] += 1;
      if (u1 < 0.5) outputUvs[last + 2] += 1;
      if (u2 < 0.5) outputUvs[last + 4] += 1;
    }
  }

  // The production shoulder is boolean-open and topologically discontinuous
  // around the handle and spout roots. Cover only the final narrow shoulder
  // band with a continuous calibrated ring; the other 84 mm still follows the
  // real mesh, while this ring gives the 91 mm print one clean upper contour.
  const bridgeAngleStart = -Math.PI;
  const bridgeAngleEnd = Math.PI;
  const bridgeBottom = 0.455;
  const bridgeRows = 12;
  const bridgeColumns = 256;
  const bridgeVertex = (row: number, column: number) => {
    const heightRatio = row / bridgeRows;
    const y = THREE.MathUtils.lerp(bridgeBottom, POT_12_PRINT_TOP, heightRatio);
    const angle = THREE.MathUtils.lerp(
      bridgeAngleStart,
      bridgeAngleEnd,
      column / bridgeColumns,
    );
    const radius = pot12RadiusAt(y) + 0.006;
    return {
      position: new THREE.Vector3(
        Math.cos(angle) * radius,
        y,
        POT_12_CENTER_Z + Math.sin(angle) * radius,
      ),
      normal: new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)),
      uv: new THREE.Vector2(
        0.5 - angle / (Math.PI * 2),
        THREE.MathUtils.clamp(
          (y - POT_12_PRINT_BOTTOM) / printHeight,
          0.005,
          0.98,
        ),
      ),
    };
  };
  const emitBridgeVertex = (vertex: ReturnType<typeof bridgeVertex>) => {
    outputPositions.push(vertex.position.x, vertex.position.y, vertex.position.z);
    outputNormals.push(vertex.normal.x, vertex.normal.y, vertex.normal.z);
    outputUvs.push(vertex.uv.x, vertex.uv.y);
  };
  for (let row = 0; row < bridgeRows; row += 1) {
    for (let column = 0; column < bridgeColumns; column += 1) {
      const a = bridgeVertex(row, column);
      const b = bridgeVertex(row + 1, column);
      const c = bridgeVertex(row, column + 1);
      const d = bridgeVertex(row + 1, column + 1);
      emitBridgeVertex(a);
      emitBridgeVertex(b);
      emitBridgeVertex(c);
      emitBridgeVertex(b);
      emitBridgeVertex(d);
      emitBridgeVertex(c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(outputPositions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(outputNormals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(outputUvs, 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  workingGeometry.dispose();
  return geometry;
}

function createSeamClippedPrintGeometry(
  source: THREE.BufferGeometry,
  artworkHeightRatio = 1,
) {
  const position = source.getAttribute("position");
  const sourceUv = source.getAttribute("uv");
  const sourceNormal = source.getAttribute("normal");
  if (!position || !sourceUv || !sourceNormal || position.count !== sourceUv.count) return source.clone();

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let vertex = 0; vertex < position.count; vertex++) {
    minY = Math.min(minY, position.getY(vertex));
    maxY = Math.max(maxY, position.getY(vertex));
  }
  const height = Math.max(maxY - minY, Number.EPSILON);
  const visibleTopHeightRatio = PRINTABLE_BODY_TOP_RATIO
    * THREE.MathUtils.clamp(artworkHeightRatio, Number.EPSILON, 1);
  let topUvTotal = 0;
  let topUvCount = 0;
  let bottomUvTotal = 0;
  let bottomUvCount = 0;
  for (let vertex = 0; vertex < position.count; vertex++) {
    const heightRatio = (position.getY(vertex) - minY) / height;
    if (heightRatio >= 0.9) {
      topUvTotal += sourceUv.getY(vertex);
      topUvCount++;
    } else if (heightRatio <= 0.1) {
      bottomUvTotal += sourceUv.getY(vertex);
      bottomUvCount++;
    }
  }
  const uvIncreasesWithHeight = (topUvTotal / Math.max(topUvCount, 1))
    > (bottomUvTotal / Math.max(bottomUvCount, 1));
  type PrintVertex = {
    position: THREE.Vector3;
    normal: THREE.Vector3;
    u: number;
    v: number;
    heightRatio: number;
  };
  const readVertex = (vertex: number): PrintVertex => {
    const sourceHeightRatio = (position.getY(vertex) - minY) / height;
    return {
      position: new THREE.Vector3(
        position.getX(vertex),
        position.getY(vertex),
        position.getZ(vertex),
      ),
      normal: new THREE.Vector3(sourceNormal.getX(vertex), sourceNormal.getY(vertex), sourceNormal.getZ(vertex)),
      u: sourceUv.getX(vertex),
      v: sourceUv.getY(vertex),
      heightRatio: sourceHeightRatio,
    };
  };
  const intersect = (from: PrintVertex, to: PrintVertex): PrintVertex => {
    const amount = (visibleTopHeightRatio - from.heightRatio)
      / (to.heightRatio - from.heightRatio);
    return {
      position: from.position.clone().lerp(to.position, amount),
      normal: from.normal.clone().lerp(to.normal, amount).normalize(),
      u: THREE.MathUtils.lerp(from.u, to.u, amount),
      v: THREE.MathUtils.lerp(from.v, to.v, amount),
      heightRatio: visibleTopHeightRatio,
    };
  };
  const clipTriangle = (triangle: PrintVertex[]) => {
    const clipped: PrintVertex[] = [];
    for (let index = 0; index < triangle.length; index++) {
      const from = triangle[index];
      const to = triangle[(index + 1) % triangle.length];
      const fromInside = from.heightRatio <= visibleTopHeightRatio;
      const toInside = to.heightRatio <= visibleTopHeightRatio;
      if (toInside) {
        if (!fromInside) clipped.push(intersect(from, to));
        clipped.push(to);
      } else if (fromInside) {
        clipped.push(intersect(from, to));
      }
    }
    return clipped;
  };

  const outputPositions: number[] = [];
  const outputNormals: number[] = [];
  const outputUvs: number[] = [];
  const emitVertex = (vertex: PrintVertex) => {
    outputPositions.push(
      vertex.position.x,
      vertex.position.y,
      vertex.position.z,
    );
    outputNormals.push(vertex.normal.x, vertex.normal.y, vertex.normal.z);
    const remappedHeight = THREE.MathUtils.clamp(
      vertex.heightRatio / visibleTopHeightRatio,
      0,
      1,
    );
    outputUvs.push(vertex.u, uvIncreasesWithHeight ? remappedHeight : 1 - remappedHeight);
  };

  const sourceIndex = source.getIndex();
  const indexCount = sourceIndex?.count ?? position.count;
  const getVertex = (index: number) => sourceIndex ? sourceIndex.getX(index) : index;
  for (let index = 0; index + 2 < indexCount; index += 3) {
    const polygon = clipTriangle([
      readVertex(getVertex(index)),
      readVertex(getVertex(index + 1)),
      readVertex(getVertex(index + 2)),
    ]);
    for (let triangle = 1; triangle + 1 < polygon.length; triangle++) {
      emitVertex(polygon[0]);
      emitVertex(polygon[triangle]);
      emitVertex(polygon[triangle + 1]);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(outputPositions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(outputNormals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(outputUvs, 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function createConformingBodyPrintGeometry(
  source: THREE.Mesh,
  axisX: number,
  axisZ: number,
  printBottom: number,
  printTop: number,
  radialLimit: number,
) {
  const sourceGeometry = source.geometry as THREE.BufferGeometry;
  // Give every triangle its own vertices so triangles crossing the cylindrical
  // UV seam can wrap locally instead of interpolating across the whole image.
  const workingGeometry = sourceGeometry.index ? sourceGeometry.toNonIndexed() : sourceGeometry.clone();
  const position = workingGeometry.getAttribute("position");
  const normal = workingGeometry.getAttribute("normal");
  if (!position || !normal) return sourceGeometry.clone();

  const outputPositions = new Float32Array(position.count * 3);
  const outputNormals = new Float32Array(position.count * 3);
  const outputUvs = new Float32Array(position.count * 2);
  const worldPosition = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(source.matrixWorld);
  const printHeight = Math.max(printTop - printBottom, Number.EPSILON);

  for (let vertex = 0; vertex < position.count; vertex++) {
    worldPosition.fromBufferAttribute(position, vertex).applyMatrix4(source.matrixWorld);
    worldNormal.fromBufferAttribute(normal, vertex).applyMatrix3(normalMatrix).normalize();
    // A conforming shell still needs a tiny real clearance on this model to
    // stay in front of its irregular enamel surface. Fade that clearance to
    // almost zero through the top shoulder, where any offset is visible in
    // silhouette as a lifted decal edge.
    const shoulderTuck = THREE.MathUtils.smoothstep(
      worldPosition.y,
      printTop - printHeight * 0.2,
      printTop,
    );
    worldPosition.addScaledVector(
      worldNormal,
      THREE.MathUtils.lerp(0.0038, 0.0012, shoulderTuck),
    );
    outputPositions.set([worldPosition.x, worldPosition.y, worldPosition.z], vertex * 3);
    outputNormals.set([worldNormal.x, worldNormal.y, worldNormal.z], vertex * 3);
    const angle = Math.atan2(worldPosition.z - axisZ, worldPosition.x - axisX);
    outputUvs.set([
      0.5 - angle / (Math.PI * 2),
      (worldPosition.y - printBottom) / printHeight,
    ], vertex * 2);
  }

  for (let vertex = 0; vertex + 2 < position.count; vertex += 3) {
    const u0 = outputUvs[vertex * 2];
    const u1 = outputUvs[(vertex + 1) * 2];
    const u2 = outputUvs[(vertex + 2) * 2];
    if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > 0.5) {
      if (u0 < 0.5) outputUvs[vertex * 2] += 1;
      if (u1 < 0.5) outputUvs[(vertex + 1) * 2] += 1;
      if (u2 < 0.5) outputUvs[(vertex + 2) * 2] += 1;
    }
  }

  const outputIndices: number[] = [];
  for (let index = 0; index + 2 < position.count; index += 3) {
    const a = index;
    const b = index + 1;
    const c = index + 2;
    const ay = outputPositions[a * 3 + 1];
    const by = outputPositions[b * 3 + 1];
    const cy = outputPositions[c * 3 + 1];
    if (Math.max(ay, by, cy) < printBottom || Math.min(ay, by, cy) > printTop) continue;
    const centerX = (outputPositions[a * 3] + outputPositions[b * 3] + outputPositions[c * 3]) / 3;
    const centerZ = (outputPositions[a * 3 + 2] + outputPositions[b * 3 + 2] + outputPositions[c * 3 + 2]) / 3;
    if (Math.hypot(centerX - axisX, centerZ - axisZ) > radialLimit) continue;
    outputIndices.push(a, b, c);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(outputPositions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(outputNormals, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(outputUvs, 2));
  geometry.setIndex(new THREE.Uint32BufferAttribute(outputIndices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  workingGeometry.dispose();
  return geometry;
}

function clipPrintMaterialToHeight(
  material: THREE.MeshBasicMaterial | THREE.MeshPhysicalMaterial,
  printBottom: number,
  printTop: number,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.printBottom = { value: printBottom };
    shader.uniforms.printTop = { value: printTop };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vPrintY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPrintY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vPrintY;\nuniform float printBottom;\nuniform float printTop;",
      )
      .replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif (vPrintY < printBottom || vPrintY > printTop) discard;",
      );
  };
  material.customProgramCacheKey = () => `new-pot-print-height-${printBottom}-${printTop}`;
}

function softenPrintAtUpperSilhouette(
  material: THREE.MeshBasicMaterial,
  geometry: THREE.BufferGeometry,
  featherUpperEdge = false,
) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return;
  const printHeight = Math.max(box.max.y - box.min.y, Number.EPSILON);
  const fadeBottom = box.max.y - printHeight * 0.28;
  const fadeTop = box.max.y;
  // The 318 1.2L carrier crosses the real shoulder at oblique views. A very
  // thin soft blend prevents alternating depth samples from drawing a jagged
  // yellow/white boundary beneath the handle.
  const edgeFeatherBottom = fadeTop - printHeight * (featherUpperEdge ? 0.024 : 0.012);
  const silhouetteFadeEnd = featherUpperEdge ? 0.28 : 0.11;
  const previousOnBeforeCompile = material.onBeforeCompile.bind(material);
  const previousCacheKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousOnBeforeCompile(shader, renderer);
    shader.uniforms.printFadeBottom = { value: fadeBottom };
    shader.uniforms.printFadeTop = { value: fadeTop };
    shader.uniforms.printEdgeFeatherBottom = { value: edgeFeatherBottom };
    shader.uniforms.printSilhouetteFadeEnd = { value: silhouetteFadeEnd };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vPrintViewNormal;\nvarying float vPrintLocalY;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPrintViewNormal = normalize(normalMatrix * normal);\nvPrintLocalY = position.y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vPrintViewNormal;\nvarying float vPrintLocalY;\nuniform float printFadeBottom;\nuniform float printFadeTop;\nuniform float printEdgeFeatherBottom;\nuniform float printSilhouetteFadeEnd;",
      )
      .replace(
        "#include <alphatest_fragment>",
        `float upperShoulder = smoothstep(printFadeBottom, printFadeTop, vPrintLocalY);
float edgeFacing = abs(normalize(vPrintViewNormal).z);
float silhouetteCoverage = smoothstep(0.025, printSilhouetteFadeEnd, edgeFacing);
float upperEdgeCoverage = ${featherUpperEdge
  ? "1.0 - smoothstep(printEdgeFeatherBottom, printFadeTop, vPrintLocalY)"
  : "1.0"};
diffuseColor.a *= mix(1.0, silhouetteCoverage, upperShoulder) * upperEdgeCoverage;
#include <alphatest_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `${previousCacheKey()}-upper-silhouette-${fadeBottom}-${fadeTop}-${edgeFeatherBottom}-${silhouetteFadeEnd}`;
  material.needsUpdate = true;
}

function cameraDistanceToFitBox(
  camera: THREE.PerspectiveCamera,
  box: THREE.Box3,
  target: THREE.Vector3,
  viewDirection: THREE.Vector3,
  fillRatio = 0.9,
) {
  const right = new THREE.Vector3().crossVectors(camera.up, viewDirection).normalize();
  const viewUp = new THREE.Vector3().crossVectors(viewDirection, right).normalize();
  const tanHalfY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanHalfX = tanHalfY * camera.aspect;
  let distance = 0;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const relative = new THREE.Vector3(x, y, z).sub(target);
        const towardCamera = relative.dot(viewDirection);
        distance = Math.max(
          distance,
          towardCamera + Math.abs(relative.dot(right)) / (tanHalfX * fillRatio),
          towardCamera + Math.abs(relative.dot(viewUp)) / (tanHalfY * fillRatio),
        );
      }
    }
  }
  return distance;
}

function cameraDistanceToFitObject(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  target: THREE.Vector3,
  viewDirection: THREE.Vector3,
  fillRatio = 0.9,
) {
  const right = new THREE.Vector3().crossVectors(camera.up, viewDirection).normalize();
  const viewUp = new THREE.Vector3().crossVectors(viewDirection, right).normalize();
  const tanHalfY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanHalfX = tanHalfY * camera.aspect;
  let distance = 0;
  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.visible) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const localBox = geometry.boundingBox;
    if (!localBox) return;
    for (const x of [localBox.min.x, localBox.max.x]) {
      for (const y of [localBox.min.y, localBox.max.y]) {
        for (const z of [localBox.min.z, localBox.max.z]) {
          const relative = new THREE.Vector3(x, y, z).applyMatrix4(child.matrixWorld).sub(target);
          const towardCamera = relative.dot(viewDirection);
          distance = Math.max(
            distance,
            towardCamera + Math.abs(relative.dot(right)) / (tanHalfX * fillRatio),
            towardCamera + Math.abs(relative.dot(viewUp)) / (tanHalfY * fillRatio),
          );
        }
      }
    }
  });
  return distance;
}

function addStraightened319Model(parent: THREE.Group, model: THREE.Object3D) {
  const correction = new THREE.Group();
  correction.name = "POT_319_OPTICAL_STRAIGHTENING";
  correction.matrixAutoUpdate = false;
  correction.matrix.set(
    1, POT_319_OPTICAL_SHEAR_X_BY_Y, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  correction.add(model);
  parent.add(correction);
}

function extendBodyToTwoLiterLegacy(model: THREE.Object3D) {
  let printSurface: THREE.Mesh | null = null;
  model.traverse((child) => {
    if (child instanceof THREE.Mesh && child.name === "BODY_PRINT_365_99x183") {
      printSurface = child;
    }
  });
  if (!printSurface) return;

  const printGeometry = printSurface.geometry as THREE.BufferGeometry;
  printGeometry.computeBoundingBox();
  const printBox = printGeometry.boundingBox;
  if (!printBox) return;

  let bodyBottom = Number.POSITIVE_INFINITY;
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    geometry.computeBoundingBox();
    if (geometry.boundingBox) bodyBottom = Math.min(bodyBottom, geometry.boundingBox.min.z);
  });
  const bodyTop = printBox.max.z;
  const printHeight = printBox.max.z - printBox.min.z;
  const heightScale = TWO_LITER_WRAP_HEIGHT_MM / STANDARD_WRAP_HEIGHT_MM;
  const extraHeight = printHeight * (heightScale - 1);
  const centerX = (printBox.min.x + printBox.max.x) / 2;
  const centerY = (printBox.min.y + printBox.max.y) / 2;
  const bodyRadius = Math.max(printBox.max.x - printBox.min.x, printBox.max.y - printBox.min.y) / 2;
  const outsideBodyRadius = bodyRadius * 1.12;
  const fixtureMeshes: THREE.Mesh[] = [];
  model.traverse((child) => {
    if (child instanceof THREE.Mesh && child !== printSurface) fixtureMeshes.push(child);
  });

  const printPosition = printGeometry.getAttribute("position");
  for (let index = 0; index < printPosition.count; index++) {
    const z = printPosition.getZ(index);
    printPosition.setZ(index, printBox.min.z + (z - printBox.min.z) * heightScale);
  }
  printPosition.needsUpdate = true;
  printGeometry.computeVertexNormals();
  printGeometry.computeBoundingBox();
  printGeometry.computeBoundingSphere();

  fixtureMeshes.forEach((mesh) => {
    const sourceGeometry = mesh.geometry as THREE.BufferGeometry;
    const sourcePosition = sourceGeometry.getAttribute("position");
    const sourceNormal = sourceGeometry.getAttribute("normal");
    const sourceIndex = sourceGeometry.getIndex();
    if (!sourcePosition) return;

    const bodyPositions: number[] = [];
    const bodyNormals: number[] = [];
    const fixturePositions: number[] = [];
    const fixtureNormals: number[] = [];
    const triangleCount = sourceIndex ? Math.floor(sourceIndex.count / 3) : Math.floor(sourcePosition.count / 3);

    const vertexAt = (triangle: number, corner: number) => sourceIndex
      ? sourceIndex.getX(triangle * 3 + corner)
      : triangle * 3 + corner;

    for (let triangle = 0; triangle < triangleCount; triangle++) {
      const a = vertexAt(triangle, 0);
      const b = vertexAt(triangle, 1);
      const c = vertexAt(triangle, 2);
      const centroidX = (sourcePosition.getX(a) + sourcePosition.getX(b) + sourcePosition.getX(c)) / 3;
      const centroidY = (sourcePosition.getY(a) + sourcePosition.getY(b) + sourcePosition.getY(c)) / 3;
      const centroidZ = (sourcePosition.getZ(a) + sourcePosition.getZ(b) + sourcePosition.getZ(c)) / 3;
      const radialDistance = Math.hypot(centroidX - centerX, centroidY - centerY);
      const isBodyTriangle = radialDistance <= outsideBodyRadius && centroidZ < bodyTop;
      const targetPositions = isBodyTriangle ? bodyPositions : fixturePositions;
      const targetNormals = isBodyTriangle ? bodyNormals : fixtureNormals;

      for (const vertex of [a, b, c]) {
        const x = sourcePosition.getX(vertex);
        const y = sourcePosition.getY(vertex);
        const z = sourcePosition.getZ(vertex);
        targetPositions.push(
          x,
          y,
          isBodyTriangle ? bodyBottom + (z - bodyBottom) * heightScale : z + extraHeight,
        );

        if (sourceNormal) {
          const nx = sourceNormal.getX(vertex);
          const ny = sourceNormal.getY(vertex);
          const nz = isBodyTriangle ? sourceNormal.getZ(vertex) / heightScale : sourceNormal.getZ(vertex);
          const normalLength = Math.hypot(nx, ny, nz) || 1;
          targetNormals.push(nx / normalLength, ny / normalLength, nz / normalLength);
        }
      }
    }

    const createPartGeometry = (positions: number[], normals: number[]) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      if (normals.length === positions.length) {
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      } else {
        geometry.computeVertexNormals();
      }
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return geometry;
    };

    const bodyGeometry = createPartGeometry(bodyPositions, bodyNormals);
    const fixtureGeometry = createPartGeometry(fixturePositions, fixtureNormals);
    mesh.geometry = bodyGeometry;

    const fixtureMesh = new THREE.Mesh(fixtureGeometry, mesh.material);
    fixtureMesh.name = `${mesh.name}_TWO_LITER_FIXTURES`;
    fixtureMesh.position.copy(mesh.position);
    fixtureMesh.quaternion.copy(mesh.quaternion);
    fixtureMesh.scale.copy(mesh.scale);
    fixtureMesh.castShadow = mesh.castShadow;
    fixtureMesh.receiveShadow = mesh.receiveShadow;
    mesh.parent?.add(fixtureMesh);
    sourceGeometry.dispose();
  });
}

// Reshape the 319 rocker in the scan's millimetre frame before the 2L lift.
// The rocker and dome share vertices. Keep the radius on the dome side of
// the joint so narrowing the tab doesn't leave gaps in the circular lid.
function shape319Button(x: number, y: number, h: number, out: THREE.Vector3) {
  const smooth = THREE.MathUtils.smoothstep;
  const head = smooth(h, 219, 224) * smooth(x, 26, 33);
  const width = 1 - 0.28 * head * (1 - smooth(Math.abs(y), 17.5, 27));
  const side = y * width;
  const tip = smooth(x, 45, 60);
  const radial = Math.sqrt(x * x + y * y - side * side);
  const reach = THREE.MathUtils.lerp(radial, x + 8 * head, tip);
  // The shallow finger seat belongs near the free end of the solid top.
  const seat = Math.max(0, 1 - ((reach - 61) ** 2 + side * side) / 81);
  const depth = 0.95 * seat * seat * smooth(h, 226, 232);
  return out.set(reach, side, h - depth);
}

function fill319ButtonTop(model: THREE.Object3D) {
  const shell = model.getObjectByName("POT_ORIGINAL_500K");
  if (!(shell instanceof THREE.Mesh)) return;
  const geometry = shell.geometry as THREE.BufferGeometry;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const normal = new THREE.Vector3();
  const original = new THREE.Vector3();
  const point = new THREE.Vector3();
  const dx = new THREE.Vector3(), dy = new THREE.Vector3(), dh = new THREE.Vector3();
  const jacobian = new THREE.Matrix3();
  for (let i = 0; i < positions.count; i++) {
    let h = -positions.getZ(i) * 1000;
    if (h <= 219) continue;
    const x = positions.getX(i) * 1000 + 10.07;
    const y = positions.getY(i) * 1000;
    if (x <= 26 || Math.abs(y) >= 27) continue;
    normal.fromBufferAttribute(normals, i);
    normal.z *= -1;
    // Fill the scan's original 7 mm recess up to its surrounding surface.
    const localX = x - 47.57;
    const r2 = localX * localX + y * y;
    if (r2 < 121 && h > 226 && normal.z > 0) {
      const blend = THREE.MathUtils.smoothstep(Math.sqrt(r2), 9, 11);
      const height = 234.54 - 0.0079 * localX * localX - 0.0061 * y * y;
      h = THREE.MathUtils.lerp(height, h, blend);
      original.copy(normal);
      normal.set(0.0158 * localX, 0.0122 * y, 1).normalize().lerp(original, blend);
    }
    shape319Button(x, y, h, point);
    positions.setXYZ(i, (point.x - 10.07) / 1000, point.y / 1000, -point.z / 1000);
    // Transform the authored smooth normals with the local deformation.
    const step = 0.01;
    shape319Button(x + step, y, h, dx).sub(point);
    shape319Button(x, y + step, h, dy).sub(point);
    shape319Button(x, y, h + step, dh).sub(point);
    jacobian.set(dx.x, dy.x, dh.x, dx.y, dy.y, dh.y, dx.z, dy.z, dh.z);
    normal.applyNormalMatrix(jacobian.invert().transpose());
    normals.setXYZ(i, normal.x, normal.y, -normal.z);
  }
  positions.needsUpdate = true;
  normals.needsUpdate = true;
}

function extendBodyToTwoLiter(model: THREE.Object3D) {
  let printSurface: THREE.Mesh | null = null;
  const fixtureMeshes: THREE.Mesh[] = [];
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child.name === "BODY_PRINT_365_99x183") printSurface = child;
    else fixtureMeshes.push(child);
  });
  if (!printSurface) return;

  const printGeometry = printSurface.geometry as THREE.BufferGeometry;
  printGeometry.computeBoundingBox();
  const printBox = printGeometry.boundingBox;
  if (!printBox) return;

  let bodyBottomHeight = Number.POSITIVE_INFINITY;
  fixtureMeshes.forEach((mesh) => {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    geometry.computeBoundingBox();
    if (geometry.boundingBox) bodyBottomHeight = Math.min(bodyBottomHeight, -geometry.boundingBox.max.z);
  });

  const printBottomHeight = printBox.min.y;
  const bodyTopHeight = printBox.max.y;
  const printHeight = bodyTopHeight - printBottomHeight;
  const heightScale = TWO_LITER_WRAP_HEIGHT_MM / STANDARD_WRAP_HEIGHT_MM;
  const extraHeight = printHeight * (heightScale - 1);
  // The two capacities share the exact same shoulder, neck and lid tooling.
  // Preserve that authored top section and put all added 2L height into the
  // straight lower wall; stretching the shoulder was corrupting its seam.
  const preservedTopHeight = printHeight * 0.18;
  const preservedTopStartHeight = bodyTopHeight - preservedTopHeight;
  const printLowerScale = (
    preservedTopStartHeight + extraHeight - printBottomHeight
  ) / (preservedTopStartHeight - printBottomHeight);
  const centerX = (printBox.min.x + printBox.max.x) / 2;
  const centerY = (printBox.min.z + printBox.max.z) / 2;
  const bodyRadius = Math.max(printBox.max.x - printBox.min.x, printBox.max.z - printBox.min.z) / 2;
  const outsideBodyRadius = bodyRadius * 1.35;

  const printPosition = printGeometry.getAttribute("position");
  for (let index = 0; index < printPosition.count; index++) {
    const height = printPosition.getY(index);
    const extendedHeight = height >= preservedTopStartHeight
      ? height + extraHeight
      : printBottomHeight + (height - printBottomHeight) * printLowerScale;
    printPosition.setY(index, extendedHeight);
  }
  printPosition.needsUpdate = true;
  printGeometry.computeVertexNormals();
  printGeometry.computeBoundingBox();
  printGeometry.computeBoundingSphere();

  fixtureMeshes.forEach((mesh) => {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const meshIndex = geometry.getIndex();
    if (!position || !meshIndex) return;
    const fixtureLowerScale = (
      preservedTopStartHeight + extraHeight - bodyBottomHeight
    ) / (preservedTopStartHeight - bodyBottomHeight);

    const parent = new Int32Array(position.count);
    const rank = new Uint8Array(position.count);
    for (let vertex = 0; vertex < parent.length; vertex++) parent[vertex] = vertex;

    const findRoot = (vertex: number) => {
      let root = vertex;
      while (parent[root] !== root) root = parent[root];
      while (parent[vertex] !== vertex) {
        const next = parent[vertex];
        parent[vertex] = root;
        vertex = next;
      }
      return root;
    };
    const join = (left: number, right: number) => {
      let leftRoot = findRoot(left);
      let rightRoot = findRoot(right);
      if (leftRoot === rightRoot) return;
      if (rank[leftRoot] < rank[rightRoot]) [leftRoot, rightRoot] = [rightRoot, leftRoot];
      parent[rightRoot] = leftRoot;
      if (rank[leftRoot] === rank[rightRoot]) rank[leftRoot]++;
    };

    for (let index = 0; index + 2 < meshIndex.count; index += 3) {
      const a = meshIndex.getX(index);
      const b = meshIndex.getX(index + 1);
      const c = meshIndex.getX(index + 2);
      join(a, b);
      join(b, c);
    }

    type ComponentStats = { count: number; sumX: number; sumY: number; sumHeight: number };
    const statsByRoot = new Map<number, ComponentStats>();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const root = findRoot(vertex);
      const stats = statsByRoot.get(root) ?? { count: 0, sumX: 0, sumY: 0, sumHeight: 0 };
      stats.count++;
      stats.sumX += position.getX(vertex);
      stats.sumY += position.getY(vertex);
      stats.sumHeight += -position.getZ(vertex);
      statsByRoot.set(root, stats);
    }

    const modeByRoot = new Map<number, "scale" | "shift">();
    statsByRoot.forEach((stats, root) => {
      const componentX = stats.sumX / stats.count;
      const componentY = stats.sumY / stats.count;
      const componentHeight = stats.sumHeight / stats.count;
      const radialDistance = Math.hypot(componentX - centerX, componentY - centerY);
      const preservePart = radialDistance > outsideBodyRadius || componentHeight >= bodyTopHeight;
      const mode = preservePart ? "shift" : "scale";
      modeByRoot.set(root, mode);
    });

    for (let vertex = 0; vertex < position.count; vertex++) {
      const height = -position.getZ(vertex);
      const mode = modeByRoot.get(findRoot(vertex));
      const preserveAuthoredTop = height >= preservedTopStartHeight;
      const extendedHeight = mode === "shift" || preserveAuthoredTop
        ? height + extraHeight
        : bodyBottomHeight + (height - bodyBottomHeight) * fixtureLowerScale;
      position.setZ(vertex, -extendedHeight);
      // Shifted fixture components keep their authored normals. Only the
      // stretched vessel component needs the inverse-scale normal transform;
      // recomputing every normal was what created the dotted 2L seam.
      if (normal && mode === "scale" && !preserveAuthoredTop) {
        const nx = normal.getX(vertex);
        const ny = normal.getY(vertex);
        const nz = normal.getZ(vertex) / fixtureLowerScale;
        const length = Math.hypot(nx, ny, nz) || 1;
        normal.setXYZ(vertex, nx / length, ny / length, nz / length);
      }
    }
    position.needsUpdate = true;
    if (normal) normal.needsUpdate = true;
    else geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

type FixturePartUniforms = {
  capacity?: Capacity;
  bodyColor: { value: THREE.Color };
  fixtureColor: { value: THREE.Color };
  bodyTopHeight: { value: number };
  bodyCenter: { value: THREE.Vector2 };
  fixtureRadius: { value: number };
};

function createFixtureSeamCover(
  printGeometry: THREE.BufferGeometry,
  fixtureColor: string,
) {
  printGeometry.computeBoundingBox();
  const printBox = printGeometry.boundingBox;
  if (!printBox) return null;

  const centerX = (printBox.min.x + printBox.max.x) / 2;
  const centerZ = (printBox.min.z + printBox.max.z) / 2;
  const printHeight = printBox.max.y - printBox.min.y;
  const seamY = printBox.max.y - printHeight * SEAM_RING_HEIGHT_RATIO;
  const coverHeight = 0.0022;
  const geometry = createSeamClippedPrintGeometry(printGeometry);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    position.setX(vertex, centerX + (position.getX(vertex) - centerX) * 1.003);
    position.setZ(vertex, centerZ + (position.getZ(vertex) - centerZ) * 1.003);
  }
  position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({
    color: fixtureColor,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  material.userData.directFixtureColor = true;
  clipPrintMaterialToHeight(material, seamY - coverHeight, seamY);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "FIXTURE_SEAM_COVER";
  // Straddle the joint by less than one source-mesh millimetre, enough to hide
  // the damaged lip without creating a visible collar below the lid.
  mesh.position.y = coverHeight * 0.45;
  mesh.renderOrder = 3;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, material };
}

function createBodySeamCover(
  printGeometry: THREE.BufferGeometry,
  bodyMaterial: THREE.MeshPhysicalMaterial,
  renderOrder = 3,
) {
  printGeometry.computeBoundingBox();
  const printBox = printGeometry.boundingBox;
  if (!printBox) return null;

  const centerX = (printBox.min.x + printBox.max.x) / 2;
  const centerZ = (printBox.min.z + printBox.max.z) / 2;
  const printHeight = printBox.max.y - printBox.min.y;
  const seamY = printBox.max.y - printHeight * SEAM_RING_HEIGHT_RATIO;
  const coverHeight = 0.002;
  const geometry = createSeamClippedPrintGeometry(printGeometry);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    position.setX(vertex, centerX + (position.getX(vertex) - centerX) * 1.01);
    position.setZ(vertex, centerZ + (position.getZ(vertex) - centerZ) * 1.01);
  }
  position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  bodyMaterial.polygonOffset = true;
  bodyMaterial.polygonOffsetFactor = -8;
  bodyMaterial.polygonOffsetUnits = -8;
  bodyMaterial.depthWrite = false;
  clipPrintMaterialToHeight(bodyMaterial, seamY - coverHeight, seamY);
  const mesh = new THREE.Mesh(geometry, bodyMaterial);
  mesh.name = "BODY_SEAM_COVER";
  mesh.position.y = coverHeight * 0.9;
  mesh.renderOrder = renderOrder;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function configureFixturePartMaterial(
  material: THREE.MeshPhysicalMaterial,
  printGeometry: THREE.BufferGeometry,
  bodyColorHex: number,
  fixtureColorHex: string,
  isTwoLiter: boolean,
): FixturePartUniforms | null {
  printGeometry.computeBoundingBox();
  const printBox = printGeometry.boundingBox;
  if (!printBox) return null;

  const centerX = (printBox.min.x + printBox.max.x) / 2;
  const centerY = (printBox.min.z + printBox.max.z) / 2;
  const bodyRadius = Math.max(printBox.max.x - printBox.min.x, printBox.max.z - printBox.min.z) / 2;
  const printHeight = printBox.max.y - printBox.min.y;
  // Both 319 sizes share the same physical lid/body joint. Keeping the same
  // ratio prevents the 2L version from acquiring an artificial dark collar.
  const seamRingRatio = SEAM_RING_HEIGHT_RATIO;
  const uniforms: FixturePartUniforms = {
    bodyColor: { value: new THREE.Color(bodyColorHex) },
    fixtureColor: { value: new THREE.Color(fixtureColorHex) },
    // The UV shell reaches the upper lip of the raised seam ring. The actual
    // lid/body joint is the lower lip, so include the whole ring with the lid.
    bodyTopHeight: { value: printBox.max.y - printHeight * seamRingRatio },
    bodyCenter: { value: new THREE.Vector2(centerX, centerY) },
    // The straight body mask deliberately stops before the handle root. The
    // shader briefly widens it only at the seam to catch the flared shoulder.
    fixtureRadius: { value: bodyRadius * 1.35 },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPartBodyColor = uniforms.bodyColor;
    shader.uniforms.uPartFixtureColor = uniforms.fixtureColor;
    shader.uniforms.uPartBodyTopHeight = uniforms.bodyTopHeight;
    shader.uniforms.uPartBodyCenter = uniforms.bodyCenter;
    shader.uniforms.uPartFixtureRadius = uniforms.fixtureRadius;
    shader.uniforms.uButtonDatum = { value: printBox.max.y };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec2 uPartBodyCenter;
varying vec3 vPartLocalPosition;
varying vec3 vPartRadialViewNormal;`,
      )
      .replace(
        "#include <normal_vertex>",
        `#include <normal_vertex>
vec2 partRadialDirection = normalize(position.xy - uPartBodyCenter);
vPartRadialViewNormal = normalize(normalMatrix * vec3(partRadialDirection, 0.0));`,
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPartLocalPosition = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vPartLocalPosition;
varying vec3 vPartRadialViewNormal;
uniform vec3 uPartBodyColor;
uniform vec3 uPartFixtureColor;
uniform float uPartBodyTopHeight;
uniform float uButtonDatum;
uniform vec2 uPartBodyCenter;
uniform float uPartFixtureRadius;`,
      )
      .replace(
        "vec4 diffuseColor = vec4( diffuse, opacity );",
        `float partHeight = -vPartLocalPosition.z;
float partRadius = length(vPartLocalPosition.xy - uPartBodyCenter);
// The 2L conversion now preserves this authored top section, so a one-pixel
// derivative transition can smooth the colour boundary without exposing the
// old stretched-shoulder speckles.
float partHeightDerivative = fwidth(partHeight);
float partHeightAntialias = max(partHeightDerivative * 1.15, 0.00008);
float partHeightMask = 1.0 - smoothstep(
  uPartBodyTopHeight - partHeightAntialias * 2.0,
  uPartBodyTopHeight,
  partHeight
);
float partNearSeam = step(uPartBodyTopHeight - 0.0025, partHeight);
// The handle lives on the positive-X side. Widen the shoulder mask around the
// rest of the circular seam, but stop before the handle root so its underside
// can never inherit the vessel colour.
float partAwayFromHandle = 1.0 - step(
  uPartFixtureRadius * 0.88,
  vPartLocalPosition.x - uPartBodyCenter.x
);
float partAllowedRadius = mix(
  uPartFixtureRadius,
  uPartFixtureRadius * 1.185,
  partNearSeam * partAwayFromHandle
);
float partRadiusMask = 1.0 - step(partAllowedRadius, partRadius);
float partIsBody = partHeightMask * partRadiusMask;
vec3 partSurfaceColor = mix(uPartFixtureColor, uPartBodyColor, partIsBody);
vec4 diffuseColor = vec4(partSurfaceColor, opacity);`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
// The source GLB has a narrow row of noisy normals along the mould seam.
// Blend only the cylindrical seam back to its true radial normal so dark
// lids do not develop a dotted silver highlight; leave the handle untouched.
// Cover at least a few screen pixels. At a distant camera position the whole
// noisy normal row can otherwise collapse into one shimmering dotted line.
float partSeamFilterWidth = max(fwidth(partHeight) * 4.0, 0.012);
float partSeamNormalBlend = 1.0 - smoothstep(
  0.0,
  partSeamFilterWidth,
  abs(partHeight - uPartBodyTopHeight)
);
float partSeamIsCylinder = partAwayFromHandle;
normal = normalize(mix(
  normal,
  vPartRadialViewNormal,
  partSeamNormalBlend * partSeamIsCylinder
));`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
float partLidSeam = step(uPartBodyTopHeight, partHeight)
  * (1.0 - smoothstep(
      uPartBodyTopHeight,
      uPartBodyTopHeight + partSeamFilterWidth,
      partHeight
    ))
  * partSeamIsCylinder;
material.roughness = mix(material.roughness, 1.0, partLidSeam);
material.specularColor = mix(material.specularColor, vec3(0.0), partLidSeam);
material.specularColorBlended = mix(material.specularColorBlended, vec3(0.0), partLidSeam);
material.specularF90 = mix(material.specularF90, 0.0, partLidSeam);
// The product combines a cream matte vessel with slightly drier white matte
// plastic fixtures, even though both regions share this source mesh.
if (partIsBody < 0.5) {
  material.roughness = max(material.roughness, 0.72);
#ifdef USE_CLEARCOAT
  material.clearcoat = 0.0;
  material.clearcoatRoughness = 0.8;
#endif
}`,
      )
      .replace(
        "#include <tonemapping_fragment>",
        `#include <tonemapping_fragment>
// Local contact shading for the button's rounded hinge and shallow thumb rest.
vec2 button = vec2(vPartLocalPosition.x - uPartBodyCenter.x, vPartLocalPosition.y) * 1000.0;
float buttonHeight = (partHeight - uButtonDatum) * 1000.0;
float joint = length(vec2(min(button.x - 44.9, 0.0), button.y)) - 12.0;
float jointWidth = clamp(0.7 * fwidth(joint), 0.32, 0.8);
float hinge = (1.0 - smoothstep(0.0, jointWidth, abs(joint)))
  * (1.0 - smoothstep(40.0, 45.0, button.x)) * smoothstep(39.0, 46.0, buttonHeight);
vec2 finger = (button - vec2(61.0, 0.0)) / 9.0;
float seat = (1.0 - smoothstep(0.45, 1.0, length(finger))) * smoothstep(45.0, 47.0, buttonHeight);
float edge = smoothstep(37.0, 43.0, button.x) * (1.0 - smoothstep(12.0, 12.6, abs(button.y)))
  * smoothstep(37.0, 40.0, buttonHeight) * (1.0 - smoothstep(44.0, 47.0, buttonHeight));
gl_FragColor.rgb *= 1.0 - 0.62 * hinge - 0.16 * edge - seat * (0.045 - 0.04 * finger.x);`,
      );
    addSteelShader(shader, material, "partIsBody",
      "vec3(position.x, -position.z, position.y) * 1000.0", "vPartRadialViewNormal");
  };
  material.customProgramCacheKey = () => "319-matte-closed-rocker-v1";
  material.needsUpdate = true;
  return uniforms;
}

function updateFixturePartUniforms(
  targets: FixturePartUniforms[],
  bodyColorHex: number,
  fixtureColorHex: string,
) {
  const bodyColor = new THREE.Color(bodyColorHex);
  const fixtureColor = new THREE.Color(fixtureColorHex);
  targets.forEach((uniforms) => {
    uniforms.bodyColor.value.copy(bodyColor);
    uniforms.fixtureColor.value.copy(fixtureColor);
  });
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="slider-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output>{value.toFixed(step < 0.1 ? 2 : 0)}{suffix}</output>
    </label>
  );
}

export function PotStudio() {
  // Load the small manifest and compressed image blobs before creating any
  // WebGL scene. Only the visible vessels are decoded into GPU textures.
  const [draft, setDraft] = useState<{ data: StudioDraft; error: boolean } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const unavailable = () => {
      if (!cancelled) {
        cancelled = true;
        setDraft({ data: { state: null, artworks: [] }, error: true });
      }
    };
    // Private browsing or a busy database must never strand the whole Studio.
    // If reading fails, do not overwrite an unknown previously saved draft.
    const timeout = window.setTimeout(unavailable, 5000);
    readStudioDraft().then(data => {
      if (!cancelled) setDraft({ data, error: false });
    }, unavailable).finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, []);
  if (!draft) return <main className="studio-shell"><div className="studio-draft-loading" role="status">正在读取本机试样记录…</div></main>;
  return <PotStudioSession initialDraft={draft.data} draftReadError={draft.error} />;
}

function PotStudioSession({ initialDraft, draftReadError }: { initialDraft: StudioDraft; draftReadError: boolean }) {
  const query = new URLSearchParams(window.location.search);
  const requestedSet = resolveSetPot(query.get("set"), query.get("capacity"));
  const initialCapacity = requestedSet ?? query.get("capacity");
  const requestedCapacity: Capacity = initialCapacity === "tall" || initialCapacity === "cup62" || initialCapacity === "2.0" || initialCapacity === "145" || initialCapacity === "1.2" || is322Capacity(initialCapacity) ? initialCapacity : "1.6";
  const stored = initialDraft.state;
  const initialLayout = chooseDraftLayout(stored?.layout, requestedCapacity, requestedSet, query.has("capacity") || query.has("set"));
  const [setPot, setKitPot] = useState<SetPot | null>(initialLayout.setPot);
  const family = setPot && setFamily(setPot);
  const [capacity, setCapacity] = useState<Capacity>(initialLayout.capacity);
  const [pairMode, setPairMode] = useState<PairMode>(initialLayout.pairMode);
  const isTwoLiter = capacity === "2.0";
  const isNewPot = capacity === "145";
  const isOneTwoLiter = capacity === "1.2";
  const is322 = is322Capacity(capacity);
  const body322HeightMm = get322BodyHeightMm(capacity);
  const isCup = capacity === "cup62";
  const vessel = isCup ? "杯" : "壶";
  const isTall = capacity === "tall";
  const separateFixtures = is322 || isTall;
  const directPrint = isCup || separateFixtures;
  const directBodyName = isTall ? TALL.bodyName : isCup ? CUP62.bodyName : "BODY_PRINT_364_11x151";
  const isStandaloneModel = isNewPot || isOneTwoLiter || directPrint;
  const [newPotPrintHeightMm, setNewPotPrintHeightMm] = useState(
    Math.min(maximumPrintHeightForCapacity(initialLayout.capacity), stored?.heights[initialLayout.capacity]?.[initialLayout.activePotIndex] ?? maximumPrintHeightForCapacity(initialLayout.capacity)),
  );
  const [artworkGeometryRevision, setArtworkGeometryRevision] = useState(0);
  const newPotPrintHeightsRef = useRef<Record<Capacity, number[]>>({
    "1.6": Array(4).fill(STANDARD_WRAP_HEIGHT_MM),
    "2.0": Array(4).fill(TWO_LITER_WRAP_HEIGHT_MM),
    "1.2": Array(4).fill(POT_12_WRAP_HEIGHT_MM),
    tall: Array(4).fill(TALL.height),
    cup62: Array(4).fill(CUP62.maxPrintHeight),
    "145": Array(4).fill(NEW_POT_WRAP_HEIGHT_MM),
    "322": Array(4).fill(POT_322_BODY_HEIGHT_MM),
    "322-1.0": Array(4).fill(POT_322_VARIANTS["322-1.0"].bodyHeightMm),
    "322-1.6": Array(4).fill(POT_322_VARIANTS["322-1.6"].bodyHeightMm),
    "322-2.0": Array(4).fill(POT_322_VARIANTS["322-2.0"].bodyHeightMm),
    ...Object.fromEntries(Object.entries(stored?.heights ?? {}).map(([key, values]) => [key, values.map(value => Math.min(maximumPrintHeightForCapacity(key as Capacity), value))])),
  });
  const wrapWidthMm = isTall ? TALL.wrapWidth : isCup ? CUP62.wrapWidth : is322 ? POT_322_WRAP_WIDTH_MM : isOneTwoLiter ? POT_12_WRAP_WIDTH_MM : isNewPot ? NEW_POT_WRAP_WIDTH_MM : isTwoLiter ? TWO_LITER_WRAP_WIDTH_MM : WRAP_WIDTH_MM;
  const wrapHeightMm = isOneTwoLiter
    ? POT_12_WRAP_HEIGHT_MM
    : directPrint || isNewPot ? newPotPrintHeightMm : isTwoLiter ? TWO_LITER_WRAP_HEIGHT_MM : STANDARD_WRAP_HEIGHT_MM;
  const templateHeightMm = is322 ? body322HeightMm : isTall ? TALL.height : isCup ? CUP62.maxPrintHeight : isNewPot ? NEW_POT_WRAP_HEIGHT_MM : wrapHeightMm;
  const capacityLabel = CAPACITY_LABELS[capacity];
  const all322 = pairMode === "322-all";
  const displayLabel = setPot ? CAPACITY_LABELS[setPot] + " 套装" : all322 ? "322 四款同框" : pairMode === "none" ? capacityLabel : `${pairMode} 一大一小`;
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const modelMaterialsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
  const printMaterialsRef = useRef<Array<THREE.MeshBasicMaterial | THREE.MeshPhysicalMaterial>>([]);
  const printSurfacesRef = useRef<THREE.Mesh[]>([]);
  const fixtureMaterialsRef = useRef<Array<THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial>>([]);
  const fixturePartUniformsRef = useRef<FixturePartUniforms[]>([]);
  const uploadedTextureRef = useRef<THREE.Texture | null>(null);
  const uploadedAspectRatioRef = useRef<number | null>(null);
  const capacityArtworksRef = useRef<Partial<Record<Capacity, Array<CapacityArtwork | undefined>>>>({});
  const activeCapacityRef = useRef<Capacity>(capacity);
  activeCapacityRef.current = capacity;
  const currentSetRef = useRef(setPot);
  currentSetRef.current = setPot;
  const [groupCount, setGroupCount] = useState(initialLayout.groupCount);
  const [activePotIndex, setActivePotIndex] = useState(initialLayout.activePotIndex);
  const activePotIndexRef = useRef(initialLayout.activePotIndex);
  activePotIndexRef.current = activePotIndex;
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const objectUrlsRef = useRef<Partial<Record<Capacity, Array<string | undefined>>>>({});
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const videoJobRef = useRef<AbortController | null>(null);
  const videoDownloadRef = useRef<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoMessage, setVideoMessage] = useState("");
  const [videoDownload, setVideoDownload] = useState<{ url: string; name: string } | null>(null);
  useEffect(() => () => {
    videoJobRef.current?.abort();
    if (videoDownloadRef.current) URL.revokeObjectURL(videoDownloadRef.current);
  }, []);

  const [loadError, setLoadError] = useState(false);
  const [textureName, setTextureName] = useState("");
  const [texturePreview, setTexturePreview] = useState("");
  const [textureError, setTextureError] = useState("");
  const [settings, setSettings] = useState<TextureSettings>(() => ({ ...(stored?.settings[initialLayout.capacity]?.[initialLayout.activePotIndex] ?? INITIAL_SETTINGS) }));
  const settingsByCapacityRef = useRef<Record<Capacity, TextureSettings[]>>({
    "1.6": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "2.0": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "1.2": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    tall: Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    cup62: Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "145": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "322": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "322-1.0": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "322-1.6": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    "322-2.0": Array.from({ length: 4 }, () => ({ ...INITIAL_SETTINGS })),
    ...stored?.settings,
  });
  const [finish, setFinish] = useState<Finish>(stored && stored.layout.capacity === initialLayout.capacity && stored.layout.setPot === initialLayout.setPot
    ? stored.finish : !setPot && (capacity === "1.6" || capacity === "2.0") ? "gloss" : "matte");
  const capacityPalettesRef = useRef({
    ...createCapacityPalettes(DEFAULT_BODY_COLOR, DEFAULT_LID_COLOR),
    tall: { bodyColor: "#ffffff", lidColor: CHARCOAL_LID_COLOR },
    ...stored?.palettes,
  });
  const [bodyColor, setBodyColorState] = useState<string>(capacityPalettesRef.current[capacity].bodyColor);
  const [lidColor, setLidColorState] = useState<string>(capacityPalettesRef.current[capacity].lidColor);
  const activeArt = capacityArtworksRef.current[capacity]?.[activePotIndex];
  const plaidLook = activeArt?.plaid?.look;
  const [, setPlaidRevision] = useState(0);
  const changePlaidLook = (look: PlaidLook) => {
    if (!activeArt?.plaid || look === plaidLook) return;
    setPlaidProof(activeArt.texture, activeArt.plaid, look);
    const key = draftArtworkKey(capacity, activePotIndex);
    const record = artworkFilesRef.current.get(key);
    if (record) {
      const next = { ...record, plaidLook: look };
      artworkFilesRef.current.set(key, next);
      if (!draftReadError) trackDraftWrite(saveStudioArtwork(next));
    }
    setPlaidRevision(revision => revision + 1);
  };
  const [tallTrim, setTallTrim] = useState<TallTrim | null>(stored?.tallTrim ?? null);
  const [tallPart, setTallPart] = useState<TallPart>(stored?.tallPart ?? "lid");
  const trimColor = tallTrim && tallPart !== "lid" ? tallTrim[tallPart] : lidColor;
  const [steelBodies, setSteelBodies] = useState<Partial<Record<Capacity, boolean>>>(stored?.steelBodies ?? {});
  const steelSelected = !isCup && Boolean(steelBodies[capacity]);
  const selectSteel = (enabled: boolean) => {
    if (isCup || enabled === steelSelected) return;
    if (enabled) setLidColor(CHARCOAL_LID_COLOR);
    setSteelBodies(previous => ({ ...previous, [capacity]: enabled }));
  };
  // Write before render/load so quick target switches cannot cross-save colours.
  const setBodyColor = (color: string) => {
    if (steelSelected) selectSteel(false);
    setPaletteColor(capacityPalettesRef.current, capacity, "bodyColor", color);
    setBodyColorState(color);
  };
  const setLidColor = (color: string) => {
    setPaletteColor(capacityPalettesRef.current, capacity, "lidColor", color);
    setLidColorState(color);
  };
  const [isDragging, setIsDragging] = useState(false);
  const [draggingPotIndex, setDraggingPotIndex] = useState<number | null>(null);
  const potDirectionsRef = useRef({ ...createPotDirections(), ...stored?.directions });
  const potTurntablesRef = useRef<PotTurntable[]>([]);
  const changeTrimColor = (color: string) => {
    if (!tallTrim || tallPart === "lid") setLidColor(color);
    else setTallTrim({ ...tallTrim, [tallPart]: color });
  };
  const [rotationTargetIndex, setRotationTargetIndex] = useState(initialLayout.rotationTargetIndex);
  const [, setDirectionRevision] = useState(0);
  const setPart = setIndex(capacity, activePotIndex);
  const setLabels = ["壶身", "小杯 1", "小杯 2"];
  const isMultiPot = !!setPot || pairMode !== "none" || groupCount > 1;
  // The same frontal view applies to a single 319 pot as well as its rows.
  const sceneCapacity = setPot ?? capacity;
  const is319Row = sceneCapacity === "1.6" || sceneCapacity === "2.0";
  // Only shader uniforms change when adjusting the tall pot artwork.
  const sceneHeight = isTall ? TALL.height : setPot ? newPotPrintHeightsRef.current[setPot][0] : newPotPrintHeightMm;
  const selectedPair = getPairCapacities(pairMode, capacity);
  const rotationTargets = setPot ? setTargets(setPot) : pairMode !== "none"
    ? selectedPair.map(kind => ({ capacity: kind, slot: 0 }))
    : Array.from({ length: groupCount }, (_, slot) => ({ capacity, slot }));
  const selectedRotationIndex = Math.min(rotationTargetIndex, rotationTargets.length - 1);
  const rotationTarget = rotationTargets[selectedRotationIndex];
  const rotationAngle = potDirectionsRef.current[rotationTarget.capacity][rotationTarget.slot];
  const rotationTargetLabel = setPot ? setLabels[selectedRotationIndex] : all322 ? CAPACITY_LABELS[rotationTarget.capacity] : pairMode !== "none"
    ? `${selectedRotationIndex === 0 ? "小壶" : "大壶"} · ${CAPACITY_LABELS[rotationTarget.capacity]}`
    : `第 ${selectedRotationIndex + 1} 只`;
  const rotatePot = (index: number, degrees: number) => {
    const key = rotationTargets[index];
    if (!key) return;
    setPotDirection(potTurntablesRef.current, potDirectionsRef.current, key, degrees);
    setDirectionRevision(revision => revision + 1);
  };
  // Pointer handlers use the latest target without rebuilding the GLB scene.
  const rotatePotRef = useRef(rotatePot);
  rotatePotRef.current = rotatePot;
  const rotationTargetIndexRef = useRef(selectedRotationIndex);
  rotationTargetIndexRef.current = selectedRotationIndex;

  const artworkFilesRef = useRef(new Map(initialDraft.artworks.map(art => [art.key, art])));
  const artworkLoadsRef = useRef(new Map<string, Promise<void>>());
  const [draftStatus, setDraftStatus] = useState<"saving" | "saved" | "error">(draftReadError ? "error" : "saving");
  const pendingWritesRef = useRef(new Set<Promise<void>>());
  const draftWriteFailedRef = useRef(draftReadError);
  const draftTimerRef = useRef<number | null>(null);
  const lastQueuedStateRef = useRef("");
  const lastScheduledStateRef = useRef("");
  const imageExportQueuedRef = useRef(false);
  const layout = { capacity, setPot, pairMode, groupCount, activePotIndex, rotationTargetIndex };
  const layoutKey = draftLayoutKey(layout);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (initialLayout.setPot) {
      url.searchParams.set("set", setFamily(initialLayout.setPot));
      url.searchParams.set("capacity", initialLayout.setPot);
    } else {
      url.searchParams.delete("set");
      if (initialLayout.capacity === "1.6") url.searchParams.delete("capacity");
      else url.searchParams.set("capacity", initialLayout.capacity);
    }
    window.history.replaceState({}, "", url);
  }, []);
  const storedViewRef = useRef<DraftView | undefined>(stored?.view?.layout === draftLayoutKey(initialLayout) ? stored.view : undefined);
  const draftViewRef = useRef<DraftView | undefined>(storedViewRef.current);
  const latestLayoutRef = useRef(layout);
  latestLayoutRef.current = layout;

  const trackDraftWrite = (write: Promise<void>) => {
    if (!pendingWritesRef.current.size) draftWriteFailedRef.current = false;
    pendingWritesRef.current.add(write);
    setDraftStatus("saving");
    void write.catch(() => {
      draftWriteFailedRef.current = true;
    }).finally(() => {
      pendingWritesRef.current.delete(write);
      if (!pendingWritesRef.current.size) setDraftStatus(draftWriteFailedRef.current ? "error" : "saved");
    });
  };
  const snapshotRef = useRef<() => StudioDraftState>(() => { throw new Error("草稿尚未初始化"); });
  snapshotRef.current = () => ({
    version: 1, layout: latestLayoutRef.current, finish, steelBodies, tallTrim, tallPart,
    settings: settingsByCapacityRef.current, heights: newPotPrintHeightsRef.current,
    palettes: capacityPalettesRef.current, directions: potDirectionsRef.current, view: draftViewRef.current,
  });
  const persistDraftRef = useRef<() => void>(() => {});
  persistDraftRef.current = () => {
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = null;
    if (draftReadError) return;
    const json = JSON.stringify(snapshotRef.current());
    lastScheduledStateRef.current = json;
    if (json === lastQueuedStateRef.current) return;
    lastQueuedStateRef.current = json;
    // Clone snapshot refs at the time we schedule the transaction.
    trackDraftWrite(saveStudioState(JSON.parse(json)));
  };
  const scheduleDraftRef = useRef<() => void>(() => {});
  scheduleDraftRef.current = () => {
    if (draftReadError) return;
    const json = JSON.stringify(snapshotRef.current());
    if (json === lastQueuedStateRef.current || json === lastScheduledStateRef.current) return;
    lastScheduledStateRef.current = json;
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => persistDraftRef.current(), 130);
  };
  // Refs can be mutated by texture/turntable controls, so inspect their small
  // state snapshot after each committed render, not just one selected model.
  useEffect(() => { scheduleDraftRef.current(); });
  useEffect(() => {
    const onHidden = () => { if (document.hidden) persistDraftRef.current(); };
    const onPageHide = () => persistDraftRef.current();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    };
  }, []);
  const flushDraft = async () => {
    persistDraftRef.current();
    while (pendingWritesRef.current.size) await Promise.allSettled([...pendingWritesRef.current]);
  };
  const recordView = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls || !modelRef.current || storedViewRef.current || videoJobRef.current || imageExportQueuedRef.current) return;
    draftViewRef.current = {
      layout: draftLayoutKey(latestLayoutRef.current),
      position: camera.position.toArray(), target: controls.target.toArray(),
    };
    scheduleDraftRef.current();
  };
  useEffect(() => {
    if (!ready || !cameraRef.current || !controlsRef.current) return;
    const view = storedViewRef.current;
    storedViewRef.current = undefined;
    if (view?.layout === layoutKey) {
      cameraRef.current.position.fromArray(view.position);
      controlsRef.current.target.fromArray(view.target);
      controlsRef.current.update();
    }
    recordView();
  }, [ready, layoutKey]);

  // Lazily decode only artwork required by the currently visible scene. The
  // stored blobs for other capacities/slots are kept compressed until needed.
  const restoreStoredArtwork = async (kind: Capacity, slot: number) => {
    const key = draftArtworkKey(kind, slot);
    if (capacityArtworksRef.current[kind]?.[slot]) return;
    const pending = artworkLoadsRef.current.get(key);
    if (pending) return pending;
    const record = artworkFilesRef.current.get(key);
    if (!record) return;
    const urls = objectUrlsRef.current[kind] ?? [];
    objectUrlsRef.current[kind] = urls;
    if (urls[slot]) return; // A new upload already owns this slot.
    const url = URL.createObjectURL(record.blob);
    urls[slot] = url;
    const load = (async () => {
      let texture: THREE.Texture | undefined;
      try {
        texture = await new THREE.TextureLoader().loadAsync(url);
        if (urls[slot] !== url || artworkFilesRef.current.get(key) !== record) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.flipY = kind === "tall" || kind === "cup62" || kind === "145" || kind === "1.2" || is322Capacity(kind);
        const maxAnisotropy = rendererRef.current?.capabilities.getMaxAnisotropy() ?? 1;
        texture.anisotropy = kind === "tall" ? Math.min(maxAnisotropy, 4) : maxAnisotropy;
        applyArtworkTextureTransform(texture, settingsByCapacityRef.current[kind][slot], kind);
        const image = texture.image as { width?: number; height?: number };
        const aspectRatio = image.width && image.height ? image.width / image.height : null;
        const plaid = record.blob.type === "image/png" ? findPlaid(texture) : undefined;
        if (plaid && record.plaidLook && record.plaidLook !== "alpha") setPlaidProof(texture, plaid, record.plaidLook);
        const items = capacityArtworksRef.current[kind] ?? [];
        capacityArtworksRef.current[kind] = items;
        items[slot] = { texture, plaid, preview: url, name: record.name, aspectRatio };
        if (activeCapacityRef.current === kind && activePotIndexRef.current === slot) {
          uploadedTextureRef.current = texture;
          uploadedAspectRatioRef.current = aspectRatio;
          setTextureName(record.name);
          setTexturePreview(url);
        }
      } catch {
        texture?.dispose();
        if (urls[slot] === url) {
          URL.revokeObjectURL(url);
          urls[slot] = undefined;
          setTextureError("部分本机图案无法恢复，请重新选择该图案。");
          setDraftStatus("error");
        }
      }
    })();
    artworkLoadsRef.current.set(key, load);
    try { await load; } finally { artworkLoadsRef.current.delete(key); }
  };

  const needsFrame = useRef(true);
  useEffect(() => { needsFrame.current = true; });

  const resetView = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    if (is319Row) clearOrbitMomentum(controls);
    const resetPolarAngle = setPot || pairMode !== "none" || is319Row
      ? PAIR_LOCKED_POLAR_ANGLE
      : isNewPot
        ? NEW_POT_LOCKED_POLAR_ANGLE
        : isOneTwoLiter || directPrint ? POT_12_LOCKED_POLAR_ANGLE : LOCKED_POLAR_ANGLE;
    controls.minPolarAngle = resetPolarAngle;
    controls.maxPolarAngle = resetPolarAngle;
    if (setPot || pairMode !== "none" || is319Row) camera.position.copy(PAIR_CAMERA_POSITION);
    else if (isNewPot) camera.position.copy(NEW_POT_CAMERA_POSITION);
    else if (isOneTwoLiter || directPrint) camera.position.copy(POT_12_CAMERA_POSITION);
    else if (isTwoLiter) camera.position.set(3.2, 1.35, 4.8);
    else camera.position.set(3.65, 1.22, 5.47);
    if (setPot || pairMode !== "none" || is319Row) controls.target.copy(PAIR_CAMERA_TARGET);
    else if (isNewPot) controls.target.copy(NEW_POT_CAMERA_TARGET);
    else if (isOneTwoLiter || directPrint) controls.target.copy(POT_12_CAMERA_TARGET);
    else controls.target.set(0, -0.05, 0);
    if ((setPot || pairMode !== "none" || groupCount > 1 || directPrint || is319Row) && modelRef.current) {
      const displayBox = new THREE.Box3().setFromObject(modelRef.current, !!setPot);
      const visualCenter = displayBox.getCenter(new THREE.Vector3());
      if (pairMode === "318") visualCenter.y -= 0.28;
      const centerShift = visualCenter.y - controls.target.y;
      controls.target.set(visualCenter.x, visualCenter.y, visualCenter.z);
      camera.position.y += centerShift;
      const viewDirection = is319Row ? POT_319_ROW_VIEW_DIRECTION : camera.position.clone().sub(controls.target).normalize();
      const fittedDistance = cameraDistanceToFitBox(camera, displayBox, visualCenter, viewDirection, setPot ? 0.87 : all322 ? 0.92 : pairMode === "322" || pairMode === "319" ? 0.86 : pairMode !== "none" ? 0.64 : is319Row && groupCount === 1 ? 0.8 : 0.88);
      camera.position.copy(visualCenter).addScaledVector(viewDirection, fittedDistance);
    }
    controls.update();
  }, [isTwoLiter, isOneTwoLiter, isNewPot, directPrint, groupCount, pairMode, is319Row, setPot]);

  const showFrontView = useCallback(() => {
    if (isMultiPot) {
      rotatePotRef.current(rotationTargetIndexRef.current, 0);
      return;
    }
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    if (is319Row) clearOrbitMomentum(controls);
    const distance = camera.position.distanceTo(controls.target);
    const frontPolarAngle = setPot || pairMode !== "none" || is319Row
      ? PAIR_LOCKED_POLAR_ANGLE
      : isNewPot
        ? NEW_POT_LOCKED_POLAR_ANGLE
        : isOneTwoLiter || directPrint ? POT_12_LOCKED_POLAR_ANGLE : LOCKED_POLAR_ANGLE;
    const horizontalDistance = Math.sin(frontPolarAngle) * distance;
    const verticalOffset = Math.cos(frontPolarAngle) * distance;
    controls.minPolarAngle = frontPolarAngle;
    controls.maxPolarAngle = frontPolarAngle;
    camera.up.set(0, 1, 0);
    camera.position.set(
      controls.target.x,
      controls.target.y + verticalOffset,
      controls.target.z + horizontalDistance,
    );
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    controls.update();
  }, [pairMode, isNewPot, isOneTwoLiter, directPrint, isMultiPot, is319Row, setPot]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    setReady(false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8f8f6);

    // A narrower field of view keeps the short cup's lip and liner in view.
    const camera = new THREE.PerspectiveCamera(setPot ? 21 : all322 ? 14 : isTall ? 12 : isCup ? 18 : 34, 1, 0.01, 100);
    if (setPot || pairMode !== "none" || is319Row) camera.position.copy(PAIR_CAMERA_POSITION);
    else if (isNewPot) camera.position.copy(NEW_POT_CAMERA_POSITION);
    else if (isOneTwoLiter || directPrint) camera.position.copy(POT_12_CAMERA_POSITION);
    else if (isTwoLiter) camera.position.set(3.2, 1.35, 4.8);
    else camera.position.set(3.65, 1.22, 5.47);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setClearColor(0xf8f8f6, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Keep the cream matte product softly exposed against the clean studio background.
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = !isTall;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-label", "可旋转的壶体 3D 预览");
    viewport.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // A neutral studio environment is visible only in material reflections.
    // It adds the broad, soft highlight roll-off of a photographed product.
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const studioEnvironment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: isTall ? 64 : 256 });
    if (studioEnvironment) scene.environment = studioEnvironment.texture;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.enableRotate = !isMultiPot;
    const lockedPolarAngle = setPot || pairMode !== "none" || is319Row
      ? PAIR_LOCKED_POLAR_ANGLE
      : isNewPot
      ? NEW_POT_LOCKED_POLAR_ANGLE
      : isOneTwoLiter || directPrint ? POT_12_LOCKED_POLAR_ANGLE : LOCKED_POLAR_ANGLE;
    controls.minPolarAngle = lockedPolarAngle;
    controls.maxPolarAngle = lockedPolarAngle;
    controls.minDistance = 2.2;
    controls.maxDistance = all322 ? 85 : isTall ? 48 : setPot || pairMode !== "none" || groupCount > 1 ? 30 : isCup ? 22 : isTwoLiter ? 9 : 11.5;
    if (setPot || pairMode !== "none" || is319Row) controls.target.copy(PAIR_CAMERA_TARGET);
    else if (isNewPot) controls.target.copy(NEW_POT_CAMERA_TARGET);
    else if (isOneTwoLiter || directPrint) controls.target.copy(POT_12_CAMERA_TARGET);
    else controls.target.set(0, -0.05, 0);
    controlsRef.current = controls;

    const canvas = renderer.domElement;
    if (isMultiPot) canvas.style.cursor = "grab";
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const touches = new Set<number>();
    let turnDrag: { pointerId: number; startX: number; starts: PotTurnStart[] } | null = null;
    const startPotTurn = (event: PointerEvent) => {
      if (!isMultiPot || (event.pointerType !== "touch" && event.button !== 0)) return;
      if (event.pointerType === "touch") touches.add(event.pointerId);
      if (touches.size > 1) {
        turnDrag = null;
        canvas.style.cursor = "grab";
        return; // Let OrbitControls retain two-finger zoom.
      }
      const group = modelRef.current;
      if (!group) return;
      const bounds = canvas.getBoundingClientRect();
      pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
      group.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(group, true).find(item => directionIndexForObject(item.object) !== null);
      const index = hit ? directionIndexForObject(hit.object) : null;
      if (index !== null) setRotationTargetIndex(index);
      const starts = potTurntablesRef.current.flatMap((target, targetIndex) => index === null || targetIndex === index
        ? [{ index: targetIndex, angle: potDirectionsRef.current[target.key.capacity][target.key.slot] }]
        : []);
      if (!starts.length) return;
      turnDrag = { pointerId: event.pointerId, startX: event.clientX, starts };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    };
    const movePotTurn = (event: PointerEvent) => {
      if (!turnDrag || event.pointerId !== turnDrag.pointerId || touches.size > 1) return;
      applyPotTurnDrag(potTurntablesRef.current, potDirectionsRef.current, turnDrag.starts, (event.clientX - turnDrag.startX) * 0.4);
      setDirectionRevision(revision => revision + 1);
    };
    const endPotTurn = (event: PointerEvent) => {
      touches.delete(event.pointerId);
      if (!turnDrag || event.pointerId !== turnDrag.pointerId) return;
      turnDrag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      canvas.style.cursor = "grab";
    };
    canvas.addEventListener("pointerdown", startPotTurn);
    canvas.addEventListener("pointermove", movePotTurn);
    canvas.addEventListener("pointerup", endPotTurn);
    canvas.addEventListener("pointercancel", endPotTurn);

    // Use neutral, symmetrical studio lights so uploaded artwork keeps the
    // same colour on the left and right sides of the pot.
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b8b8, 1.05));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(4.5, 5.5, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const fill = new THREE.DirectionalLight(0xffffff, 0.9);
    fill.position.set(-4.5, 5.5, 4.5);
    const rim = new THREE.DirectionalLight(0xffffff, 0.7);
    rim.position.set(0, 4, -5);

    // Long softboxes produce the broad, readable highlight bands visible on
    // the real coated vessel, without changing the established scene exposure.
    RectAreaLightUniformsLib.init();
    const frontSoftbox = new THREE.RectAreaLight(0xffffff, 2.0, 2.4, 0.28);
    frontSoftbox.position.set(-1.7, 1.45, 3.6);
    frontSoftbox.lookAt(0, 0.05, 0);
    const sideSoftbox = new THREE.RectAreaLight(0xffffff, 0.8, 1.5, 0.22);
    sideSoftbox.position.set(3.2, 0.85, 1.5);
    sideSoftbox.lookAt(0, 0, 0);
    const lights = new THREE.Group();
    lights.add(key, fill, rim, frontSoftbox, sideSoftbox);
    scene.add(lights);

    // Match the original rear view, including its room reflections. Keep the
    // same lighting relative to the viewer as a single pot is turned.
    if (!isCup || setPot) {
      const orientLights = () => {
        const yaw = controls.getAzimuthalAngle() + Math.PI;
        lights.rotation.y = yaw;
        scene.environmentRotation.y = yaw;
      };
      orientLights();
      controls.addEventListener("change", orientLights);
    }

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(7, 96),
      isTwoLiter
        ? new THREE.MeshStandardMaterial({ color: 0xbeb7a9, roughness: 0.92 })
        : new THREE.ShadowMaterial({ color: 0x73716c, opacity: 0.08, transparent: true }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.24;
    floor.name = "studio-floor";
    floor.receiveShadow = true;
    floor.visible = false;
    scene.add(floor);

    let disposed = false;
    let dracoLoader: { dispose: () => void } | null = null;
    const loadMixedPair = async (single319Kind?: "1.6" | "2.0") => {
      const { DRACOLoader } = await import("three/examples/jsm/loaders/DRACOLoader.js");
      if (disposed) return;
      dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath("/");
      const loader = new GLTFLoader();
      loader.setDRACOLoader(dracoLoader);
      const uses319PairRecipe = pairMode === "319" || Boolean(single319Kind) || family === "319";
      const pairCapacities: Capacity[] = setPot ? [setPot] : single319Kind
        ? [single319Kind]
        : selectedPair;
      const modelPath = (kind: Capacity) => is322Capacity(kind) ? "/pot-322.glb" : kind === "1.2" ? "/pot-318-small.glb" : kind === "145" ? "/pot-145.glb" : "/pot.glb";
      try {
        // All 322 capacities share the same scan. Parse once, then resize
        // independent scene clones before assigning each pot's materials.
        const shared322 = all322 ? await loader.loadAsync(modelPath("322")) : null;
        const gltfs = shared322
          ? pairCapacities.map(() => ({ scene: shared322.scene.clone(true) }))
          : await Promise.all(pairCapacities.map((kind) => loader.loadAsync(modelPath(kind))));
        if (disposed) return;
        const allBodyMaterials: THREE.MeshPhysicalMaterial[] = [];
        const allFixtureMaterials: Array<THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial> = [];
        const allFixturePartUniforms: FixturePartUniforms[] = [];
        const allPrintMaterials: Array<THREE.MeshBasicMaterial | THREE.MeshPhysicalMaterial> = [];
        const allPrintSurfaces: THREE.Mesh[] = [];

        const makePairProduct = (gltf: { scene: THREE.Group }, kind: Capacity) => {
          const { bodyColor, lidColor } = capacityPalettesRef.current[kind];
          const pairIsTwoLiter = kind === "2.0";
          const pairIsNewPot = kind === "145";
          const pairIsOneTwoLiter = kind === "1.2";
          const pairIs322 = is322Capacity(kind);
          const pairIsStandalone = pairIsNewPot || pairIsOneTwoLiter || pairIs322;
          const model = gltf.scene;
          // Use the unmodified scan as the common physical scale for each 322 pair.
          const reference322Size = pairIs322 ? new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()) : null;
          if (pairIs322) configure322ModelHeight(model, get322BodyHeightMm(kind));
          if (uses319PairRecipe) fill319ButtonTop(model);
          if (pairIsTwoLiter) extendBodyToTwoLiter(model);
          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const rawCenter = rawBox.getCenter(new THREE.Vector3());
          const sizingSize = reference322Size ?? rawSize;
          const scale = 2.55 / Math.max(sizingSize.x, sizingSize.y, sizingSize.z);
          model.scale.setScalar(scale);
          model.position.copy(rawCenter.multiplyScalar(-scale));
          model.updateMatrixWorld(true);
          const alignedBox = new THREE.Box3().setFromObject(model);
          model.position.y += -1.16 - alignedBox.min.y;
          model.updateMatrixWorld(true);

          const surface = uses319PairRecipe ? FINISH_SURFACE.gloss : pairIsTwoLiter ? FINISH_SURFACE.gloss : FINISH_SURFACE.matte;
          // 319 pair and single products deliberately start from the same
          // glossy shared-shell material. The common part shader below turns
          // only the plastic fixtures matte in both render paths.
          const fixtureSurface = pairIs322 ? MATTE_PLASTIC_SURFACE : surface;
          const bodyMaterial = new THREE.MeshPhysicalMaterial({
            color: bodyColor, roughness: surface.roughness, metalness: 0, clearcoat: surface.clearcoat,
            clearcoatRoughness: surface.clearcoatRoughness, ior: 1.46, specularIntensity: 0.42,
            envMapIntensity: 0.55, side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
          });
          const fixtureMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff, roughness: fixtureSurface.roughness, metalness: 0, clearcoat: fixtureSurface.clearcoat,
            clearcoatRoughness: fixtureSurface.clearcoatRoughness, ior: 1.46,
            specularIntensity: uses319PairRecipe ? 0.42 : 0.36,
            envMapIntensity: uses319PairRecipe ? 0.55 : 0.42,
            side: THREE.DoubleSide,
          });
          tagPaletteMaterial(bodyMaterial, kind);
          tagPaletteMaterial(fixtureMaterial, kind);
          const artwork = capacityArtworksRef.current[kind]?.[0];
          if (pairIs322) {
            configure322FixtureColor(fixtureMaterial, lidColor);
            bodyMaterial.polygonOffset = false;
            bodyMaterial.map = artwork?.texture ?? null;
            configure322BodyPrint(bodyMaterial, newPotPrintHeightsRef.current[kind][0], get322BodyHeightMm(kind));
          }
          const printMaterial = new THREE.MeshBasicMaterial({
            color: 0xffffff, map: artwork?.texture ?? null, side: THREE.FrontSide,
            transparent: true, alphaTest: 0.001, depthWrite: false, polygonOffset: true,
            polygonOffsetFactor: pairIsOneTwoLiter ? -16 : -4,
            polygonOffsetUnits: pairIsOneTwoLiter ? -16 : -4,
          });
          printMaterial.toneMapped = false;
          if (artwork) {
            artwork.texture.flipY = pairIsStandalone;
            artwork.texture.needsUpdate = true;
          }
          let printSource: THREE.Mesh | null = null;
          let firstSurface: THREE.Mesh | null = null;
          model.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            child.castShadow = false;
            child.receiveShadow = false;
            if ((pairIs322 && child.name === "BODY_PRINT_364_11x151")
              || (!pairIsStandalone && child.name === "BODY_PRINT_365_99x183")) {
              child.material = bodyMaterial;
              printSource = child;
            } else if (pairIsStandalone && !pairIs322) {
              child.material = bodyMaterial;
              if (!firstSurface) firstSurface = child;
            } else {
              child.material = fixtureMaterial;
            }
          });
          let fixturePartUniforms: FixturePartUniforms | null = null;
          if (is318Capacity(kind) && firstSurface) {
            configure318PartColors(bodyMaterial, firstSurface, model, kind, lidColor);
          }
          if (uses319PairRecipe && printSource) {
            fixturePartUniforms = configureFixturePartMaterial(
              fixtureMaterial,
              printSource.geometry as THREE.BufferGeometry,
              new THREE.Color(bodyColor).getHex(),
              lidColor,
              pairIsTwoLiter,
            );
            if (fixturePartUniforms) {
              fixturePartUniforms.capacity = kind;
              allFixturePartUniforms.push(fixturePartUniforms);
            }
          }
          let overlay: THREE.Mesh | null = null;
          if (pairIs322 && printSource) {
            // Print directly on the real body, with no additional carrier.
            overlay = printSource;
            overlay.renderOrder = 1;
            overlay.visible = true;
          } else if (printSource) {
            overlay = printSource.clone(false) as THREE.Mesh;
            overlay.name = "BODY_PRINT_MIXED_PAIR_OVERLAY";
            const maximumPrintHeight = maximumPrintHeightForCapacity(kind);
            const artworkHeight = newPotPrintHeightsRef.current[kind][0];
            overlay.geometry = createSeamClippedPrintGeometry(
              printSource.geometry as THREE.BufferGeometry,
              artworkHeight / maximumPrintHeight,
            );
            overlay.material = printMaterial;
            overlay.renderOrder = 2;
            overlay.visible = Boolean(artwork);
            printSource.parent?.add(overlay);
            // POT_ORIGINAL_500K already contains the complete vessel shell.
            // BODY_PRINT is only an artwork carrier; rendering both surfaces
            // produces a dark, flickering overlap line around the upper seam.
            printSource.visible = false;
          } else if (pairIsNewPot && firstSurface) {
            const bodyBandBottom = -1.11;
            const bodyBandHeight = 2.55 * (NEW_POT_WRAP_HEIGHT_MM / NEW_POT_OVERALL_HEIGHT_MM);
            const printBottom = bodyBandBottom + bodyBandHeight * (5 / NEW_POT_BODY_HEIGHT_MM);
            const printTop = printBottom + bodyBandHeight * (newPotPrintHeightsRef.current[kind][0] / NEW_POT_BODY_HEIGHT_MM);
            const radialLimit = Math.min(rawSize.x, rawSize.z) * scale * 0.61;
            clipPrintMaterialToHeight(printMaterial, printBottom, printTop);
            overlay = new THREE.Mesh(createConformingBodyPrintGeometry(
              firstSurface, model.position.x, model.position.z, printBottom, printTop, radialLimit,
            ), printMaterial);
            overlay.name = "BODY_PRINT_MIXED_PAIR_OVERLAY";
            overlay.renderOrder = 2;
            overlay.visible = Boolean(artwork);
            model.add(overlay);
          } else if (pairIsOneTwoLiter && firstSurface) {
            clipPrintMaterialToHeight(
              printMaterial,
              POT_12_PRINT_BOTTOM,
              POT_12_PRINT_TOP,
            );
            overlay = new THREE.Mesh(createPot12PrintGeometry(), printMaterial);
            overlay.name = "BODY_PRINT_MIXED_PAIR_OVERLAY";
            overlay.renderOrder = 2;
            overlay.visible = Boolean(artwork);
            model.add(overlay);
          }
          if (overlay && !pairIsOneTwoLiter && !pairIs322) {
            softenPrintAtUpperSilhouette(
              printMaterial,
              overlay.geometry as THREE.BufferGeometry,
            );
          }
          const root = new THREE.Group();
          if (pairIsStandalone) root.add(model);
          else addStraightened319Model(root, model);
          if (pairIsNewPot && overlay) {
            model.remove(overlay);
            root.add(overlay);
          }
          if (pairIsOneTwoLiter) root.rotation.y = -Math.PI * 0.5;
          allBodyMaterials.push(bodyMaterial);
          allFixtureMaterials.push(fixtureMaterial);
          allPrintMaterials.push(pairIs322 ? bodyMaterial : printMaterial);
          if (overlay) allPrintSurfaces.push(overlay);
          return root;
        };

        const smallRoot = makePairProduct(gltfs[0], pairCapacities[0]);
        if (single319Kind || setPot) {
          let displayGroup: THREE.Group;
          if (setPot) {
            const makeCup = (slot: number) => {
              const { cup, shell, material } = makeSetCup(
                capacityPalettesRef.current.cup62.bodyColor,
                newPotPrintHeightsRef.current.cup62[slot],
                capacityArtworksRef.current.cup62?.[slot]?.texture,
              );
              allBodyMaterials.push(material);
              allPrintMaterials.push(material);
              allPrintSurfaces.push(shell);
              return cup;
            };
            displayGroup = arrangeSet(smallRoot, [makeCup(0), makeCup(1)], setPot,
              setPot === "145" ? NEW_POT_OVERALL_HEIGHT_MM : maximumPrintHeightForCapacity(setPot));
            potTurntablesRef.current = attachPotTurntables(displayGroup, setTargets(setPot), potDirectionsRef.current);
          } else {
            displayGroup = new THREE.Group();
            displayGroup.name = "POT_GROUP";
            smallRoot.name = "POT_SLOT_0";
            displayGroup.add(smallRoot);
          }
          const displayBox = new THREE.Box3().setFromObject(displayGroup, !!setPot);
          const visualCenter = displayBox.getCenter(new THREE.Vector3());
          controls.target.copy(visualCenter);
          const distance = cameraDistanceToFitBox(camera, displayBox, visualCenter, POT_319_ROW_VIEW_DIRECTION, setPot ? 0.87 : 0.8);
          camera.position.copy(visualCenter).addScaledVector(POT_319_ROW_VIEW_DIRECTION, distance);
          controls.update();
          modelMaterialsRef.current = allBodyMaterials;
          fixtureMaterialsRef.current = allFixtureMaterials;
          fixturePartUniformsRef.current = allFixturePartUniforms;
          printMaterialsRef.current = allPrintMaterials;
          printSurfacesRef.current = allPrintSurfaces;
          modelRef.current = displayGroup;
          scene.add(displayGroup);
          setReady(true);
          return;
        }
        const roots = pairCapacities.map((kind, index) => index === 0 ? smallRoot : makePairProduct(gltfs[index], kind));
        if (pairMode === "319" || pairMode === "318") roots[1].scale.setScalar(pairMode === "319" ? 1.18 : 1.22);
        const bounds = roots.map(root => new THREE.Box3().setFromObject(root));
        const gap = all322 ? 0.32 : 0.22;
        const rowWidth = bounds.reduce((sum, box) => sum + box.max.x - box.min.x, gap * (roots.length - 1));
        let left = -rowWidth / 2;
        roots.forEach((root, index) => {
          const box = bounds[index];
          root.position.y += -1.16 - box.min.y;
          root.position.x = left + (box.max.x - box.min.x) / 2;
          left += box.max.x - box.min.x + gap;
        });
        const displayGroup = new THREE.Group();
        displayGroup.name = "POT_GROUP";
        displayGroup.add(...roots);
        potTurntablesRef.current = attachPotTurntables(displayGroup, pairCapacities.map(kind => ({ capacity: kind, slot: 0 })), potDirectionsRef.current);
        const displayBox = new THREE.Box3().setFromObject(displayGroup);
        const visualCenter = displayBox.getCenter(new THREE.Vector3());
        const framingCenter = visualCenter.clone();
        // Keep both complete vessels comfortably inside the on-screen canvas;
        // the slight upward optical shift balances their tall handles.
        if (pairMode === "318") framingCenter.y -= 0.28;
        controls.target.copy(framingCenter);
        const viewDirection = is319Row ? POT_319_ROW_VIEW_DIRECTION : camera.position.clone().sub(controls.target).normalize();
        const distance = cameraDistanceToFitBox(camera, displayBox, framingCenter, viewDirection, all322 ? 0.92 : pairMode === "322" || pairMode === "319" ? 0.86 : 0.6);
        camera.position.copy(framingCenter).addScaledVector(viewDirection, distance);
        controls.update();
        modelMaterialsRef.current = allBodyMaterials;
        fixtureMaterialsRef.current = allFixtureMaterials;
        fixturePartUniformsRef.current = allFixturePartUniforms;
        printMaterialsRef.current = allPrintMaterials;
        printSurfacesRef.current = allPrintSurfaces;
        modelRef.current = displayGroup;
        scene.add(displayGroup);
        setReady(true);
      } catch (error) {
        console.error("Mixed pair model load failed", error);
        setLoadError(true);
      }
    };
    const loadModel = async () => {
      const displayModel = (model: THREE.Group) => {
          if (disposed) return;
          const { bodyColor, lidColor } = capacityPalettesRef.current[capacity];
          if (capacity === "1.6" || capacity === "2.0") fill319ButtonTop(model);
          if (isTwoLiter) extendBodyToTwoLiter(model);
          if (is322) configure322ModelHeight(model, body322HeightMm);
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const scale = 2.55 / Math.max(size.x, size.y, size.z);
          model.scale.setScalar(scale);
          model.position.copy(center.multiplyScalar(-scale));
          model.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(model);
          model.position.y += -1.16 - scaledBox.min.y;
          model.updateMatrixWorld(true);
          if (isNewPot) {
            const visualCenterY = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()).y;
            const centerShift = visualCenterY - controls.target.y;
            controls.target.y = visualCenterY;
            camera.position.y += centerShift;
            controls.update();
          }

          const materials: THREE.MeshPhysicalMaterial[] = [];
          const initialSurface = isStandaloneModel ? FINISH_SURFACE.matte : FINISH_SURFACE.gloss;
          const bodyMaterial = new THREE.MeshPhysicalMaterial({
            color: bodyColor,
            roughness: initialSurface.roughness,
            metalness: 0,
            clearcoat: initialSurface.clearcoat,
            clearcoatRoughness: initialSurface.clearcoatRoughness,
            ior: 1.46,
            specularIntensity: 0.42,
            envMapIntensity: 0.55,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const slotZeroArtwork = capacityArtworksRef.current[capacity]?.[0];
          const printMaterial = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            map: slotZeroArtwork?.texture ?? null,
            // Only the outward-facing carrier is printable. Rendering its back
            // faces exposes thin open-edge triangles beyond the pot silhouette.
            side: THREE.FrontSide,
            transparent: true,
            alphaTest: 0.001,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: isOneTwoLiter ? -16 : -4,
            polygonOffsetUnits: isOneTwoLiter ? -16 : -4,
          });
          // Artwork is colour-calibrated and intentionally independent from
          // scene lighting, so every rotation keeps the same source colours.
          printMaterial.toneMapped = false;
          const initialFixtureSurface = separateFixtures ? MATTE_PLASTIC_SURFACE : initialSurface;
          const fixtureMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            // 322 has separate plastic geometry. The shared 319 shell starts
            // glossy and its fixture-region shader makes only the plastic matte.
            roughness: initialFixtureSurface.roughness,
            metalness: 0,
            clearcoat: initialFixtureSurface.clearcoat,
            clearcoatRoughness: initialFixtureSurface.clearcoatRoughness,
            ior: 1.46,
            // The shared 319 shell contains part of the vessel body. Match the
            // dedicated body mesh exactly so the shoulder and straight wall do
            // not split into visibly different finishes.
            specularIntensity: 0.42,
            envMapIntensity: 0.55,
            side: THREE.DoubleSide,
          });
          tagPaletteMaterial(bodyMaterial, capacity);
          tagPaletteMaterial(fixtureMaterial, capacity);
          if (separateFixtures) configure322FixtureColor(fixtureMaterial, lidColor);
          const trimMaterials: THREE.MeshPhysicalMaterial[] = [];
          let bodyFound = isStandaloneModel && !directPrint;
          const printSources: THREE.Mesh[] = [];
          const newPotSources: THREE.Mesh[] = [];
          model.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            child.castShadow = false;
            // The dense 1.6L production mesh produces visible self-shadow
            // banding at normal viewing distances. Keep its floor shadow, but
            // let the studio lights describe a clean, continuous enamel skin.
            child.receiveShadow = false;
            const isPrintSurface = directPrint
              ? child.name === directBodyName
              : !isStandaloneModel && child.name === "BODY_PRINT_365_99x183";
            if (isPrintSurface) {
              if (isTall) {
                // glTF UVs start at the top. The direct-print shader uses height
                // from the bottom, with flipY enabled on uploaded images.
                const uv = child.geometry.getAttribute("uv");
                for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
                uv.needsUpdate = true;
              }
              child.material = bodyMaterial;
              child.renderOrder = 1;
              bodyFound = true;
              materials.push(bodyMaterial);
              printSources.push(child);
            } else if (isTall && child.name === "BODY_EndRolls") {
              child.material = bodyMaterial;
            } else if (isTall && TALL_TRIM_MESHES[child.name]) {
              const trim = fixtureMaterial.clone();
              trim.userData.tallPart = TALL_TRIM_MESHES[child.name];
              child.material = trim;
              trimMaterials.push(trim);
            } else if (isTall && (child.name === "LINER_Vessel" || child.name === "CAP_Seal")) {
              return; // The metal liner and seal keep their original materials.
            } else if (isCup) {
              return; // Keep the unprinted metal rim and liner.
            } else if (isStandaloneModel && !separateFixtures) {
              child.material = bodyMaterial;
              child.receiveShadow = false;
              newPotSources.push(child);
            } else {
              child.material = fixtureMaterial;
            }
          });
          if (!bodyFound) {
            setLoadError(true);
            return;
          }
          if (is318Capacity(capacity) && newPotSources[0]) {
            configure318PartColors(bodyMaterial, newPotSources[0], model, capacity, lidColor);
          }
          const fixturePartUniforms = isStandaloneModel ? null : configureFixturePartMaterial(
            fixtureMaterial,
            printSources[0].geometry as THREE.BufferGeometry,
            new THREE.Color(bodyColor).getHex(),
            lidColor,
            isTwoLiter,
          );
          if (fixturePartUniforms) fixturePartUniforms.capacity = capacity;
          const seamCover = null;
          const artworkHeightRatio = isStandaloneModel
            ? 1
            : newPotPrintHeightsRef.current[capacity][0]
              / maximumPrintHeightForCapacity(capacity);
          let printSurfaces = directPrint ? printSources : printSources.map((source) => {
            const overlay = source.clone(false) as THREE.Mesh;
            overlay.name = "BODY_PRINT_TRANSPARENT_OVERLAY";
            overlay.geometry = createSeamClippedPrintGeometry(
              source.geometry as THREE.BufferGeometry,
              artworkHeightRatio,
            );
            overlay.material = printMaterial;
            overlay.castShadow = false;
            overlay.receiveShadow = false;
            overlay.renderOrder = 2;
            overlay.visible = Boolean(slotZeroArtwork);
            source.parent?.add(overlay);
            // The original UV shell is only a carrier for the artwork. Keeping
            // it visible creates a second white surface whose uneven top edge
            // can protrude above the physical lid/body seam.
            source.visible = false;
            return overlay;
          });
          if (isNewPot) {
            // The supplied GLB is a single watertight mesh. Copy its actual
            // surface within the specified body band so artwork follows the
            // bulged lower body and tapered shoulder instead of cutting through
            // them like a regular cylinder.
            // The visible lower-body carrier represents the full 171 mm body.
            // Start artwork 5 mm above the base. Its actual height is inferred
            // from the uploaded aspect ratio (or edited by the user), capped at
            // the factory's 145 mm printable maximum.
            const bodyBandBottom = -1.11;
            const bodyBandHeight = 2.55 * (NEW_POT_WRAP_HEIGHT_MM / NEW_POT_OVERALL_HEIGHT_MM);
            const printHeight = bodyBandHeight
              * (newPotPrintHeightsRef.current[capacity][0] / NEW_POT_BODY_HEIGHT_MM);
            const printBottom = bodyBandBottom + bodyBandHeight * (5 / NEW_POT_BODY_HEIGHT_MM);
            const printTop = printBottom + printHeight;
            const radialLimit = Math.min(size.x, size.z) * scale * 0.61;
            clipPrintMaterialToHeight(printMaterial, printBottom, printTop);
            const overlay = new THREE.Mesh(
              createConformingBodyPrintGeometry(
                newPotSources[0],
                model.position.x,
                model.position.z,
                printBottom,
                printTop,
                radialLimit,
              ),
              printMaterial,
            );
            overlay.name = "BODY_PRINT_454x145_OVERLAY";
            overlay.castShadow = false;
            overlay.receiveShadow = false;
            overlay.renderOrder = 2;
            overlay.visible = Boolean(slotZeroArtwork);
            printSurfaces = [overlay];
            materials.push(bodyMaterial);
          } else if (isOneTwoLiter) {
            clipPrintMaterialToHeight(
              printMaterial,
              POT_12_PRINT_BOTTOM,
              POT_12_PRINT_TOP,
            );
            const overlay = new THREE.Mesh(createPot12PrintGeometry(), printMaterial);
            overlay.name = "BODY_PRINT_454_27x91_OVERLAY";
            overlay.castShadow = false;
            overlay.receiveShadow = false;
            overlay.renderOrder = 2;
            overlay.visible = Boolean(slotZeroArtwork);
            model.add(overlay);
            printSurfaces = [overlay];
            materials.push(bodyMaterial);
          }
          if (printSurfaces[0] && !isOneTwoLiter && !directPrint) {
            softenPrintAtUpperSilhouette(
              printMaterial,
              printSurfaces[0].geometry as THREE.BufferGeometry,
            );
          }
          const productRoot = new THREE.Group();
          productRoot.name = "PRODUCT_ROOT";
          if (isStandaloneModel) productRoot.add(model);
          else addStraightened319Model(productRoot, model);
          if (isNewPot && printSurfaces[0]) productRoot.add(printSurfaces[0]);
          // This GLB's authored front points away from the handle/spout sales
          // angle. Rotate each product itself so group members remain in one
          // flat row at equal apparent size instead of receding in perspective.
          if (isOneTwoLiter) productRoot.rotation.y = -Math.PI * 0.5;

          const displayGroup = new THREE.Group();
          displayGroup.name = "POT_GROUP";
          const groupedPrintMaterials: Array<THREE.MeshBasicMaterial | THREE.MeshPhysicalMaterial> = [];
          const groupedPrintSurfaces: THREE.Mesh[] = [];
          const productSize = new THREE.Box3().setFromObject(productRoot).getSize(new THREE.Vector3());
          const groupScale = groupCount === 1 ? 1 : groupCount === 2 ? 0.62 : groupCount === 3 ? 0.45 : 0.34;
          // The 318 1.2L GLB carries a much wider authored bounding box than its
          // visible front silhouette. Use its visible-height proportion for the
          // compact, evenly spaced sales-row composition shown in the reference.
          const spacing = isOneTwoLiter
            ? productSize.y * groupScale * 1.16
            // Two tall-pot handles can face one another in a row.
            : productSize.x * groupScale * (isTall ? 1.22 : 1.06);

          for (let slot = 0; slot < groupCount; slot += 1) {
            const root = slot === 0 ? productRoot : productRoot.clone(true);
            root.name = `POT_SLOT_${slot}`;
            const artwork = capacityArtworksRef.current[capacity]?.[slot];
            let slotSurface: THREE.Mesh | null = null;
            root.traverse((child) => {
              if (child instanceof THREE.Mesh && (directPrint
                ? child.name === directBodyName
                : child.name.includes("_OVERLAY"))) slotSurface = child;
            });
            if (slotSurface) {
              if (!isStandaloneModel && slot > 0 && printSources[0]) {
                slotSurface.geometry = createSeamClippedPrintGeometry(
                  printSources[0].geometry as THREE.BufferGeometry,
                  newPotPrintHeightsRef.current[capacity][slot]
                    / maximumPrintHeightForCapacity(capacity),
                );
              }
              if (isNewPot && slot > 0) {
                const bodyBandBottom = -1.11;
                const bodyBandHeight = 2.55 * (NEW_POT_WRAP_HEIGHT_MM / NEW_POT_OVERALL_HEIGHT_MM);
                const slotHeightMm = newPotPrintHeightsRef.current[capacity][slot];
                const printBottom = bodyBandBottom + bodyBandHeight * (5 / NEW_POT_BODY_HEIGHT_MM);
                const printTop = printBottom + bodyBandHeight * (slotHeightMm / NEW_POT_BODY_HEIGHT_MM);
                const radialLimit = Math.min(size.x, size.z) * scale * 0.61;
                slotSurface.geometry = createConformingBodyPrintGeometry(
                  newPotSources[0], model.position.x, model.position.z, printBottom, printTop, radialLimit,
                );
              }
              const slotMaterial = directPrint ? bodyMaterial.clone() : printMaterial.clone();
              slotMaterial.map = artwork?.texture ?? null;
              if (directPrint && slotMaterial instanceof THREE.MeshPhysicalMaterial) {
                // The only visible vessel skin is the supplied model itself.
                slotMaterial.polygonOffset = false;
                configure322BodyPrint(slotMaterial, newPotPrintHeightsRef.current[capacity][slot], maximumPrintHeightForCapacity(capacity), isTall);
                materials.push(slotMaterial);
              }
              if (isNewPot) {
                const bodyBandBottom = -1.11;
                const bodyBandHeight = 2.55 * (NEW_POT_WRAP_HEIGHT_MM / NEW_POT_OVERALL_HEIGHT_MM);
                const printBottom = bodyBandBottom + bodyBandHeight * (5 / NEW_POT_BODY_HEIGHT_MM);
                const printTop = printBottom + bodyBandHeight
                  * (newPotPrintHeightsRef.current[capacity][slot] / NEW_POT_BODY_HEIGHT_MM);
                clipPrintMaterialToHeight(slotMaterial, printBottom, printTop);
              }
              slotMaterial.needsUpdate = true;
              slotSurface.material = slotMaterial;
              slotSurface.visible = directPrint || Boolean(artwork);
              groupedPrintMaterials.push(slotMaterial);
              groupedPrintSurfaces.push(slotSurface);
            }
            root.scale.setScalar(groupScale);
            root.position.x = (slot - (groupCount - 1) / 2) * spacing;
            displayGroup.add(root);
          }

          if (groupCount > 1) {
            potTurntablesRef.current = attachPotTurntables(displayGroup, Array.from({ length: groupCount }, (_, slot) => ({ capacity, slot })), potDirectionsRef.current);
          }
          if (groupCount > 1 || directPrint) {
            const displayBox = new THREE.Box3().setFromObject(displayGroup);
            const visualCenter = displayBox.getCenter(new THREE.Vector3());
            const centerShift = visualCenter.y - controls.target.y;
            controls.target.set(visualCenter.x, visualCenter.y, visualCenter.z);
            camera.position.y += centerShift;
            const viewDirection = is319Row ? POT_319_ROW_VIEW_DIRECTION : camera.position.clone().sub(controls.target).normalize();
            const fittedDistance = cameraDistanceToFitBox(camera, displayBox, visualCenter, viewDirection, 0.88);
            camera.position.copy(visualCenter).addScaledVector(viewDirection, fittedDistance);
            controls.update();
          }

          modelMaterialsRef.current = materials;
          printMaterialsRef.current = groupedPrintMaterials;
          printSurfacesRef.current = groupedPrintSurfaces;
          fixtureMaterialsRef.current = isStandaloneModel && !separateFixtures
            ? []
            : [fixtureMaterial, ...trimMaterials, ...(seamCover ? [seamCover.material] : [])];
          fixturePartUniformsRef.current = fixturePartUniforms ? [fixturePartUniforms] : [];
          modelRef.current = displayGroup;
          scene.add(displayGroup);
          setReady(true);
      };
      if (isCup) {
        queueMicrotask(() => { if (!disposed) displayModel(createCup62()); });
        return;
      }
      const loader = new GLTFLoader();
      // The procedural GLB is uncompressed, including in the offline viewer.
      if (!isTall) {
        const { DRACOLoader } = await import("three/examples/jsm/loaders/DRACOLoader.js");
        if (disposed) return;
        const decoder = new DRACOLoader();
        decoder.setDecoderPath("/");
        loader.setDRACOLoader(decoder);
        dracoLoader = decoder;
      }
      loader.load(
        isTall ? TALL.path : is322 ? "/pot-322.glb" : isOneTwoLiter ? "/pot-318-small.glb" : isNewPot ? "/pot-145.glb" : "/pot.glb",
        (gltf) => displayModel(gltf.scene),
        (event) => {
          if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
        },
        (error) => {
          console.error("Pot model load failed", error);
          setLoadError(true);
        }
      );
    };
    const loadSceneWithDraft = async () => {
      const targets = setPot ? setTargets(setPot) : pairMode !== "none"
        ? getPairCapacities(pairMode, capacity).map(kind => ({ capacity: kind, slot: 0 }))
        : Array.from({ length: groupCount }, (_, slot) => ({ capacity, slot }));
      await Promise.all(targets.map(target => restoreStoredArtwork(target.capacity, target.slot)));
      if (disposed) return;
      if (setPot) void loadMixedPair();
      else if (pairMode === "none" && groupCount === 1 && (capacity === "1.6" || capacity === "2.0")) void loadMixedPair(capacity);
      else if (pairMode === "none") void loadModel();
      else void loadMixedPair();
    };
    void loadSceneWithDraft();

    const resize = () => {
      if (videoJobRef.current) return;
      const { clientWidth, clientHeight } = viewport;
      camera.aspect = Math.max(clientWidth, 1) / Math.max(clientHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight, false);
      needsFrame.current = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();

    // Preserve damping, zoom and independent turntables while avoiding an
    // idle WebGL redraw of the whole product and its large print texture.
    const invalidate = () => { needsFrame.current = true; recordView(); };
    controls.addEventListener("change", invalidate);
    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      if (videoJobRef.current) return;
      controls.update();
      if (isTall && !needsFrame.current) return;
      needsFrame.current = false;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      videoJobRef.current?.abort();
      disposed = true;
      modelRef.current = null;
      modelMaterialsRef.current = [];
      printMaterialsRef.current = [];
      printSurfacesRef.current = [];
      fixtureMaterialsRef.current = [];
      fixturePartUniformsRef.current = [];
      potTurntablesRef.current = [];
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", startPotTurn);
      canvas.removeEventListener("pointermove", movePotTurn);
      canvas.removeEventListener("pointerup", endPotTurn);
      canvas.removeEventListener("pointercancel", endPotTurn);
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      dracoLoader?.dispose();
      studioEnvironment?.texture.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
    };
    // Changing the editing target within a set must not reload the pot GLB.
  }, [sceneCapacity, sceneHeight, artworkGeometryRevision, groupCount, pairMode, setPot]);

  useEffect(() => {
    const texture = uploadedTextureRef.current;
    if (!texture) return;
    applyArtworkTextureTransform(texture, settings, capacity);
  }, [settings, capacity]);

  useEffect(() => {
    // The visible 319 body shares its material with the handle, while the
    // 318 and 322 body materials are tracked in the other collection.
    for (const material of [...modelMaterialsRef.current, ...fixtureMaterialsRef.current]) {
      const owner = material.userData.paletteCapacity as Capacity | undefined;
      if (owner && owner !== "cup62") setBrushedSteel(material, Boolean(steelBodies[owner]));
    }
  }, [ready, steelBodies, sceneCapacity]);

  useEffect(() => {
    // 319 vessels use the same soft-gloss enamel in every presentation. This
    // is intentionally independent from the UI's historical finish state so a
    // previously selected "matte" option cannot flatten a single-pot preview.
    modelMaterialsRef.current.forEach((material) => {
      const owner = material.userData.paletteCapacity ?? capacity;
      const surface = (owner === "1.6" || owner === "2.0")
        ? FINISH_SURFACE.gloss : FINISH_SURFACE[finish];
      material.color.set(getMaterialPalette(material, capacityPalettesRef.current, capacity).bodyColor);
      material.roughness = surface.roughness;
      material.clearcoat = surface.clearcoat;
      material.clearcoatRoughness = surface.clearcoatRoughness;
      material.needsUpdate = true;
    });
  }, [finish, bodyColor, capacity, ready]);

  useEffect(() => {
    fixturePartUniformsRef.current.forEach((uniforms) => {
      const palette = capacityPalettesRef.current[uniforms.capacity ?? capacity];
      updateFixturePartUniforms([uniforms], new THREE.Color(palette.bodyColor).getHex(), palette.lidColor);
    });
    modelMaterialsRef.current.forEach((material) => {
      const palette = getMaterialPalette(material, capacityPalettesRef.current, capacity);
      update318FixtureColor(material, palette.lidColor);
    });
    const fixtureSurface = fixturePartUniformsRef.current.length
      ? FINISH_SURFACE.gloss
      : (capacity === "1.6" || capacity === "2.0" || is322 || isTall)
        ? MATTE_PLASTIC_SURFACE
        : FINISH_SURFACE[finish];
    fixtureMaterialsRef.current.forEach((material) => {
      const palette = getMaterialPalette(material, capacityPalettesRef.current, capacity);
      const part = material.userData.tallPart as keyof TallTrim | undefined;
      if (part && tallTrim) material.color.set(tallTrim[part]);
      else material.color.set(material.userData.directFixtureColor ? palette.lidColor : 0xffffff);
      if (material instanceof THREE.MeshPhysicalMaterial) {
        material.roughness = fixtureSurface.roughness;
        material.clearcoat = fixtureSurface.clearcoat;
        material.clearcoatRoughness = fixtureSurface.clearcoatRoughness;
      }
      material.needsUpdate = true;
    });
  }, [bodyColor, lidColor, finish, capacity, ready, tallTrim]);

  const changeCapacity = (nextCapacity: Capacity, force = false, nextSlot = 0, nextSet: SetPot | null = null) => {
    const withinSet = !!nextSet && nextSet === setPot;
    if (nextSet || setPot) {
      setKitPot(nextSet);
      setGroupCount(1);
      setPairMode("none");
      force = true;
    }
    if ((nextCapacity === "cup62" || nextCapacity === "tall") && pairMode !== "none") {
      setPairMode("none");
      setGroupCount(1);
      force = true;
    }
    if (!force && ((is322Capacity(nextCapacity) && pairMode !== "none" && pairMode !== "322" && !all322)
      || (all322 && !is322Capacity(nextCapacity)))) {
      setPairMode("none");
      setGroupCount(1);
    }
    if (!force && !is322Capacity(nextCapacity) && pairMode === "319" && nextCapacity !== "1.6" && nextCapacity !== "2.0") return;
    if (!force && !is322Capacity(nextCapacity) && pairMode === "318" && nextCapacity !== "1.2" && nextCapacity !== "145") return;
    if (!force && pairMode === "322" && !is322Capacity(nextCapacity)) return;
    setRotationTargetIndex(nextSet ? setIndex(nextCapacity, nextSlot) : pairMode === "none" ? 0 : Math.max(0, getPairCapacities(pairMode, nextCapacity).indexOf(nextCapacity)));
    if (nextCapacity === capacity && nextSlot === activePotIndex && nextSet === setPot && !force) return;
    settingsByCapacityRef.current[capacity][activePotIndex] = settings;
    const nextArtwork = capacityArtworksRef.current[nextCapacity]?.[nextSlot];
    uploadedTextureRef.current = nextArtwork?.texture ?? null;
    uploadedAspectRatioRef.current = nextArtwork?.aspectRatio ?? null;
    if (nextArtwork) {
      nextArtwork.texture.flipY = nextCapacity === "tall" || nextCapacity === "cup62" || nextCapacity === "145" || nextCapacity === "1.2" || is322Capacity(nextCapacity);
      nextArtwork.texture.needsUpdate = true;
    }
    setTextureName(nextArtwork?.name ?? "");
    setTexturePreview(nextArtwork?.preview ?? "");
    setActivePotIndex(nextSlot);
    setTextureError("");
    setSettings({ ...settingsByCapacityRef.current[nextCapacity][nextSlot] });
    setNewPotPrintHeightMm(newPotPrintHeightsRef.current[nextCapacity][nextSlot]);
    const url = new URL(window.location.href);
    if (nextSet) {
      url.searchParams.set("set", setFamily(nextSet));
      url.searchParams.set("capacity", nextSet);
    } else url.searchParams.delete("set");
    if (!nextSet && nextCapacity !== "1.6") url.searchParams.set("capacity", nextCapacity);
    else if (!nextSet) url.searchParams.delete("capacity");
    window.history.replaceState({}, "", url);
    if (!withinSet && (nextCapacity !== capacity || nextSet !== setPot)) {
      setProgress(0);
      setLoadError(false);
      setReady(false);
    }
    // Preserve the 322 finish, but restore the selected product's own colours.
    if (!withinSet && !(is322Capacity(capacity) && is322Capacity(nextCapacity))) {
      setFinish(!nextSet && (nextCapacity === "1.6" || nextCapacity === "2.0") ? "gloss" : "matte");
    }
    const nextPalette = capacityPalettesRef.current[nextCapacity];
    setBodyColorState(nextPalette.bodyColor);
    setLidColorState(nextPalette.lidColor);
    setCapacity(nextCapacity);
  };

  const enterSet = (nextFamily: SetFamily) => {
    const pot = resolveSetPot(nextFamily, setPot ?? capacity)!;
    changeCapacity(pot, true, 0, pot);
  };

  const chooseModel = (kind: Capacity) => {
    const keepSet = family && SET_POTS[family].some(value => value === kind);
    changeCapacity(kind, false, 0, keepSet ? resolveSetPot(family, kind) : null);
  };

  const changePairMode = (nextMode: PairMode) => {
    if (setPot) {
      const next = nextMode === "none" ? setPot : getPairCapacities(nextMode)[0];
      changeCapacity(next, true);
      setPairMode(nextMode);
      setGroupCount(nextMode === "none" ? 1 : getPairCapacities(nextMode).length);
      setRotationTargetIndex(0);
      return;
    }
    setPairMode(nextMode);
    setActivePotIndex(0);
    setGroupCount(nextMode === "none" ? 1 : getPairCapacities(nextMode).length);
    if (nextMode === "322-all") changeCapacity(ALL_322_SIZES[0], true);
    if (nextMode === "319") changeCapacity("1.6", true);
    if (nextMode === "318") changeCapacity("1.2", true);
    if (nextMode === "322") changeCapacity(getPairCapacities(nextMode, capacity)[0], true);
    setRotationTargetIndex(0);
  };

  const selectPotSlot = (nextIndex: number) => {
    if (nextIndex >= 0 && nextIndex < groupCount) setRotationTargetIndex(nextIndex);
    if (nextIndex === activePotIndex || nextIndex < 0 || nextIndex >= groupCount) return;
    settingsByCapacityRef.current[capacity][activePotIndex] = settings;
    const nextArtwork = capacityArtworksRef.current[capacity]?.[nextIndex];
    uploadedTextureRef.current = nextArtwork?.texture ?? null;
    uploadedAspectRatioRef.current = nextArtwork?.aspectRatio ?? null;
    setTextureName(nextArtwork?.name ?? "");
    setTexturePreview(nextArtwork?.preview ?? "");
    setTextureError("");
    setSettings({ ...settingsByCapacityRef.current[capacity][nextIndex] });
    setNewPotPrintHeightMm(newPotPrintHeightsRef.current[capacity][nextIndex]);
    setActivePotIndex(nextIndex);
  };

  const changeGroupCount = (nextCount: number) => {
    if (nextCount === groupCount) return;
    if (rotationTargetIndex >= nextCount) setRotationTargetIndex(0);
    if (activePotIndex >= nextCount) {
      settingsByCapacityRef.current[capacity][activePotIndex] = settings;
      const firstArtwork = capacityArtworksRef.current[capacity]?.[0];
      uploadedTextureRef.current = firstArtwork?.texture ?? null;
      uploadedAspectRatioRef.current = firstArtwork?.aspectRatio ?? null;
      setTextureName(firstArtwork?.name ?? "");
      setTexturePreview(firstArtwork?.preview ?? "");
      setSettings({ ...settingsByCapacityRef.current[capacity][0] });
      setNewPotPrintHeightMm(newPotPrintHeightsRef.current[capacity][0]);
      setActivePotIndex(0);
    }
    setGroupCount(nextCount);
  };

  const changeNewPotPrintHeight = (value: number) => {
    const nextHeight = THREE.MathUtils.clamp(value || 1, 1, maximumPrintHeightForCapacity(capacity));
    newPotPrintHeightsRef.current[capacity][activePotIndex] = nextHeight;
    setNewPotPrintHeightMm(nextHeight);
    if (isTall || (setPot && isCup)) {
      const material = printMaterialsRef.current[isTall ? activePotIndex : setPart];
      if (material instanceof THREE.MeshPhysicalMaterial) configure322BodyPrint(material, nextHeight, maximumPrintHeightForCapacity(capacity), isTall);
    }
  };

  const applyFile = useCallback(async (
    file?: File,
    requestedPotIndex = activePotIndex,
    requestedCapacity: Capacity = capacity,
  ) => {
    if (!file) return;
    setTextureError("");
    const isPdfLike = file.type === "application/pdf" || /\.(ai|pdf)$/i.test(file.name);
    let artworkFile = file;
    if (isPdfLike) {
      setTextureError("正在将 AI/PDF 转为预览图…");
      try {
        artworkFile = await renderPdfArtwork(file);
        setTextureError("");
      } catch {
        setTextureError("无法读取此 AI 文件。请在 Illustrator 保存时勾选“创建 PDF 兼容文件”，或导出 PNG / SVG 后上传。");
        return;
      }
    }
    if (!artworkFile.type.startsWith("image/")) {
      setTextureError("文件格式不支持，请上传 AI（PDF 兼容）、PDF、JPG、PNG、WEBP 或 SVG 图案。");
      return;
    }
    const targetCapacity = requestedCapacity;
    const targetPotIndex = requestedPotIndex;
    const targetDirectPrint = targetCapacity === "tall" || targetCapacity === "cup62" || is322Capacity(targetCapacity);
    const targetIsStandalone = targetCapacity === "145" || targetCapacity === "1.2" || targetDirectPrint;
    const targetDisplayIndex = setPot ? setIndex(targetCapacity, targetPotIndex)
      : pairMode !== "none" ? selectedPair.indexOf(targetCapacity) : targetPotIndex;
    const targetSettings = targetCapacity === capacity && targetPotIndex === activePotIndex
      ? settings
      : settingsByCapacityRef.current[targetCapacity][targetPotIndex];
    const targetUrls = objectUrlsRef.current[targetCapacity] ?? [];
    objectUrlsRef.current[targetCapacity] = targetUrls;
    const previousUrl = targetUrls[targetPotIndex];
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    const url = URL.createObjectURL(artworkFile);
    targetUrls[targetPotIndex] = url;
    const loader = new THREE.TextureLoader();
    loader.load(url, (texture) => {
      if (targetUrls[targetPotIndex] !== url) { texture.dispose(); return; }
      const targetArtworks = capacityArtworksRef.current[targetCapacity] ?? [];
      capacityArtworksRef.current[targetCapacity] = targetArtworks;
      targetArtworks[targetPotIndex]?.texture.dispose();
      texture.colorSpace = THREE.SRGBColorSpace;
      // Existing Blender-authored UVs use glTF orientation; the new pot uses
      // runtime cylindrical UVs and therefore needs the normal image flip.
      texture.flipY = targetIsStandalone;
      const maxAnisotropy = rendererRef.current?.capabilities.getMaxAnisotropy() ?? 1;
      texture.anisotropy = targetCapacity === "tall" ? Math.min(maxAnisotropy, 4) : maxAnisotropy;
      applyArtworkTextureTransform(texture, targetSettings, targetCapacity);
      const image = texture.image as { width?: number; height?: number };
      const aspectRatio = image.width && image.height ? image.width / image.height : null;
      const plaid = artworkFile.type === "image/png" ? findPlaid(texture) : undefined;
      targetArtworks[targetPotIndex] = { texture, plaid, preview: url, name: file.name, aspectRatio };
      const record: StudioDraftArtwork = { key: draftArtworkKey(targetCapacity, targetPotIndex), capacity: targetCapacity, slot: targetPotIndex, blob: artworkFile, name: file.name, plaidLook: plaid?.look };
      artworkFilesRef.current.set(record.key, record);
      if (!draftReadError) trackDraftWrite(saveStudioArtwork(record));
      if (targetCapacity !== "1.2" && image.width && image.height) {
        const inferredHeight = inferArtworkPrintHeight(
          targetCapacity,
          image.width,
          image.height,
        );
        newPotPrintHeightsRef.current[targetCapacity][targetPotIndex] = inferredHeight;
        if (activeCapacityRef.current === targetCapacity && activePotIndexRef.current === targetPotIndex) {
          setNewPotPrintHeightMm(inferredHeight);
        } else if (targetCapacity === "tall") {
          setDirectionRevision(revision => revision + 1);
        } else if (!setPot || targetCapacity !== "cup62") {
          setArtworkGeometryRevision((revision) => revision + 1);
        }
      }
      if (setPot) setDirectionRevision(revision => revision + 1);
      const activeMaterial = setPot === currentSetRef.current && (setPot || activeCapacityRef.current === targetCapacity || pairMode !== "none")
        ? printMaterialsRef.current[targetDisplayIndex]
        : undefined;
      if (activeMaterial) {
        activeMaterial.map = texture;
        if (!targetDirectPrint) activeMaterial.color.set(0xffffff);
        if (targetDirectPrint && activeMaterial instanceof THREE.MeshPhysicalMaterial) {
          configure322BodyPrint(activeMaterial, newPotPrintHeightsRef.current[targetCapacity][targetPotIndex], maximumPrintHeightForCapacity(targetCapacity), targetCapacity === "tall");
        }
        activeMaterial.needsUpdate = true;
        needsFrame.current = true;
      }
      const activeSurface = activeMaterial ? printSurfacesRef.current[targetDisplayIndex] : undefined;
      if (activeSurface) activeSurface.visible = true;
      if (activeCapacityRef.current !== targetCapacity || activePotIndexRef.current !== targetPotIndex) return;
      uploadedTextureRef.current = texture;
      uploadedAspectRatioRef.current = aspectRatio;
      setTextureName(file.name);
      setTexturePreview(url);
    }, undefined, () => setTextureError("图案读取失败，请重新导出图片后再试。"));
  }, [settings, capacity, activePotIndex, pairMode, setPot]);

  useEffect(() => {
    const texture = uploadedTextureRef.current;
    if (!texture) return;
    texture.flipY = isStandaloneModel;
    texture.needsUpdate = true;
  }, [isStandaloneModel, isNewPot]);

  const applyFiles = (files?: FileList | File[]) => {
    const selectedFiles = Array.from(files ?? []);
    if (!selectedFiles.length) return;
    if (selectedFiles.length === 1) {
      void applyFile(selectedFiles[0]);
      return;
    }
    if (setPot) {
      void applyFile(selectedFiles[0], 0, setPot);
      void applyFile(selectedFiles[1], 0, "cup62");
      void applyFile(selectedFiles[2] ?? selectedFiles[1], 1, "cup62");
      return;
    }
    if (pairMode !== "none") {
      selectedPair.forEach((kind, index) => void applyFile(selectedFiles[index], 0, kind));
      return;
    }
    const nextCount = Math.min(4, Math.max(groupCount, selectedFiles.length));
    selectedFiles.slice(0, nextCount).forEach((file, index) => void applyFile(file, index));
    if (nextCount !== groupCount) setGroupCount(nextCount);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    applyFiles(event.target.files ?? undefined);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    applyFiles(event.dataTransfer.files);
  };

  useEffect(() => {
    const pasteImage = (event: ClipboardEvent) => {
      if (videoJobRef.current) return;
      const item = Array.from(event.clipboardData?.items ?? []).find((entry) => entry.kind === "file" && entry.type.startsWith("image/"));
      const pastedFile = item?.getAsFile();
      if (!pastedFile) return;
      event.preventDefault();
      const extension = pastedFile.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
      const namedFile = new File([pastedFile], `粘贴图案-${Date.now()}.${extension}`, { type: pastedFile.type });
      applyFile(namedFile);
    };
    window.addEventListener("paste", pasteImage);
    return () => window.removeEventListener("paste", pasteImage);
  }, [applyFile]);

  const restoreOriginal = () => {
    artworkFilesRef.current.delete(draftArtworkKey(capacity, activePotIndex));
    if (!draftReadError) trackDraftWrite(removeStudioArtwork(capacity, activePotIndex));
    capacityArtworksRef.current[capacity]?.[activePotIndex]?.texture.dispose();
    if (capacityArtworksRef.current[capacity]) capacityArtworksRef.current[capacity]![activePotIndex] = undefined;
    const currentUrl = objectUrlsRef.current[capacity]?.[activePotIndex];
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    if (objectUrlsRef.current[capacity]) objectUrlsRef.current[capacity]![activePotIndex] = undefined;
    uploadedTextureRef.current = null;
    uploadedAspectRatioRef.current = null;
    const activePrintIndex = pairMode !== "none" ? selectedPair.indexOf(capacity) : setPot ? setPart : activePotIndex;
    const activeMaterial = printMaterialsRef.current[activePrintIndex];
    if (activeMaterial) {
      activeMaterial.map = null;
      activeMaterial.needsUpdate = true;
    }
    const activeSurface = printSurfacesRef.current[activePrintIndex];
    if (activeSurface) activeSurface.visible = directPrint;
    modelMaterialsRef.current.forEach((material) => {
      material.color.set(getMaterialPalette(material, capacityPalettesRef.current, capacity).bodyColor);
      material.needsUpdate = true;
    });
    setTextureName("");
    setTexturePreview("");
    setTextureError("");
    const resetPrintHeight = maximumPrintHeightForCapacity(capacity);
    newPotPrintHeightsRef.current[capacity][activePotIndex] = resetPrintHeight;
    setNewPotPrintHeightMm(resetPrintHeight);
    settingsByCapacityRef.current[capacity][activePotIndex] = { ...INITIAL_SETTINGS };
    setSettings(INITIAL_SETTINGS);
  };

  const exportImage = async (singlePot = false) => {
    if (videoJobRef.current || imageExportQueuedRef.current) return;
    recordView();
    imageExportQueuedRef.current = true;
    await flushDraft();
    imageExportQueuedRef.current = false;
    if (videoJobRef.current) return;
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const model = modelRef.current;
    if (!renderer || !camera || !controls || !model) return;

    let sceneRoot: THREE.Object3D = model;
    while (sceneRoot.parent) sceneRoot = sceneRoot.parent;
    if (!(sceneRoot instanceof THREE.Scene)) return;

    const outputCanvas = document.createElement("canvas");
    const exportSize = 3200;
    outputCanvas.width = exportSize;
    outputCanvas.height = exportSize;
    const context = outputCanvas.getContext("2d");
    if (!context) return;

    const downloadOutput = () => {
      needsFrame.current = true;
      outputCanvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${setPot ? "套装" : isCup ? "杯身" : "壶身"}图案预览-${displayLabel}${singlePot ? `-第${activePotIndex + 1}只-高清` : pairMode !== "none" ? "" : groupCount > 1 ? `-组合${groupCount}只` : ""}-${Date.now()}.png`;
        link.click();
        URL.revokeObjectURL(url);
      }, "image/png");
    };

    if (!singlePot) {
      // Render the exact same square camera view at print-ready resolution.
      // Camera position/target/zoom stay untouched, so composition is identical
      // to the visible canvas without merely enlarging its screen pixels.
      const currentSize = renderer.getSize(new THREE.Vector2());
      const currentPixelRatio = renderer.getPixelRatio();
      const currentAspect = camera.aspect;
      renderer.setPixelRatio(1);
      renderer.setSize(exportSize, exportSize, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      renderer.render(sceneRoot, camera);
      const sourceCanvas = renderer.domElement;
      context.drawImage(sourceCanvas, 0, 0, exportSize, exportSize);
      camera.aspect = currentAspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(currentPixelRatio);
      renderer.setSize(currentSize.x, currentSize.y, false);
      controls.update();
      downloadOutput();
      return;
    }

    const previousSize = renderer.getSize(new THREE.Vector2());
    const previousPixelRatio = renderer.getPixelRatio();
    const previousAspect = camera.aspect;
    const previousPosition = camera.position.clone();
    const previousTarget = controls.target.clone();
    const previousBackground = sceneRoot.background;
    const studioFloor = sceneRoot.getObjectByName("studio-floor");
    const previousFloorVisibility = studioFloor?.visible;
    const viewDirection = camera.position.clone().sub(controls.target).normalize();

    renderer.setPixelRatio(1);
    sceneRoot.background = new THREE.Color(0xf8f8f6);
    if (studioFloor) studioFloor.visible = false;
    if (!singlePot) {
      // Preserve the current on-screen camera exactly. Render at the viewport's
      // aspect ratio, then center that unchanged view on the square canvas.
      const viewportAspect = Math.max(previousSize.x, 1) / Math.max(previousSize.y, 1);
      const renderWidth = viewportAspect >= 1 ? exportSize : Math.round(exportSize * viewportAspect);
      const renderHeight = viewportAspect >= 1 ? Math.round(exportSize / viewportAspect) : exportSize;
      renderer.setSize(renderWidth, renderHeight, false);
      camera.aspect = previousAspect;
      camera.updateProjectionMatrix();
      renderer.render(sceneRoot, camera);
      context.drawImage(
        renderer.domElement,
        Math.round((exportSize - renderWidth) / 2),
        Math.round((exportSize - renderHeight) / 2),
        renderWidth,
        renderHeight,
      );
    } else {
      // The dedicated single-pot HD action still fits the selected item.
      renderer.setSize(exportSize, exportSize, false);
      camera.aspect = 1;
      const selectedPot = pairMode === "none" && groupCount > 1
        ? model.getObjectByName(`POT_SLOT_${activePotIndex}`)
        : null;
      const exportObject = selectedPot ?? model;
      const exportTarget = new THREE.Box3().setFromObject(exportObject).getCenter(new THREE.Vector3());
      const exportDistance = cameraDistanceToFitObject(camera, exportObject, exportTarget, viewDirection, 0.72);
      camera.position.copy(exportTarget).addScaledVector(viewDirection, exportDistance);
      camera.lookAt(exportTarget);
      camera.updateProjectionMatrix();
      renderer.render(sceneRoot, camera);
      context.drawImage(renderer.domElement, 0, 0, exportSize, exportSize);
    }

    sceneRoot.background = previousBackground;
    if (studioFloor && previousFloorVisibility !== undefined) {
      studioFloor.visible = previousFloorVisibility;
    }
    camera.position.copy(previousPosition);
    controls.target.copy(previousTarget);
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(previousPixelRatio);
    renderer.setSize(previousSize.x, previousSize.y, false);
    controls.update();

    downloadOutput();
  };

  const exportVideo = async () => {
    if (videoJobRef.current || imageExportQueuedRef.current || !ready) return;
    recordView();
    imageExportQueuedRef.current = true;
    await flushDraft();
    imageExportQueuedRef.current = false;
    if (videoJobRef.current) return;
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const model = modelRef.current;
    if (!renderer || !camera || !controls || !model) return;
    let root: THREE.Object3D = model;
    while (root.parent) root = root.parent;
    if (!(root instanceof THREE.Scene)) return;

    const job = new AbortController();
    videoJobRef.current = job;
    setVideoProgress(0);
    setVideoMessage("");
    if (videoDownloadRef.current) URL.revokeObjectURL(videoDownloadRef.current);
    videoDownloadRef.current = null;
    setVideoDownload(null);
    const beforeSize = renderer.getSize(new THREE.Vector2());
    const beforeRatio = renderer.getPixelRatio();
    const beforeControls = controls.enabled;
    const target = controls.target.clone();
    const direction = camera.position.clone().sub(target).normalize();
    const videoCamera = camera.clone();
    videoCamera.aspect = 1;
    const filename = `${displayLabel}-360度旋转-${Date.now()}`;
    let motion: ReturnType<typeof createTurntableMotion> | undefined;
    try {
      controls.enabled = false;
      motion = createTurntableMotion(model, potTurntablesRef.current.map(item => item.pivot), printSurfacesRef.current[0]);
      // Fit the complete 360° swept silhouette so the spout and handle
      // remain visible, without changing the actual editor camera/zoom.
      const sweptBounds = new THREE.Box3();
      const box = new THREE.Box3();
      for (let i = 0; i < 16; i++) {
        motion.setFraction(i / 16);
        sweptBounds.union(box.setFromObject(model));
      }
      motion.restore();
      const fit = cameraDistanceToFitBox(videoCamera, sweptBounds, target, direction, 0.91);
      videoCamera.position.copy(target).addScaledVector(direction, Math.max(camera.position.distanceTo(target), fit));
      videoCamera.lookAt(target);
      videoCamera.updateProjectionMatrix();
      renderer.setPixelRatio(1);
      renderer.setSize(TURNTABLE_VIDEO_SIZE, TURNTABLE_VIDEO_SIZE, false);
      const video = await recordTurntableCanvas(renderer.domElement, fraction => {
        if (job.signal.aborted || modelRef.current !== model || rendererRef.current !== renderer) {
          throw new DOMException("已取消", "AbortError");
        }
        motion!.setFraction(fraction);
        renderer.render(root, videoCamera);
      }, job.signal, setVideoProgress);
      if (job.signal.aborted) return;
      const name = `${filename}.${videoFileExtension(video.type)}`;
      const url = URL.createObjectURL(video);
      videoDownloadRef.current = url;
      setVideoDownload({ url, name });
      setVideoMessage("视频已生成 · 1080 × 1080");
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      setVideoMessage(error instanceof DOMException && error.name === "AbortError"
        ? "已取消视频导出"
        : error instanceof Error ? error.message : "视频导出失败，请重试。");
    } finally {
      if (videoJobRef.current === job) videoJobRef.current = null;
      if (modelRef.current === model && rendererRef.current === renderer) {
        motion?.restore();
        controls.enabled = beforeControls;
        const viewport = viewportRef.current;
        const width = viewport?.clientWidth || beforeSize.x;
        const height = viewport?.clientHeight || beforeSize.y;
        renderer.setPixelRatio(beforeRatio);
        renderer.setSize(width, height, false);
        camera.aspect = Math.max(width, 1) / Math.max(height, 1);
        camera.updateProjectionMatrix();
        needsFrame.current = true;
      }
      setVideoProgress(null);
    }
  };

  const downloadTemplate = () => {
    if (isTall) {
      const link = document.createElement("a");
      link.href = "/pot-tall-template.svg";
      link.download = "直身高壶-358.5x286.3mm.svg";
      link.click();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(wrapWidthMm * 4);
    canvas.height = Math.round(templateHeightMm * 4);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#f5f2ea";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "rgba(33, 35, 31, .18)";
    context.lineWidth = 2;
    for (let x = 0; x <= canvas.width; x += 146.4) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 146.4) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke();
    }
    context.strokeStyle = "#c45d36";
    context.setLineDash([16, 12]);
    context.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);
    context.font = "600 30px sans-serif";
    context.fillStyle = "#3a3c36";
    context.fillText(`展开图 ${wrapWidthMm} × ${templateHeightMm} mm · 4 px/mm`, 58, 82);
    context.font = "22px sans-serif";
    context.fillStyle = "#6f7169";
    context.fillText("虚线内为建议安全区 · 左右边缘为接缝", 58, 120);
    const link = document.createElement("a");
    link.download = `${isCup ? "杯身" : "壶身"}展开图模板-${wrapWidthMm}x${templateHeightMm}mm-${capacityLabel}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const updateSetting = (key: keyof TextureSettings, value: number) => {
    setSettings((current) => {
      const next = { ...current, [key]: value };
      settingsByCapacityRef.current[capacity][activePotIndex] = next;
      return next;
    });
  };

  const resetTextureSettings = () => {
    settingsByCapacityRef.current[capacity][activePotIndex] = { ...INITIAL_SETTINGS };
    setSettings({ ...INITIAL_SETTINGS });
  };

  return (
    <main className={setPot ? "studio-shell cup-studio set-studio" : isCup ? "studio-shell cup-studio" : "studio-shell"}>
      <header className="topbar">
        <div className="brand-mark">器</div>
        <div>
          <h1>{setPot ? family + " 套装" : isCup ? "杯身图案试样台" : "壶身图案试样台"}</h1>
          <p>{displayLabel} · {all322 ? capacityLabel : "展开图即时上样"} · {wrapWidthMm} × {wrapHeightMm} mm{pairMode === "none" && groupCount > 1 ? ` · ${groupCount}只组合` : ""}</p>
        </div>
        <div className="top-actions">
          <span className={`studio-draft-status ${draftStatus === "error" ? "draft-error" : ""}`} role="status" title="图案和设置只保存于本机浏览器，不上传服务器">
            {draftStatus === "saving" ? "本机保存中…" : draftStatus === "saved" ? "✓ 本机已保存" : draftReadError ? "本机保存不可用" : "本机保存失败"}
          </span>
          <a className="studio-back-link" href="/">返回花色目录</a>
          <button className="ghost-button" onClick={downloadTemplate}>下载展开图模板</button>
          <button className="primary-button" onClick={() => exportImage(false)} disabled={!ready || videoProgress !== null}>导出当前视图</button>
          <button className="primary-button studio-video-button" onClick={() => videoProgress === null ? void exportVideo() : videoJobRef.current?.abort()} disabled={!ready && videoProgress === null}>
            {videoProgress === null ? "导出360°视频" : `取消录制 ${videoProgress}%`}
          </button>
        </div>
      </header>
      {(videoProgress !== null || videoMessage) && <div className="studio-video-status" role="status">
        {videoProgress !== null ? `正在录制360°视频 · ${videoProgress}%（请保持页面在前台）` : videoMessage}
        {videoDownload && <a href={videoDownload.url} download={videoDownload.name}>重新下载视频</a>}
      </div>}

      <section className="workspace" inert={videoProgress !== null}>
        <div className="viewer-panel">
          <div ref={viewportRef} className="viewport viewport-studio-clean">
            {!ready && !loadError && (
              <div className="loading-card">
                <span className="loading-ring" />
                <strong>正在加载模型</strong>
                <p>{progress ? `${progress}%` : "准备 3D 场景…"}</p>
                <div className="progress-track"><i style={{ width: `${progress}%` }} /></div>
              </div>
            )}
            {loadError && <div className="loading-card error-card"><strong>模型加载失败</strong><p>请刷新页面后重试。</p></div>}
            <div className="viewer-hints">
              <span>{setPot ? `单独旋转 · ${rotationTargetLabel}` : isMultiPot ? `拖${vessel}转单只 · 当前：${rotationTargetLabel}` : "拖动左右旋转"}</span>
              {isMultiPot && <span>空白处整组旋转</span>}
              <span className="zoom-wheel">滚轮缩放</span><span className="zoom-touch">双指缩放</span>
            </div>
            <button className="front-view" onClick={showFrontView} aria-label={isMultiPot ? `重置${rotationTargetLabel}方向` : "切换到正面视图"}>{setPot ? "单只归位" : isMultiPot ? `当前${vessel}归位` : "正面视图"}</button>
            <button className="reset-view" onClick={resetView} aria-label={isMultiPot ? "重置组合缩放" : "重置模型视角"}>↺ {isMultiPot ? "重置缩放" : "重置视角"}</button>
          </div>
          <div className="viewer-footer">
            <div><b>MODEL</b><span>{setPot ? displayLabel + " · 一壶两杯" : isCup ? "外撇口杯 · 环绕贴图" : "壶体 GLB · UV 已识别"}</span></div>
            <span className="studio-export-note">3200 × 3200 · 当前画面高清导出</span>
          </div>
        </div>

        <aside className="control-panel">
          <section className="control-section capacity-section">
            <div className="section-title"><span>00</span><h2>选择壶型</h2></div>
            <div className="segmented capacity-segmented" role="group" aria-label="选择壶型">
              <button className={sceneCapacity === "1.6" ? "active" : ""} onClick={() => chooseModel("1.6")}>
                <strong>319 1.6L</strong><small>{WRAP_WIDTH_MM} × {STANDARD_WRAP_HEIGHT_MM} mm</small>
              </button>
              <button className={sceneCapacity === "2.0" ? "active" : ""} onClick={() => chooseModel("2.0")}>
                <strong>319 2.0L</strong><small>{TWO_LITER_WRAP_WIDTH_MM} × {TWO_LITER_WRAP_HEIGHT_MM} mm</small>
              </button>
              <button className={sceneCapacity === "1.2" ? "active" : ""} onClick={() => chooseModel("1.2")}>
                <strong>318 1.2L</strong><small>{POT_12_WRAP_WIDTH_MM} × {POT_12_WRAP_HEIGHT_MM} mm</small>
              </button>
              <button className={sceneCapacity === "145" ? "active" : ""} onClick={() => chooseModel("145")}>
                <strong>318 2.0L</strong><small>{NEW_POT_WRAP_WIDTH_MM} × {NEW_POT_WRAP_HEIGHT_MM} mm</small>
              </button>
              {ALL_322_SIZES.map(kind => (
                <button key={kind} className={`model-322-button ${sceneCapacity === kind ? "active" : ""}`}
                  aria-pressed={sceneCapacity === kind} onClick={() => chooseModel(kind)}>
                  <strong>{CAPACITY_LABELS[kind]}</strong><small>{POT_322_WRAP_WIDTH_MM} × {get322BodyHeightMm(kind)} mm</small>
                </button>
              ))}
              <button className={`model-322-button ${isTall ? "active" : ""}`} aria-pressed={isTall} onClick={() => chooseModel("tall")}>
                <strong>{CAPACITY_LABELS.tall}</strong><small>{TALL.wrapWidth} × {TALL.height} mm</small>
              </button>
              <button className={`model-322-button ${isCup && !setPot ? "active" : ""}`} aria-pressed={isCup && !setPot} onClick={() => chooseModel("cup62")}>
                <strong>{CAPACITY_LABELS.cup62}</strong><small>{CUP62.wrapWidth} × {CUP62.maxPrintHeight} mm</small>
              </button>
            </div>
          </section>

          <section className="control-section pair-section">
            <div className="section-title"><span>01</span><h2>选择组合</h2></div>
            <div className="segmented pair-segmented" role="group" aria-label="选择一大一小组合">
              <button className={!setPot && pairMode === "none" ? "active" : ""} onClick={() => changePairMode("none")}>单一壶型</button>
              <button className={pairMode === "319" ? "active" : ""} onClick={() => changePairMode("319")}>319 一大一小</button>
              <button className={pairMode === "318" ? "active" : ""} onClick={() => changePairMode("318")}>318 一大一小</button>
              <button className={pairMode === "322" ? "active" : ""} onClick={() => changePairMode("322")}>322 一大一小</button>
            </div>
            <div className="segmented set-presets" role="group" aria-label="322 四个容量组合">
              <button style={{ gridColumn: "1 / -1" }} className={all322 ? "active" : ""} aria-pressed={all322}
                onClick={() => changePairMode("322-all")}>
                <strong>322 四款同框</strong><small>1.0L · 1.3L · 1.6L · 2.0L</small>
              </button>
            </div>
            <div className="segmented set-presets" role="group" aria-label="一壶两杯套装">
              {(["319", "318"] as const).map(key => (
                <button key={key} className={family === key ? "active" : ""} aria-pressed={family === key}
                  onClick={() => enterSet(key)}>
                  <strong>{key} 套装</strong><small>一壶两杯</small>
                </button>
              ))}
            </div>
            {setPot && family && <div className="set-sizes">
              <span>壶容量</span>
              <div className="segmented" role="group" aria-label="套装壶容量">
                {SET_POTS[family].map(kind => (
                  <button key={kind} aria-pressed={setPot === kind} className={setPot === kind ? "active" : ""}
                    onClick={() => chooseModel(kind)}>{CAPACITY_LABELS[kind].split(" ")[1]}</button>
                ))}
              </div>
            </div>}
            {all322 ? <p className="group-note">在上方选容量可单独上图。一次上传四张时，按容量从小到大依次贴图。</p> : pairMode !== "none" && (
              <p className="group-note">小壶在左、大壶在右。上方切换两个对应壶型，可分别上传和调整它们各自的图案。</p>
            )}
          </section>

          <section className="control-section group-section">
            <div className="section-title"><span>02</span><h2>{setPot ? "选择贴图位置" : "组合展示"}</h2></div>
            {setPot && <>
              <div className="pot-slot-picker set-parts" role="group" aria-label="选择套装部件">
                {setTargets(setPot).map(({capacity: kind, slot}, index) => {
                  const art = capacityArtworksRef.current[kind]?.[slot];
                  return <button key={index} aria-pressed={setPart === index}
                    className={`${setPart === index ? "active" : ""} ${draggingPotIndex === index ? "dragging" : ""}`.trim()}
                    onClick={() => changeCapacity(kind, true, slot, setPot)}
                    onDragOver={event => { event.preventDefault(); setDraggingPotIndex(index); }}
                    onDragLeave={() => setDraggingPotIndex(null)}
                    onDrop={event => {
                      event.preventDefault();
                      setDraggingPotIndex(null);
                      changeCapacity(kind, true, slot, setPot);
                      void applyFile(event.dataTransfer.files?.[0], slot, kind);
                    }}>
                    <strong>{setLabels[index]}</strong>
                    {art ? <img src={art.preview} alt={art.name} /> : <small>未上传</small>}
                  </button>;
                })}
              </div>
              <p className="group-note">单张贴到选中部件。选两张时，依次用于壶身和两只杯子。选三张时，依次用于壶身、小杯 1、小杯 2。</p>
            </>}
            {!setPot && pairMode === "none" && <>
              <div className="segmented group-count-segmented" role="group" aria-label="选择壶的数量">
                {[1, 2, 3, 4].map((count) => (
                  <button key={count} className={groupCount === count ? "active" : ""} onClick={() => changeGroupCount(count)}>
                    {count} 只
                  </button>
                ))}
              </div>
            {groupCount > 1 && (
              <div className="pot-slot-picker" role="group" aria-label="选择要编辑的壶">
                {Array.from({ length: groupCount }, (_, index) => {
                  const hasArtwork = Boolean(capacityArtworksRef.current[capacity]?.[index]);
                  return (
                    <button
                      key={index}
                      className={`${activePotIndex === index ? "active" : ""} ${draggingPotIndex === index ? "dragging" : ""}`.trim()}
                      onClick={() => selectPotSlot(index)}
                      onDragEnter={(event) => { event.preventDefault(); setDraggingPotIndex(index); }}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDraggingPotIndex(index); }}
                      onDragLeave={() => setDraggingPotIndex((current) => current === index ? null : current)}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setDraggingPotIndex(null);
                        selectPotSlot(index);
                        void applyFile(event.dataTransfer.files?.[0], index);
                      }}
                      aria-label={`第 ${index + 1} 只，${hasArtwork ? "已上传图案" : "未上传"}，可将图片拖到这里替换`}
                    >
                      <strong>第 {index + 1} 只</strong><small>{hasArtwork ? "已上传图案" : "未上传"}</small>
                    </button>
                  );
                })}
              </div>
            )}
            {groupCount > 1 && (
              <button className="export-detail-button" onClick={() => exportImage(true)} disabled={!ready}>
                导出当前{vessel}高清图
              </button>
            )}
            <p className="group-note">每只{vessel}的图案和位置独立保存。把图片拖到对应卡片上即可替换。</p>
            </>}
            {isMultiPot && <div className="pot-direction-control">
              <strong>{setPot ? "单独旋转" : `单只${vessel}方向`} · {rotationTargetLabel}</strong>
              <div className="segmented direction-target-picker" role="group" aria-label="选择要旋转的壶">
                {rotationTargets.map((target, index) => <button key={`${target.capacity}-${target.slot}`}
                  className={index === selectedRotationIndex ? "active" : ""}
                  aria-pressed={index === selectedRotationIndex} onClick={() => setRotationTargetIndex(index)}>
                  {setPot ? setLabels[index] : all322 ? CAPACITY_LABELS[target.capacity].split(" ")[1] : pairMode === "none" ? `第 ${index + 1} 只` : index === 0 ? "小壶" : "大壶"}
                </button>)}
              </div>
              <label className="pot-direction-slider">
                <span>左右方向</span>
                <input type="range" min={-180} max={180} step={1} value={rotationAngle}
                  aria-label={`调整${rotationTargetLabel}的方向`} disabled={!ready}
                  onChange={event => rotatePot(selectedRotationIndex, Number(event.target.value))} />
                <output>{Math.round(rotationAngle)}°</output>
              </label>
              <div className="pot-direction-actions">
                <button disabled={!ready} onClick={() => rotatePot(selectedRotationIndex, rotationAngle - 15)} aria-label="当前壶向左旋转15度">↶ 15°</button>
                <button disabled={!ready} onClick={() => rotatePot(selectedRotationIndex, rotationAngle + 15)} aria-label="当前壶向右旋转15度">↷ 15°</button>
                <button disabled={!ready} onClick={() => rotatePot(selectedRotationIndex, 0)}>恢复当前{vessel}方向</button>
              </div>
              <p className="group-note">拖动单件可调整方向，拖动空白处可让整组一起旋转。</p>
            </div>}
          </section>

          <section className="control-section upload-section">
            <div className="section-title"><span>03</span><h2>上传展开图{setPot ? ` · ${setLabels[setPart]}` : pairMode !== "none" ? ` · ${capacityLabel}` : groupCount > 1 ? ` · 第 ${activePotIndex + 1} 只` : ""}</h2></div>
            <div
              className={`dropzone ${isDragging ? "dragging" : ""} ${texturePreview ? "has-image" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click(); }}
            >
              {texturePreview ? (
                <img src={texturePreview} alt="已上传的展开图预览" />
              ) : (
                <><b>＋</b><strong>点击、拖入或 Ctrl+V 粘贴图案</strong><span>可一次拖入 1–{setPot ? 3 : 4} 张 · AI / PDF / JPG / PNG / WEBP / SVG</span></>
              )}
              <input ref={fileInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf,.ai" onChange={onFileChange} />
            </div>
            <div className="dimension-strip">
              <div><small>展开宽度</small><strong>{wrapWidthMm} <em>mm</em></strong></div>
              <i>×</i>
              <div>
                <small>{directPrint || isNewPot || ((capacity === "1.6" || capacity === "2.0") && textureName) ? "图案实际高度" : "展开高度"}</small>
                {isNewPot || directPrint ? (
                  <strong className="dimension-input"><input aria-label="图案实际高度（毫米）" type="number" min="1" max={maximumPrintHeightForCapacity(capacity)} step="0.1" value={newPotPrintHeightMm} onChange={(event) => changeNewPotPrintHeight(Number(event.target.value))} /><em>mm</em></strong>
                ) : <strong>{formatMillimetres(
                  (capacity === "1.6" || capacity === "2.0") && textureName
                    ? newPotPrintHeightMm
                    : wrapHeightMm,
                )} <em>mm</em></strong>}
              </div>
            </div>
            {plaidLook && (
              <div className="plaid-proof">
                <strong>双鹿格纹配色</strong>
                <div className="segmented" role="group" aria-label="双鹿格纹配色">
                  {(Object.keys(PLAID_LOOKS) as PlaidLook[]).map(look => (
                    <button key={look} className={plaidLook === look ? "active" : ""}
                      aria-pressed={plaidLook === look} onClick={() => changePlaidLook(look)}>{PLAID_LOOKS[look]}</button>
                  ))}
                </div>
                <small>{plaidLook === "alpha" ? "格纹保留原稿约 76% 的不透明度，白壶上会偏浅。" : "仅模拟格纹改为实色后的效果。印深色需同步修改印刷稿。"}</small>
              </div>
            )}
            {isTall && <p className="dimension-note">满版 {TALL.wrapWidth} × {TALL.height} mm · 把手处接缝<br />按比例计算并底部对齐 · 顶部留白 {formatMillimetres(Math.max(0, TALL.height - newPotPrintHeightMm))} mm</p>}
            {isCup && <p className="dimension-note">杯口 Φ{CUP62.rimDiameter} mm · 杯高 {CUP62.height} mm · 最大印刷 {CUP62.wrapWidth} × {CUP62.maxPrintHeight} mm<br />底部留白 {CUP62.printBottom} mm · 顶部留白 {formatMillimetres(CUP62.height - CUP62.printBottom - newPotPrintHeightMm)} mm</p>}
            {isNewPot && <p className="dimension-note">壶身 Φ145 × 171 mm · 最大印刷 {NEW_POT_WRAP_WIDTH_MM} × {NEW_POT_WRAP_HEIGHT_MM} mm · 当前图案 {newPotPrintHeightMm} mm</p>}
            {is322 && <p className="dimension-note">壶身 Φ{POT_322_DIAMETER_MM.toFixed(2)} × {body322HeightMm} mm · 最大印刷 364.11 × {body322HeightMm} mm<br />按原图比例计算高度，底部对齐 · 顶部留白 {formatMillimetres(Math.max(0, body322HeightMm - newPotPrintHeightMm))} mm</p>}
            {isOneTwoLiter && <p className="dimension-note">壶身高度 108 mm · 印刷高度 91 mm · 顶部留白 17 mm</p>}
            {(capacity === "1.6" || capacity === "2.0") && textureName && (
              <p className="dimension-note">
                最大印刷高度 {wrapHeightMm} mm · 当前图案 {formatMillimetres(newPotPrintHeightMm)} mm · 顶部留白 {formatMillimetres(Math.max(0, wrapHeightMm - newPotPrintHeightMm))} mm
              </p>
            )}
            {textureName && <p className="file-name" title={textureName}>已上样 · {textureName}</p>}
            {textureError && <p className="file-name" role="alert">{textureError}</p>}
          </section>

          <section className="control-section">
            <div className="section-title"><span>02</span><h2>图案位置</h2></div>
            <div className="slider-stack">
              <Slider label="横向缩放" value={settings.scaleX} min={0.25} max={3} step={0.01} onChange={(value) => updateSetting("scaleX", value)} />
              <Slider label="纵向缩放" value={settings.scaleY} min={0.25} max={3} step={0.01} onChange={(value) => updateSetting("scaleY", value)} />
              <Slider label="左右位移" value={settings.offsetX} min={-1} max={1} step={0.01} onChange={(value) => updateSetting("offsetX", value)} />
              <Slider label="上下位移" value={settings.offsetY} min={-1} max={1} step={0.01} onChange={(value) => updateSetting("offsetY", value)} />
              <Slider label="旋转" value={settings.rotation} min={-180} max={180} step={1} suffix="°" onChange={(value) => updateSetting("rotation", value)} />
            </div>
            <button className="text-button" onClick={resetTextureSettings}>恢复图案位置</button>
          </section>

          <section className="control-section finish-section">
            <div className="section-title"><span>03</span><h2>表面质感</h2></div>
            {pairMode !== "none" && <div className="pair-color-target">
              <strong>单独调色 · 当前：{capacityLabel}</strong>
              <div className="segmented" aria-label="选择要调色的壶">
                {selectedPair.map((kind, index) => (
                  <button key={kind} className={capacity === kind ? "active" : ""}
                    aria-pressed={capacity === kind} onClick={() => changeCapacity(kind)}>
                    {!all322 && (index === 0 ? "小壶 · " : "大壶 · ")}{CAPACITY_LABELS[kind]}
                  </button>
                ))}
              </div>
              <small>以下颜色只影响选中的壶，其他壶保持不变。</small>
            </div>}
            <div className={isCup ? "segmented" : "segmented pot-finish-options"}>
              {(["matte", "satin", "gloss"] as Finish[]).map((item) => (
                <button key={item} onClick={() => { selectSteel(false); setFinish(item); }}
                  className={!steelSelected && finish === item ? "active" : ""}>
                  {{ matte: "哑光", satin: "半哑", gloss: "亮光" }[item]}
                </button>
              ))}
              {!isCup && <button className={steelSelected ? "active steel-choice" : "steel-choice"}
                aria-pressed={steelSelected} onClick={() => selectSteel(true)}>拉丝不锈钢</button>}
            </div>
            <div className="product-color-control">
              <div>
                <strong>{steelSelected ? "拉丝不锈钢壶身" : isCup ? setPot ? "两只杯子的底色" : "杯身颜色" : "壶身颜色"}</strong>
                <small>{steelSelected ? "选择下方颜色可切回喷涂壶身" : `调整图案透明区域与无图案时的${vessel}身底色`}</small>
              </div>
              <label className="color-picker" title={steelSelected ? "选择喷涂颜色" : "选择壶身颜色"}>
                <input type="color" value={bodyColor} onChange={(event) => setBodyColor(event.target.value)} aria-label="选择壶身颜色" />
                <span className={steelSelected ? "steel-sample" : ""} style={steelSelected ? undefined : { background: bodyColor }} />
                <output>{steelSelected ? "银色" : bodyColor.toUpperCase()}</output>
              </label>
            </div>
            <div className="product-color-presets" aria-label="壶身常用颜色">
              {[
                [DEFAULT_BODY_COLOR, "奶油白"],
                ["#ffffff", "纯白"],
                ["#efe2c7", "奶油色"],
                ["#dbe5dc", "浅绿色"],
                ["#d9dde3", "浅灰色"],
              ].map(([color, name]) => (
                <button
                  key={color}
                  className={!steelSelected && bodyColor === color ? "active" : ""}
                  style={{ background: color }}
                  onClick={() => setBodyColor(color)}
                  aria-label={`壶身颜色：${name}`}
                  title={name}
                />
              ))}
            </div>
            {isTall && <div className="tall-plastics">
              <div className="product-color-control">
                <strong>塑料件颜色</strong>
                <button className="trim-reference" onClick={() => {
                  setLidColor("#ffffff");
                  setTallTrim({ spout: "#ffffff", handle: CHARCOAL_LID_COLOR, foot: CHARCOAL_LID_COLOR });
                  setTallPart("lid");
                }}>白盖黑把</button>
              </div>
              <div className="segmented trim-mode" role="group" aria-label="塑料件调色方式">
                <button className={!tallTrim ? "active" : ""} aria-pressed={!tallTrim}
                  onClick={() => { setTallTrim(null); setTallPart("lid"); }}>全部同色</button>
                <button className={tallTrim ? "active" : ""} aria-pressed={!!tallTrim}
                  onClick={() => setTallTrim(tallTrim ?? { spout: lidColor, handle: lidColor, foot: lidColor })}>分开调色</button>
              </div>
              {tallTrim && <div className="segmented trim-parts" role="group" aria-label="选择塑料件">
                {(Object.keys(TALL_PARTS) as TallPart[]).map(part =>
                  <button key={part} className={tallPart === part ? "active" : ""}
                    aria-pressed={tallPart === part} onClick={() => setTallPart(part)}>
                    <i style={{background: part === "lid" ? lidColor : tallTrim[part]}} />{TALL_PARTS[part]}
                  </button>)}
              </div>}
              <div className="trim-picker">
                <span>{tallTrim ? TALL_PARTS[tallPart] : "全部塑料件"}</span>
                <label className="color-picker" title="自定义塑料件颜色">
                  <input type="color" value={trimColor} onChange={event => changeTrimColor(event.target.value)} aria-label="自定义塑料件颜色" />
                  <span style={{background: trimColor}}/><output>{trimColor.toUpperCase()}</output>
                </label>
              </div>
              <div className="product-color-presets" aria-label="塑料件常用颜色">
                {TALL_SWATCHES.map(([color,name]) => <button key={color} title={name}
                  className={trimColor === color ? "active" : ""} style={{background:color}}
                  onClick={() => changeTrimColor(color)} aria-label={`塑料件颜色：${name}`} />)}
              </div>
            </div>}
              {!isCup && !isTall && <>
              <div className="product-color-control">
                <div>
                  <strong>盖子颜色</strong>
                  <small>同时调整壶嘴与把手颜色</small>
                </div>
                <label className="color-picker" title="选择盖子颜色">
                  <input type="color" value={lidColor} onChange={(event) => setLidColor(event.target.value)} aria-label="选择盖子颜色" />
                  <span style={{ background: lidColor }} />
                  <output>{lidColor.toUpperCase()}</output>
                </label>
              </div>
              <div className="product-color-presets" aria-label="盖子常用颜色">
                {[
                  [DEFAULT_LID_COLOR, "奶油白"],
                  ["#e3d8c6", "米杏"],
                  ["#d8ded8", "雾灰"],
                  ["#b9c2ad", "浅绿"],
                  ["#343630", "深灰"],
                  [CHARCOAL_LID_COLOR, "炭黑"],
                ].map(([color, name]) => (
                  <button
                    key={color}
                    className={lidColor === color ? "active" : ""}
                    style={{ background: color }}
                    onClick={() => setLidColor(color)}
                    aria-label={`盖子颜色：${name}`}
                    title={name}
                  />
                ))}
              </div>
              </>}
          </section>

          <div className="panel-footer">
            <button className="secondary-button" onClick={restoreOriginal} disabled={!textureName}>查看原始模型</button>
            <p>提示：图案接缝通常位于展开图左右边缘。</p>
          </div>
        </aside>
      </section>
    </main>
  );
}
