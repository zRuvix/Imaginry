"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Image as ImageIcon, X } from "@/components/icons";
import { onPalettesChange, paletteFromImage, removePalette, savedPalettes, savePalette, type SavedPalette } from "@/lib/studio/palette";
import { PALETTES } from "@/lib/studio/presets";

function Strip({ colors, label, onClick }: { colors: string[]; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={`Use the ${label} palette`}
      onClick={onClick}
      className="press flex h-8 shrink-0 cursor-pointer overflow-hidden rounded-full shadow-[0_4px_12px_-6px_rgba(0,0,0,0.8)] hover:-translate-y-0.5"
    >
      {colors.map((c, i) => (
        <span key={i} className="h-full w-4" style={{ background: c }} />
      ))}
    </button>
  );
}

/**
 * Palettes under a colour list: the built-in set, the user's own saved
 * palettes, saving the current colours, and pulling colours from an image.
 */
export default function PalettePicker({
  value,
  max,
  onPick,
  notify,
}: {
  value: string[];
  max: number;
  onPick: (colors: string[]) => void;
  notify?: (msg: string) => void;
}) {
  const [saved, setSaved] = useState<SavedPalette[]>([]);
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSaved(savedPalettes());
    return onPalettesChange(() => setSaved(savedPalettes()));
  }, []);

  const fromImage = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    try {
      // As many colours as the layer uses now, at least four, within its limit.
      const colors = await paletteFromImage(f, Math.min(max, Math.max(4, value.length)));
      onPick(colors);
      notify?.(`${colors.length} colours from ${f.name.length > 28 ? "your image" : f.name}`);
    } catch (e) {
      notify?.(e instanceof Error ? e.message : "Couldn’t read that image");
    } finally {
      setReading(false);
      if (file.current) file.current.value = "";
    }
  };

  const tool =
    "press flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[12px] text-bone/75 hover:bg-white/[0.11] hover:text-bone disabled:cursor-wait disabled:opacity-60";

  return (
    <div className="space-y-1.5">
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <button
          type="button"
          className={tool}
          onClick={() => notify?.(savePalette(value) ? "Palette saved" : "Already saved")}
          title="Save these colours as a palette"
        >
          <Bookmark size={12} />
          Save
        </button>
        <button type="button" className={tool} disabled={reading} onClick={() => file.current?.click()} title="Pull colours from an image">
          <ImageIcon size={12} />
          {reading ? "Reading…" : "From image"}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => fromImage(e.target.files?.[0])}
        />
        {PALETTES.map((p) => (
          <Strip key={p.name} colors={p.colors} label={p.name} onClick={() => onPick(p.colors)} />
        ))}
      </div>

      {saved.length > 0 && (
        <div>
          <p className="px-1 pb-1 text-[11.5px] text-bone/40">Your palettes</p>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 pt-1.5">
            {saved.map((p, i) => (
              <div key={p.id} className="group relative shrink-0">
                <Strip colors={p.colors} label={`Saved ${i + 1}`} onClick={() => onPick(p.colors.slice(0, max))} />
                <button
                  type="button"
                  aria-label={`Delete saved palette ${i + 1}`}
                  onClick={() => removePalette(p.id)}
                  className="press absolute -right-1 -top-1.5 hidden size-4 cursor-pointer place-items-center rounded-full bg-ink text-bone group-hover:grid focus-visible:grid"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
