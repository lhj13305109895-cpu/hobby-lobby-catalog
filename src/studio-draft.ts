import { STUDIO_CAPACITIES, getPairCapacities, type PaletteCapacity, type CapacityPalettes } from "./studio-palettes.ts";
import type { PotDirections } from "./studio-pot-directions.ts";
import type { SetPot } from "./studio-sets.ts";
import type { PlaidLook } from "./studio-plaid.ts";

export type DraftPairMode = "none" | "319" | "318" | "322" | "322-all";
export type DraftTextureSettings = { scaleX: number; scaleY: number; offsetX: number; offsetY: number; rotation: number };
export type DraftLayout = { capacity: PaletteCapacity; setPot: SetPot | null; pairMode: DraftPairMode; groupCount: number; activePotIndex: number; rotationTargetIndex: number };
export type DraftView = { layout: string; position: number[]; target: number[] };
export type StudioDraftState = {
  version: 1;
  layout: DraftLayout;
  settings: Partial<Record<PaletteCapacity, DraftTextureSettings[]>>;
  heights: Partial<Record<PaletteCapacity, number[]>>;
  palettes: Partial<CapacityPalettes>;
  directions: Partial<PotDirections>;
  finish: "matte" | "satin" | "gloss";
  steelBodies: Partial<Record<PaletteCapacity, boolean>>;
  tallTrim: { spout: string; handle: string; foot: string } | null;
  tallPart: "lid" | "spout" | "handle" | "foot";
  view?: DraftView;
};
export type StudioDraftArtwork = { key: string; capacity: PaletteCapacity; slot: number; blob: Blob; name: string; plaidLook?: PlaidLook };
export type StudioDraft = { state: StudioDraftState | null; artworks: StudioDraftArtwork[] };

export const DRAFT_DATABASE = "hobby-lobby-pattern-studio";
const STORE = "draft-v1";
const STATE_KEY = "state";
const isCapacity = (v: unknown): v is PaletteCapacity => STUDIO_CAPACITIES.includes(v as PaletteCapacity);
const isSetPot = (v: unknown): v is SetPot => v === "1.6" || v === "2.0" || v === "1.2" || v === "145";
const pairModes = ["none", "319", "318", "322", "322-all"] as const;
const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const integer = (value: unknown, min: number, max: number) => Number.isInteger(value) ? Math.min(max, Math.max(min, Number(value))) : min;
export const draftArtworkKey = (capacity: PaletteCapacity, slot: number) => `art/${capacity}/${slot}`;
export function draftLayoutKey(layout: DraftLayout) {
  return [layout.setPot ?? layout.capacity, layout.setPot ? "set" : layout.pairMode, layout.groupCount].join(":");
}

// The URL explicitly selecting another model takes precedence over the last
// session, but the per-model artwork and palettes remain available.
export function chooseDraftLayout(saved: DraftLayout | undefined, requestedCapacity: PaletteCapacity, requestedSet: SetPot | null, hasExplicitRoute: boolean): DraftLayout {
  if (saved) {
    const sameRoute = requestedSet
      ? saved.setPot === requestedSet
      : !saved.setPot && saved.capacity === requestedCapacity;
    if (!hasExplicitRoute || sameRoute) return saved;
  }
  return { capacity: requestedCapacity, setPot: requestedSet, pairMode: "none", groupCount: 1, activePotIndex: 0, rotationTargetIndex: 0 };
}

function validVec(v: unknown): v is number[] {
  return Array.isArray(v) && v.length === 3 && v.every(x => finite(x) && Math.abs(x) < 1000);
}

export function normalizeDraftState(value: any): StudioDraftState | null {
  if (!value || value.version !== 1 || !isCapacity(value.layout?.capacity)) return null;
  const old = value.layout;
  let capacity: PaletteCapacity = old.capacity;
  const setPot = isSetPot(old.setPot) ? old.setPot : null;
  let pairMode: DraftPairMode = pairModes.includes(old.pairMode) ? old.pairMode : "none";
  if (setPot || (pairMode !== "none" && !getPairCapacities(pairMode, capacity).includes(capacity))) pairMode = "none";
  if (setPot && capacity !== setPot && capacity !== "cup62") capacity = setPot;
  const groupCount = setPot ? 1 : pairMode !== "none" ? getPairCapacities(pairMode, capacity).length : integer(old.groupCount, 1, 4);
  const activePotIndex = setPot ? integer(old.activePotIndex, 0, capacity === "cup62" ? 1 : 0)
    : pairMode !== "none" ? 0 : integer(old.activePotIndex, 0, groupCount - 1);
  const layout: DraftLayout = { capacity, setPot, pairMode, groupCount, activePotIndex, rotationTargetIndex: integer(old.rotationTargetIndex, 0, setPot ? 2 : groupCount - 1) };
  const settings: StudioDraftState["settings"] = {};
  const heights: StudioDraftState["heights"] = {};
  const palettes: StudioDraftState["palettes"] = {};
  const directions: StudioDraftState["directions"] = {};
  const steelBodies: StudioDraftState["steelBodies"] = {};
  for (const c of STUDIO_CAPACITIES) {
    const slots = value.settings?.[c];
    if (Array.isArray(slots) && slots.length === 4 && slots.every(x => x && finite(x.scaleX) && finite(x.scaleY) && finite(x.offsetX) && finite(x.offsetY) && finite(x.rotation))) {
      settings[c] = slots.map(x => ({ scaleX: Math.max(.25, Math.min(3, x.scaleX)), scaleY: Math.max(.25, Math.min(3, x.scaleY)), offsetX: Math.max(-1, Math.min(1, x.offsetX)), offsetY: Math.max(-1, Math.min(1, x.offsetY)), rotation: Math.max(-180, Math.min(180, x.rotation)) }));
    }
    const h = value.heights?.[c];
    if (Array.isArray(h) && h.length === 4 && h.every(x => finite(x) && x >= 1 && x <= 500)) heights[c] = [...h];
    const p = value.palettes?.[c];
    if (p && isColor(p.bodyColor) && isColor(p.lidColor)) palettes[c] = { bodyColor: p.bodyColor, lidColor: p.lidColor };
    const d = value.directions?.[c];
    if (Array.isArray(d) && d.length === 4 && d.every(x => finite(x) && Math.abs(x) <= 180)) directions[c] = [...d];
    if (typeof value.steelBodies?.[c] === "boolean") steelBodies[c] = value.steelBodies[c];
  }
  const trim = value.tallTrim;
  return {
    version: 1, layout, settings, heights, palettes, directions, steelBodies,
    finish: ["matte", "satin", "gloss"].includes(value.finish) ? value.finish : "matte",
    tallTrim: trim && isColor(trim.spout) && isColor(trim.handle) && isColor(trim.foot) ? { spout: trim.spout, handle: trim.handle, foot: trim.foot } : null,
    tallPart: ["lid", "spout", "handle", "foot"].includes(value.tallPart) ? value.tallPart : "lid",
    view: value.view && typeof value.view.layout === "string" && validVec(value.view.position) && validVec(value.view.target) && value.view.position.some((v,i)=>Math.abs(v-value.view.target[i])>.001)
      ? {layout: value.view.layout, position: [...value.view.position], target: [...value.view.target]} : undefined,
  };
}

let dbPromise: Promise<IDBDatabase> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("当前浏览器不支持本机草稿")); return; }
    const request = indexedDB.open(DRAFT_DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onerror = () => reject(request.error ?? new Error("本机草稿无法打开"));
    request.onblocked = () => reject(new Error("本机草稿被其他标签页占用"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); dbPromise = undefined; };
      resolve(db);
    };
  });
  dbPromise.catch(() => { dbPromise = undefined; });
  return dbPromise;
}

export async function readStudioDraft(): Promise<StudioDraft> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("读取本机草稿失败"));
    tx.oncomplete = () => {
      const rows = request.result as any[];
      const state = normalizeDraftState(rows.find(row => row.key === STATE_KEY)?.value);
      const artworks = rows.filter(row => isCapacity(row.capacity) && Number.isInteger(row.slot) && row.slot >= 0 && row.slot < 4 && row.key === draftArtworkKey(row.capacity, row.slot) && row.blob instanceof Blob && row.blob.type.startsWith("image/") && typeof row.name === "string");
      resolve({ state, artworks });
    };
  });
}

async function writeDraft(value: object | string, remove = false) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    // Treat a write as saved only after the complete transaction, not put's
    // request success. Blobs stay in IndexedDB, never base64/localStorage.
    const tx = db.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("本机草稿保存失败"));
    const store = tx.objectStore(STORE);
    if (remove) store.delete(value as string);
    else store.put(value);
  });
}

export const saveStudioState = (state: StudioDraftState) => writeDraft({key: STATE_KEY, value: state});
export const saveStudioArtwork = (art: StudioDraftArtwork) => writeDraft(art);
export const removeStudioArtwork = (capacity: PaletteCapacity, slot: number) => writeDraft(draftArtworkKey(capacity, slot), true);
