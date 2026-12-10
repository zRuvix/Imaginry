/** Brand palettes: the user's saved palettes and colours pulled from an image. */

const KEY = "imaginry:palettes";
const EVENT = "imaginry:palettes";
export const SAVED_MAX = 12;

export type SavedPalette = { id: string; colors: string[] };

export function savedPalettes(): SavedPalette[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter((p) => p && typeof p.id === "string" && Array.isArray(p.colors) && p.colors.every((c: unknown) => typeof c === "string"))
      : [];
  } catch {
    return [];
  }
}

function write(list: SavedPalette[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, SAVED_MAX)));
  } catch {
    // Storage blocked: the palette lives until the page closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i].toLowerCase());

/** Saves `colors` first in the list; false when that exact palette is already saved. */
export function savePalette(colors: string[]) {
  const list = savedPalettes();
  if (list.some((p) => same(p.colors, colors))) return false;
  write([{ id: Math.random().toString(36).slice(2, 10), colors: [...colors] }, ...list]);
  return true;
}

export function removePalette(id: string) {
  write(savedPalettes().filter((p) => p.id !== id));
}

/** Calls `fn` whenever saved palettes change, in this tab or another. */
export function onPalettesChange(fn: () => void) {
  const storage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", storage);
  };
}

const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * The `count` dominant colours of an image, dark to light (the order the
 * built-in palettes use). k-means on a small copy, seeded across the
 * brightness range so dark and light areas both get a colour.
 */
export async function paletteFromImage(file: Blob, count: number): Promise<string[]> {
  const bitmap = await createImageBitmap(file);
  const side = 72;
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn’t read the image");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const data = ctx.getImageData(0, 0, w, h).data;

  const px: number[][] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) throw new Error("The image is transparent");
  px.sort((a, b) => lum(a) - lum(b));

  const k = Math.max(1, Math.min(count, px.length));
  let centers = Array.from({ length: k }, (_, i) => [...px[Math.floor(((i + 0.5) / k) * px.length)]]);
  for (let round = 0; round < 10; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let best = 0;
      let bestD = Infinity;
      centers.forEach((c, j) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      const s = sums[best];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    centers = sums.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[j]));
  }
  return centers.sort((a, b) => lum(a) - lum(b)).map(hex);
}
