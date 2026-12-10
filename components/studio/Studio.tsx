"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { track } from "@/lib/events";
import { GROUPS, groupFor, PALETTES, PRESETS_BY_ID, type Preset } from "@/lib/studio/presets";
import { renderOffscreen } from "@/lib/studio/renderer";
import {
  addLayer,
  initialState,
  SCHEMA_BY_KEY,
  type SectionKey,
  type SectionState,
  type StudioState,
  type Value,
} from "@/lib/studio/schema";
import { decodeShare, encodeShare, loadSaved, storeSaved, type SavedDesign } from "@/lib/studio/storage";
import { IMAGE_PAN, IMAGE_ZOOM } from "@/lib/studio/effects/color/image";
import { AnimatedGif, type StudioImage } from "@/lib/studio/gif";
import { randomCurves } from "@/lib/studio/curves";
import { motionDefaults } from "@/lib/studio/motion";
import { GALLERY, stateForLook } from "@/lib/studio/looks";
import { useHistory } from "@/lib/studio/useHistory";
import { useMyProfile } from "@/lib/useMyProfile";
import AccountBar from "./AccountBar";
import CommandBar from "./CommandBar";
import ExportPanel from "./ExportPanel";
import Inspector from "./Inspector";
import LayerDock from "./LayerDock";
import Library from "./Library";
import MobileStudio, { type MobileSheet } from "./MobileStudio";
import PublishDialog from "./PublishDialog";
import Shortcuts from "./Shortcuts";
import WhatsNew, { useWhatsNew, WhatsNewDock } from "./WhatsNew";
import Stage, { ASPECTS, type Aspect, type PanZoom } from "./Stage";

/** Renders a still on the shared offscreen context (returns its own canvas). */
function renderStill(state: StudioState, width: number, height: number, image: StudioImage | null, time: number) {
  return renderOffscreen(state, width, height, { time, image });
}

function withPreset(state: StudioState, preset: Preset): StudioState {
  const section = state.sections[preset.section];
  return {
    ...state,
    sections: {
      ...state.sections,
      [preset.section]: { ...section, ...structuredClone(preset.values), enabled: true, preset: preset.id },
    },
    order: addLayer(state.order, preset.section),
  };
}

/** Takes a layer out of the stack entirely (unlike hiding it). */
function withoutLayer(state: StudioState, key: SectionKey): StudioState {
  return {
    ...state,
    sections: { ...state.sections, [key]: { ...state.sections[key], enabled: false, preset: null } },
    order: state.order.filter((k) => k !== key),
  };
}

/** Section fields that stay editable while a layer is locked. */
const LAYER_FLAGS = new Set(["enabled", "locked", "animated", "frozenTime"]);

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** Fisher–Yates: a uniformly random order, without repeats. */
function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Sections "Surprise me" places itself: the gradient base, optional grain, and the photo (needs an upload). */
const FIXED_SECTIONS = new Set<SectionKey>(["gradient", "grain", "image"]);

/**
 * Nudges a layer's sliders off their preset values by up to `amount` of each
 * slider's range, and for the gradient sometimes swaps its type, so a
 * random roll isn't just a stored preset.
 */
function withVariation(state: StudioState, key: SectionKey, amount: number): StudioState {
  const schema = SCHEMA_BY_KEY[key];
  const section: SectionState = { ...state.sections[key], preset: null };
  for (const c of schema.controls) {
    if (c.type === "slider") {
      const cur = Number(section[c.key] ?? schema.defaults[c.key] ?? c.min);
      const v = cur + (Math.random() * 2 - 1) * amount * (c.max - c.min);
      section[c.key] = Math.min(c.max, Math.max(c.min, Math.round(v / c.step) * c.step));
    } else if (c.type === "select" && key === "gradient" && Math.random() < 0.35) {
      section[c.key] = pick(c.options);
    }
  }
  return { ...state, sections: { ...state.sections, [key]: section } };
}

function randomHex() {
  const h = Math.random() * 360;
  const s = 0.55 + Math.random() * 0.35;
  const l = 0.35 + Math.random() * 0.35;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Floating panels leave this much room around the stage. */
const INSETS = { top: 84, left: 320, right: 344, bottom: 108 };
const ZEN_INSETS = { top: 16, left: 16, right: 16, bottom: 16 };

/** Phones get their own layout; desktop stays exactly as designed. */
function useLayout() {
  const [layout, setLayout] = useState<"mobile" | "desktop" | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setLayout(mq.matches ? "mobile" : "desktop");
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return layout;
}

export default function Studio() {
  const layout = useLayout();
  const [sheet, setSheet] = useState<MobileSheet | null>(null);
  const history = useHistory<StudioState>(initialState);
  const { state, set, reset } = history;

  const [aspect, setAspect] = useState<Aspect>("fill");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [image, setImage] = useState<StudioImage | null>(null);
  const [saved, setSaved] = useState<SavedDesign[]>([]);
  const [toast, setToast] = useState<{ msg: string; n: number } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [previewSize, setPreviewSize] = useState({ width: 1, height: 1 });
  const [selected, setSelected] = useState<SectionKey | null>("glass");
  const [zen, setZen] = useState(false);
  const [compare, setCompare] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // What's new card and the ? button it docks into.
  const news = useWhatsNew();
  const [publishOpen, setPublishOpen] = useState(false);
  const { user, profile, session } = useMyProfile();
  const [presetDragging, setPresetDragging] = useState(false);

  const timeRef = useRef(0);
  const sizeRef = useRef({ width: 1, height: 1 });
  const fileRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const notify = useCallback((msg: string) => setToast((t) => ({ msg, n: (t?.n ?? 0) + 1 })), []);
  // One visit per page load, for the admin dashboard's usage numbers.
  useEffect(() => track("visit", { touch: window.matchMedia("(pointer: coarse)").matches }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore a shared design from the URL (also when a link is pasted into an
  // open tab, which only changes the hash) and the saved list from storage.
  useEffect(() => {
    const load = () => {
      const shared = decodeShare(window.location.hash);
      if (!shared) return;
      set(shared);
      setSelected(shared.order[0] ?? null);
    };
    // No design in the link: open on a random gallery look instead of the same one every time.
    if (!decodeShare(window.location.hash)) {
      const start = stateForLook(pick(GALLERY));
      reset(start);
      setSelected(start.order[0] ?? null);
    }
    load();
    setSaved(loadSaved());
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, [set, reset]);

  // Keep the selection on a layer that still exists.
  useEffect(() => {
    // Also picks the top layer when layers come back (say, undoing a clear).
    if (selected ? !state.order.includes(selected) : state.order.length) setSelected(state.order[0] ?? null);
  }, [state.order, selected]);

  const isLocked = useCallback(
    (section: SectionKey) => {
      if (!stateRef.current.sections[section].locked) return false;
      notify(`${SCHEMA_BY_KEY[section].label} is locked`);
      return true;
    },
    [notify],
  );

  const updateSection = useCallback(
    (section: SectionKey, key: string, value: Value) => {
      if (!LAYER_FLAGS.has(key) && isLocked(section)) return;
      set(
        (s) => ({
          ...s,
          sections: { ...s.sections, [section]: { ...s.sections[section], [key]: value } },
          order: key === "enabled" && value ? addLayer(s.order, section) : s.order,
        }),
        `${section}.${key}`,
      );
    },
    [set, isLocked],
  );

  const togglePreset = useCallback(
    (preset: Preset) => {
      if (isLocked(preset.section)) return;
      const section = stateRef.current.sections[preset.section];
      const removing = section.enabled && section.preset === preset.id;
      set((s) => (removing ? withoutLayer(s, preset.section) : withPreset(s, preset)));
      if (!removing) setSelected(preset.section);
    },
    [set, isLocked],
  );

  // ---- image
  const loadImageFile = useCallback(
    (file: File) => {
      const use = (next: StudioImage, label: string) => {
        setImage((prev) => {
          if (prev) URL.revokeObjectURL(prev.src);
          return next;
        });
        // A solid gradient on top would hide the photo; let it blend over it instead.
        const g = stateRef.current.sections.gradient;
        const blended = g.enabled && g.layerBlend === "normal" && !g.locked;
        set((s) => {
          const sections = { ...s.sections, image: { ...s.sections.image, enabled: true } };
          if (blended) sections.gradient = { ...s.sections.gradient, layerBlend: "overlay", layerOpacity: 0.85 };
          return { ...s, sections, order: addLayer(s.order, "image") };
        });
        setSelected("image");
        notify(blended ? `Gradient now overlays your ${label}` : `${label[0].toUpperCase()}${label.slice(1)} added`);
      };
      const loadStill = () => {
        const img = new Image();
        img.onload = () => use(img, "photo");
        img.onerror = () => notify("Couldn't read that image");
        img.src = URL.createObjectURL(file);
      };
      if (file.type !== "image/gif") return loadStill();
      // GIFs play on the image layer's clock; a one-frame GIF is just a photo.
      AnimatedGif.fromFile(file).then(
        (gif) => {
          if (gif.frames.length > 1) use(gif, "GIF");
          else {
            URL.revokeObjectURL(gif.src);
            loadStill();
          }
        },
        () => loadStill(),
      );
    },
    [notify, set],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      if (stateRef.current.sections.image.locked) return notify("Image is locked");
      loadImageFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadImageFile, notify]);

  const removeImage = () => {
    setImage(null);
    set((s) => withoutLayer(s, "image"));
  };

  // ---- photo zoom and pan (canvas gestures, keyboard and the inspector's zoom bar)
  const [zoomHint, setZoomHint] = useState(0);
  useEffect(() => {
    if (!zoomHint) return;
    const t = setTimeout(() => setZoomHint(0), 900);
    return () => clearTimeout(t);
  }, [zoomHint]);

  const viewImage = (update: (img: SectionState) => Record<string, number>) => {
    if (isLocked("image")) return;
    // One undo step per gesture: updates in the same group merge.
    set(
      (s) => ({ ...s, sections: { ...s.sections, image: { ...s.sections.image, ...update(s.sections.image) } } }),
      "image.view",
    );
    setZoomHint((n) => n + 1);
  };
  const clampZoom = (v: number) => Math.min(IMAGE_ZOOM.max, Math.max(IMAGE_ZOOM.min, v));
  const clampPan = (v: number) => +Math.min(IMAGE_PAN, Math.max(-IMAGE_PAN, v)).toFixed(4);

  /** Zooms by `factor`, keeping the photo point under `at` (canvas fractions) in place. */
  const zoomImage = (factor: number, at = { x: 0.5, y: 0.5 }, aspect = 1) =>
    viewImage((img) => {
      const s = Number(img.scale) || 1;
      const next = +clampZoom(s * factor).toFixed(4);
      // Work in the shader's centered space: x spans the aspect, y spans 1, y points up.
      const px = Number(img.x) * aspect * 0.5;
      const py = Number(img.y) * 0.5;
      const cx = (at.x - 0.5) * aspect;
      const cy = 0.5 - at.y;
      const k = next / s;
      return {
        scale: next,
        x: clampPan((cx - (cx - px) * k) / (aspect * 0.5)),
        y: clampPan((cy - (cy - py) * k) / 0.5),
      };
    });
  const panImage = (dx: number, dy: number) =>
    viewImage((img) => ({ x: clampPan(Number(img.x) + dx * 2), y: clampPan(Number(img.y) - dy * 2) }));
  const resetImageView = () => viewImage(() => ({ scale: 1, x: 0, y: 0 }));

  const photoOnStage = !!image && state.order.includes("image") && state.sections.image.enabled;
  const panZoom: PanZoom | null =
    photoOnStage && !compare ? { onZoom: (f, at, aspect) => zoomImage(f, at, aspect), onPan: panImage } : null;

  // ---- layers
  const flipFlag = (key: SectionKey, flag: "enabled" | "locked") =>
    set((s) => ({
      ...s,
      sections: { ...s.sections, [key]: { ...s.sections[key], [flag]: !s.sections[key][flag] } },
    }));

  const toggleAnimated = (key: SectionKey) =>
    set((s) => {
      const section = s.sections[key];
      return {
        ...s,
        // Freeze at the current frame so holding a layer doesn't make it jump.
        sections: { ...s.sections, [key]: { ...section, animated: !section.animated, frozenTime: timeRef.current } },
      };
    });

  const deleteLayer = (key: SectionKey) => {
    if (isLocked(key)) return;
    if (key === "image") return removeImage();
    set((s) => withoutLayer(s, key));
  };

  /** Empties the stack except locked layers. The photo stays in memory so undo brings it back. */
  const clearLayers = () => {
    const { order, sections } = stateRef.current;
    const clearing = order.filter((k) => !sections[k].locked);
    if (!clearing.length) return notify(order.length ? "Every layer is locked" : "Nothing to clear");
    set((s) => clearing.reduce(withoutLayer, s));
    setSelected(order.find((k) => !clearing.includes(k)) ?? null);
    const kept = order.length - clearing.length;
    notify(`Cleared ${clearing.length} ${clearing.length === 1 ? "layer" : "layers"}${kept ? `, kept ${kept} locked` : ""} · Ctrl Z to undo`);
  };

  const addLayerFromMenu = (key: SectionKey) => {
    if (key === "image" && !image) return fileRef.current?.click();
    // Start from the effect's first preset so it looks good immediately.
    const first = GROUPS.find((g) => g.section === key)?.presets[0];
    if (first) set((s) => withPreset(s, first));
    else updateSection(key, "enabled", true);
    setSelected(key);
  };

  /** A preset dropped on the dock: add (or move) its layer to that slot. */
  const dropPreset = (presetId: string, laneIndex: number) => {
    setPresetDragging(false);
    const preset = PRESETS_BY_ID[presetId];
    if (!preset || isLocked(preset.section)) return;
    const key = preset.section;
    set((s) => {
      const lane = [...s.order].reverse(); // bottom first, like the dock
      const from = lane.indexOf(key);
      const at = from >= 0 && laneIndex > from ? laneIndex - 1 : laneIndex;
      const next = withPreset(s, preset);
      const rest = lane.filter((k) => k !== key);
      rest.splice(Math.min(at, rest.length), 0, key);
      return { ...next, order: rest.reverse() };
    });
    setSelected(key);
    notify(`${SCHEMA_BY_KEY[key].label}: ${preset.name} added`);
  };

  const shuffleLayer = (key: SectionKey) => {
    if (isLocked(key)) return;
    const schema = SCHEMA_BY_KEY[key];
    set((s) => {
      const next: SectionState = { ...s.sections[key], preset: null };
      for (const c of schema.controls) {
        if (c.type === "slider") {
          const d = Number(schema.defaults[c.key] ?? (c.min + c.max) / 2);
          const r = c.min + Math.random() * (c.max - c.min);
          // Lean toward the default so results stay usable.
          const v = d + (r - d) * 0.7;
          next[c.key] = Math.min(c.max, Math.max(c.min, Math.round(v / c.step) * c.step));
        } else if (c.type === "select") next[c.key] = pick(c.options);
        else if (c.type === "toggle") next[c.key] = Math.random() < 0.5;
        else if (c.type === "color") next[c.key] = randomHex();
        else if (c.type === "colors") next[c.key] = [...pick(PALETTES).colors];
        else if (c.type === "curves") next[c.key] = randomCurves();
      }
      return { ...s, seed: Math.round(Math.random() * 1000) / 10, sections: { ...s.sections, [key]: next } };
    });
  };

  const resetLayer = (key: SectionKey) => {
    if (isLocked(key)) return;
    const schema = SCHEMA_BY_KEY[key];
    set((s) => ({
      ...s,
      sections: {
        ...s.sections,
        [key]: {
          ...s.sections[key],
          ...structuredClone(schema.defaults),
          preset: null,
          layerOpacity: 1,
          layerBlend: "normal",
          ...motionDefaults(),
        },
      },
    }));
    notify(`${schema.label} reset`);
  };

  // ---- whole design
  const randomize = () => {
    let next = initialState();
    next.seed = Math.round(Math.random() * 1000) / 10;
    for (const key of Object.keys(next.sections) as SectionKey[]) {
      next.sections[key] = { ...next.sections[key], enabled: false, preset: null };
    }
    next.order = [];
    // A gradient is the color source, so it always starts the stack, but its
    // palette, type and sliders vary so two rolls rarely share a base.
    next = withVariation(withPreset(next, pick(groupFor("gradient")!.presets)), "gradient", 0.35);
    if (Math.random() < 0.5) next.sections.gradient.colors = [...pick(PALETTES).colors];
    // 1–3 distinct effects (shuffled, so no effect is picked twice), each a
    // random preset nudged off its stored values.
    const others = shuffle(GROUPS.filter((g) => !FIXED_SECTIONS.has(g.section)));
    const count = 1 + Math.floor(Math.random() * 3);
    for (const group of others.slice(0, count)) {
      next = withVariation(withPreset(next, pick(group.presets)), group.section, 0.2);
    }
    // Grain is a finishing touch now and then, not on every roll.
    if (Math.random() < 0.3) next = withPreset(next, pick(groupFor("grain")!.presets));
    // An uploaded photo survives: keep it as the base and let the new
    // gradient blend over it instead of covering it.
    const current = stateRef.current;
    if (image && current.order.includes("image")) {
      next.sections.image = { ...current.sections.image };
      next.sections.gradient = { ...next.sections.gradient, layerBlend: "overlay", layerOpacity: 0.85 };
      next.order = [...next.order.filter((k) => k !== "image"), "image"];
    }
    set(next);
    setSelected(next.order[1] ?? next.order[0]);
  };

  const handleSave = async () => {
    try {
      const ratio = ASPECTS[aspect] ?? sizeRef.current.width / sizeRef.current.height;
      const width = Math.round(ratio >= 1 ? 240 : 240 * ratio);
      const height = Math.round(ratio >= 1 ? 240 / ratio : 240);
      const canvas = await renderStill(state, width, height, image, timeRef.current);
      const thumb = canvas.toDataURL("image/jpeg", 0.85);
      const next = [{ id: crypto.randomUUID(), createdAt: Date.now(), thumb, state }, ...saved];
      if (!storeSaved(next)) return notify("Storage is full — delete a saved design first");
      setSaved(next);
      notify("Saved to your library");
    } catch {
      notify("Save failed");
    }
  };

  const handleShare = async () => {
    const design = encodeShare(state);
    const longUrl = `${window.location.origin}${window.location.pathname}#${design}`;
    window.history.replaceState(null, "", longUrl);
    // Ask the server for a short /s/<code> link; fall back to the design-in-URL link.
    let url = longUrl;
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design }),
      });
      if (res.ok) url = `${window.location.origin}${(await res.json()).path}`;
    } catch {
      // Offline or the link service is down: the long link still works.
    }
    try {
      await navigator.clipboard.writeText(url);
      notify(image ? "Link copied (uploaded photos aren't included)" : "Link copied");
      track("share");
    } catch {
      notify(`Copy this link: ${url.replace(/^https?:\/\//, "")}`);
    }
  };

  // Someone opened a short link that doesn't exist (or the service was down),
  // or came back from signing in to export: reopen the export panel.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const missing = params.get("link") === "missing";
    const exporting = params.get("export") === "1";
    if (!missing && !exporting) return;
    if (missing) notify("That link doesn't exist anymore");
    if (exporting) {
      setExportOpen(true);
      setSheet("export");
    }
    params.delete("link");
    params.delete("export");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`,
    );
  }, [notify]);

  const handlePublish = () => {
    if (!user) return notify("Sign in with Google (bottom left) to publish");
    if (!profile) return notify("Loading your profile, try again in a moment");
    setPublishOpen(true);
  };

  const deleteSaved = (id: string) => {
    const next = saved.filter((d) => d.id !== id);
    storeSaved(next);
    setSaved(next);
  };

  // ---- keyboard
  const actions = useRef({ randomize, deleteLayer, clearLayers, flipFlag, zoomImage, resetImageView, photoOnStage });
  actions.current = { randomize, deleteLayer, clearLayers, flipFlag, zoomImage, resetImageView, photoOnStage };
  const { undo, redo } = history;
  useEffect(() => {
    const typing = (t: EventTarget | null) =>
      !!(t as HTMLElement)?.closest?.("input, select, textarea, [contenteditable]");
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const sel = selectedRef.current;
      const order = [...stateRef.current.order].reverse();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        redo();
      } else if (mod) {
        return;
      } else if (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON") {
        e.preventDefault();
        setPlaying((v) => !v);
      } else if (key === "r") actions.current.randomize();
      else if (key === "f") setZen((v) => !v);
      else if (key === "e") setExportOpen((v) => !v);
      else if (key === "c" && !e.repeat) setCompare(true);
      else if (e.key === "?") setShortcutsOpen((v) => !v);
      else if (e.key === "Escape") {
        setShortcutsOpen(false);
        setZen(false);
        setExportOpen(false);
      } else if ((e.key === "Delete" || e.key === "Backspace") && e.shiftKey) {
        e.preventDefault();
        actions.current.clearLayers();
      } else if ((e.key === "Delete" || e.key === "Backspace") && sel) actions.current.deleteLayer(sel);
      else if (key === "h" && sel) actions.current.flipFlag(sel, "enabled");
      else if ((e.key === "+" || e.key === "=") && actions.current.photoOnStage) actions.current.zoomImage(1.2);
      else if ((e.key === "-" || e.key === "_") && actions.current.photoOnStage) actions.current.zoomImage(1 / 1.2);
      else if (e.key === "0" && actions.current.photoOnStage) actions.current.resetImageView();
      else if ((e.key === "[" || e.key === "]") && order.length) {
        const i = sel ? order.indexOf(sel) : -1;
        const next = e.key === "]" ? Math.min(order.length - 1, i + 1) : Math.max(0, i - 1);
        setSelected(order[next]);
      }
    };
    const onUp = (e: KeyboardEvent) => e.key.toLowerCase() === "c" && setCompare(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [undo, redo]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Compare shows only the source layers, i.e. the design before any effects.
  const shown: StudioState = compare
    ? { ...state, order: state.order.filter((k) => k === "gradient" || k === "image") }
    : state;
  const insets = zen ? ZEN_INSETS : INSETS;
  const panelMotion = "transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]";

  const libraryEl = (
    <Library
      state={state}
      onToggle={togglePreset}
      saved={saved}
      onLoadSaved={(d) => {
        set(d.state);
        setSelected(d.state.order[0] ?? null);
        notify("Loaded saved design");
      }}
      onDeleteSaved={deleteSaved}
      onLoadLook={(look) => {
        const next = stateForLook(look);
        set(next);
        setSelected(next.order[0] ?? null);
        notify(`Loaded “${look.name}”`);
      }}
      imageUrl={image?.src ?? null}
      onPickImage={() => fileRef.current?.click()}
      onDropImage={loadImageFile}
      onDragPreset={setPresetDragging}
    />
  );
  const exportEl = (
    <ExportPanel
      state={state}
      image={image}
      aspect={aspect}
      onAspect={setAspect}
      previewSize={previewSize}
      timeRef={timeRef}
      speed={speed}
      signedIn={user ? true : session.isPending ? null : false}
      onClose={() => {
        setExportOpen(false);
        setSheet(null);
      }}
      notify={notify}
    />
  );
  const inspectorEl = (
    <Inspector
      notify={notify}
      state={state}
      selected={selected}
      playing={playing}
      imageUrl={image?.src ?? null}
      onChange={updateSection}
      onShuffle={shuffleLayer}
      onReset={resetLayer}
      onToggleVisible={(k) => flipFlag(k, "enabled")}
      onToggleLock={(k) => flipFlag(k, "locked")}
      onToggleAnimated={toggleAnimated}
      onDelete={deleteLayer}
      onPickImage={() => fileRef.current?.click()}
      onRemoveImage={removeImage}
      onZoomImage={(f) => zoomImage(f)}
      onResetImageView={resetImageView}
      onBrowse={() =>
        layout === "mobile"
          ? setSheet("effects")
          : document.querySelector<HTMLInputElement>('input[aria-label="Search effects"]')?.focus()
      }
    />
  );
  const dockEl = (
    <LayerDock
      state={state}
      time={timeRef.current}
      selected={selected}
      imageUrl={image?.src ?? null}
      onSelect={(k) => {
        setSelected(k);
        setExportOpen(false);
        if (layout === "mobile") setSheet("edit");
      }}
      onReorder={(order) => set((s) => ({ ...s, order }))}
      onToggleVisible={(k) => flipFlag(k, "enabled")}
      onToggleLock={(k) => flipFlag(k, "locked")}
      onToggleAnimated={toggleAnimated}
      onShuffle={shuffleLayer}
      onReset={resetLayer}
      onDelete={deleteLayer}
      onAdd={addLayerFromMenu}
      onDropPreset={dropPreset}
      presetDragging={presetDragging}
    />
  );
  const stageEl = (style: CSSProperties) => (
    <Stage
      state={shown}
      image={image}
      aspect={aspect}
      playing={playing}
      speed={speed}
      timeRef={timeRef}
      sizeRef={sizeRef}
      onDropImage={loadImageFile}
      onResize={setPreviewSize}
      panZoom={panZoom}
      style={style}
    >
      {zoomHint > 0 && (
        <span className="pointer-events-none absolute right-5 top-5 rounded-full bg-ink/75 px-3 py-1.5 font-outfit text-[12.5px] tabular-nums text-bone backdrop-blur">
          {Math.round((Number(state.sections.image.scale) || 1) * 100)}%
        </span>
      )}
      {compare && (
        <span className="anim-pop pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-full bg-ink/75 px-3.5 py-1.5 text-[12.5px] text-bone backdrop-blur">
          Original · release to return
        </span>
      )}
    </Stage>
  );
  const toastEl = (bottom: number) =>
    toast && (
      <div
        key={toast.n}
        role="status"
        className="anim-pop glass-panel pointer-events-none absolute left-1/2 z-50 max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-full px-4 py-2 text-center text-[13px] text-bone"
        style={{ bottom }}
      >
        {toast.msg}
      </div>
    );
  const fileInputEl = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) loadImageFile(file);
        e.target.value = "";
      }}
    />
  );

  // Until we know the screen size, render nothing rather than flash the wrong layout.
  if (layout === null) return <div className="h-dvh bg-ink" suppressHydrationWarning />;

  if (layout === "mobile") {
    return (
      <MobileStudio
        stage={stageEl}
        library={libraryEl}
        inspector={inspectorEl}
        exportPanel={exportEl}
        dock={dockEl}
        sheet={sheet}
        onSheet={setSheet}
        playing={playing}
        onTogglePlay={() => setPlaying((v) => !v)}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={history.undo}
        onRedo={history.redo}
        onRandomize={randomize}
        onShare={handleShare}
        help={<WhatsNewDock news={news} compact />}
        extras={
          <>
            {fileInputEl}
            {toastEl(sheet ? 76 : 158)}
            <WhatsNew news={news} />
          </>
        }
      />
    );
  }

  return (
    <div className="relative h-dvh min-w-[1100px] overflow-hidden bg-ink text-bone">
      {/* Soft ember glow behind the stage */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-[70vh] w-[70vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember/[0.06] blur-[120px]"
      />

      {stageEl(insets)}

      <div className={`${panelMotion} ${zen ? "pointer-events-none -translate-y-24 opacity-0" : ""}`}>
        <CommandBar
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          onRandomize={randomize}
          playing={playing}
          onTogglePlay={() => setPlaying((v) => !v)}
          speed={speed}
          onSpeed={setSpeed}
          aspect={aspect}
          onAspect={setAspect}
          onCompare={setCompare}
          onZen={() => setZen(true)}
          onShortcuts={() => setShortcutsOpen(true)}
          onShare={handleShare}
          onSave={handleSave}
          onPublish={handlePublish}
          exportOpen={exportOpen}
          onExport={() => setExportOpen((v) => !v)}
          help={<WhatsNewDock news={news} />}
        />
      </div>

      <aside
        aria-label="Library"
        className={`glass-panel absolute bottom-[76px] left-4 top-[84px] z-20 w-[288px] overflow-hidden rounded-[24px] ${panelMotion} ${
          zen ? "pointer-events-none -translate-x-[110%] opacity-0" : ""
        }`}
      >
        {libraryEl}
      </aside>

      <div
        className={`absolute bottom-4 left-4 z-30 h-[52px] w-[288px] ${panelMotion} ${
          zen ? "pointer-events-none -translate-x-[110%] opacity-0" : ""
        }`}
      >
        <AccountBar />
      </div>

      <aside
        aria-label={exportOpen ? "Export" : "Inspector"}
        className={`glass-panel absolute bottom-4 right-4 top-[84px] z-20 w-[312px] overflow-hidden rounded-[24px] ${panelMotion} ${
          zen ? "pointer-events-none translate-x-[110%] opacity-0" : ""
        }`}
      >
        {exportOpen ? (
          <div key="export" className="anim-rise h-full">
            {exportEl}
          </div>
        ) : (
          inspectorEl
        )}
      </aside>

      <div
        className={`absolute bottom-4 left-[320px] right-[344px] z-20 flex justify-center ${panelMotion} ${
          zen ? "pointer-events-none translate-y-32 opacity-0" : ""
        }`}
      >
        {dockEl}
      </div>

      {zen && (
        <button
          type="button"
          onClick={() => setZen(false)}
          className="anim-pop glass-panel press absolute bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-full px-4 py-2 text-[12.5px] text-bone/80 hover:text-bone"
        >
          Zen mode · press F or click to exit
        </button>
      )}

      {shortcutsOpen && <Shortcuts onClose={() => setShortcutsOpen(false)} />}

      <WhatsNew news={news} />

      {publishOpen && profile && (
        <PublishDialog
          state={state}
          time={timeRef.current}
          username={profile.username}
          onClose={() => setPublishOpen(false)}
        />
      )}

      {fileInputEl}

      {toastEl(112)}
    </div>
  );
}
