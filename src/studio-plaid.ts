import type * as THREE from "three";

// The two proof palettes are measurements of the supplied dark-viewer and
// gray-pasteboard references. Neither palette is a generic print profile.
export const PLAID_LOOKS = { alpha: "原图透底", board: "灰底效果", viewer: "看图深棕" } as const;
export type PlaidLook = keyof typeof PLAID_LOOKS;
const colors = {
  viewer: [[61,44,49],[90,59,56]],
  board: [[76,59,60],[106,75,67]],
} as const;

type Pixels = Uint8ClampedArray | Uint8Array;
export function isPlaidRow(row: Pixels) {
  let count = 0, dark = 0, light = 0;
  for (let i = 0; i < row.length; i += 4) {
    if (Math.abs(row[i+3] - 194) > 3 || row[i] < 69 || row[i] > 119 ||
        row[i+1] < 40 || row[i+1] > 68 || row[i+2] < 41 || row[i+2] > 56) continue;
    count++;
    if (row[i] < 77) dark++;
    if (row[i] > 111) light++;
  }
  const width = row.length / 4;
  return count > width * 0.94 && dark > width * 0.1 && light > width * 0.1;
}

// Only the translucent full-width plaid is locked. The rest of the texture,
// including anti-aliased edges around the illustrations, keeps its alpha.
export function shadePlaid(pixels: Pixels, look: PlaidLook) {
  if (look === "alpha") return;
  const [a,b] = colors[look];
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i+3];
    if (alpha < 185 || alpha === 255) continue;
    const t = Math.min(1, Math.max(0, (pixels[i] - 72) / 44));
    // Subpixel transitions into both opaque borders retain their edge tones.
    const k = Math.min(1, (255 - alpha) / 61);
    for (let c = 0; c < 3; c++) {
      const target = a[c] * (1 - t) + b[c] * t;
      pixels[i+c] = Math.round(pixels[i+c] * (1 - k) + target * k);
    }
    pixels[i+3] = 255;
  }
}

export type PlaidProof = { original: HTMLImageElement; look: PlaidLook; canvas?: HTMLCanvasElement; };
export function findPlaid(texture: THREE.Texture): PlaidProof | undefined {
  const original = texture.image as HTMLImageElement;
  const {naturalWidth:w,naturalHeight:h} = original;
  // Check the wrap layout and both inks before allocating a full canvas.
  if (!w || !h || Math.abs(w/h - 358.5/286.3) > .005 || w*h > 25000000) return;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = 2;
  const ctx = canvas.getContext("2d",{willReadFrequently:true});
  if (!ctx) return;
  for (const [index,ratio] of [.57,.60].entries()) {
    ctx.drawImage(original,0,Math.floor(h*ratio),w,1,0,index,w,1);
    if (!isPlaidRow(ctx.getImageData(0,index,w,1).data)) return;
  }
  return {original,look:"alpha"};
}

function applyProof(proof: PlaidProof, look: PlaidLook) {
  const {original} = proof;
  const {naturalWidth:w,naturalHeight:h} = original;
  const canvas = proof.canvas ?? document.createElement("canvas");
  const ctx = canvas.getContext("2d",{willReadFrequently:true});
  if (!ctx) return original;
  canvas.width=w;
  canvas.height=h;
  ctx.drawImage(original,0,0);
  // Bracket the marked strip by the two opaque outlines.
  const y=Math.round(.534*h), end=Math.round(.629*h);
  const band=ctx.getImageData(0,y,w,end-y);
  shadePlaid(band.data,look);
  ctx.putImageData(band,0,y);
  proof.canvas = canvas;
  return canvas;
}

export function setPlaidProof(texture: THREE.Texture, proof: PlaidProof, look: PlaidLook) {
  texture.image = look === "alpha" ? proof.original : applyProof(proof,look);
  proof.look = look;
  texture.needsUpdate = true;
}
