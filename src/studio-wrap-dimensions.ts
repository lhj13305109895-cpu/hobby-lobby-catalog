// Factory print artwork dimensions, distinct from the physical scan bounds.
// Keep normalized wrap UVs and the original pot mesh unchanged.
export const STUDIO_WRAP_SIZES = {
  "1.6": { width: 365.99, height: 183 },
  "2.0": { width: 365.37, height: 235 },
  "1.2": { width: 454.27, height: 91 },
  "145": { width: 454, height: 145 },
} as const;
export type StandardWrapCapacity = keyof typeof STUDIO_WRAP_SIZES;

export function inferWrapHeightAtWidth(printWidth: number, maximumHeight: number, width: number, height: number) {
  if (!(width > 0 && height > 0)) return maximumHeight;
  // Images exported at integer pixel sizes may differ by one pixel.
  // Keep a correctly sized full wrap full-height rather than a tiny gap.
  if (Math.abs(height - width * maximumHeight / printWidth) < 1) return maximumHeight;
  return Math.max(1, Math.min(maximumHeight, Math.round(printWidth * height / width * 10) / 10));
}
