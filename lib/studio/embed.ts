import { drawList, layerMix, layerTime, toUniforms } from "./renderer";
import { SCHEMA_BY_KEY, SECTION_KEYS, type SectionKey, type StudioState } from "./schema";
import { LAYER_SHADERS, VERTEX_SHADER } from "./shader";
import { MOTION_JS, motionOf, packMotion } from "./motion";

/** Drops comments, indentation and blank lines; GLSL needs the newlines after directives. */
function minifyGlsl(src: string) {
  return src
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter(Boolean)
    .join("\n");
}

/** Visible layers bottom first; `frozen` is set for layers that don't animate. */
export type Look = {
  uniforms: Record<string, number | number[]>;
  time: number;
  /** `m`: packed motion (see motion.ts), `tp`: tempo of the effect's own animation. */
  layers: { key: SectionKey; frozen?: number; o: number; b: number; m?: number[]; tp?: number }[];
};

export function lookFor(state: StudioState, time: number): Look {
  const uniforms = toUniforms(state, false);
  // Round so the pasted look stays short.
  for (const [k, v] of Object.entries(uniforms)) {
    uniforms[k] = Array.isArray(v) ? v.map((n) => +n.toFixed(4)) : +v.toFixed(4);
  }
  const layers = drawList(state, false).map((key) => {
    const { opacity, blend } = layerMix(state, key);
    const motion = motionOf(state.sections[key]);
    const packed = packMotion(motion, Boolean(SCHEMA_BY_KEY[key].cells));
    const mix = {
      o: +opacity.toFixed(3),
      b: blend,
      ...(packed ? { m: packed } : {}),
      ...(motion.tempo !== 1 ? { tp: +motion.tempo.toFixed(3) } : {}),
    };
    return state.sections[key].animated
      ? { key, ...mix }
      : { key, ...mix, frozen: +layerTime(state, key, time).toFixed(3) };
  });
  return { uniforms, time: +time.toFixed(3), layers };
}

const shadersFor = (keys: readonly SectionKey[]) =>
  JSON.stringify({
    vs: minifyGlsl(VERTEX_SHADER),
    fx: Object.fromEntries(keys.map((k) => [k, minifyGlsl(LAYER_SHADERS[k])])),
  });

/**
 * Framework-free runtime shared by every embed. `mountImaginry(canvas, look, opts)`
 * draws the look's layers into the canvas and returns a cleanup function.
 *
 * Built to sit behind a page without costing it: it stops drawing while the
 * canvas is off screen or the tab is hidden, shows one still frame when the
 * visitor asks for reduced motion, can cap its frame rate (`opts.fps`), and
 * paints `opts.fallback` (a CSS colour) where WebGL isn't available.
 */
const RUNTIME = `${MOTION_JS}
function mountImaginry(canvas, look, opts) {
  opts = opts || {};
  var S = SHADERS;
  var gl = canvas.getContext("webgl2", { antialias: false, depth: false, premultipliedAlpha: false, powerPreference: "low-power" });
  if (!gl) { canvas.style.background = opts.fallback || "#0a0a0a"; return function () {}; }
  function program(fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, S.vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    });
    gl.bindAttribLocation(p, 0, "aPos");
    gl.linkProgram(p);
    return p;
  }
  var layers = look.layers.filter(function (l) { return S.fx[l.key]; }).map(function (l) {
    return { p: program(S.fx[l.key]), frozen: l.frozen, o: l.o == null ? 1 : l.o, b: l.b || 0, m: l.m, tp: l.tp == null ? 1 : l.tp };
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  function texture(wrap) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }
  var base = texture(gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 10, 10, 255]));
  var targets = [0, 1].map(function () { return { tex: texture(gl.MIRRORED_REPEAT), fbo: gl.createFramebuffer() }; });
  var size = [0, 0];
  function uniforms(p, u) {
    for (var k in u) {
      var l = gl.getUniformLocation(p, k), v = u[k];
      if (!l) continue;
      if (typeof v === "number") gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2fv(l, v);
      else gl.uniform3fv(l, v);
    }
  }
  var start = performance.now(), raf = 0, speed = opts.speed == null ? 1 : opts.speed;
  var calm = opts.reducedMotion !== false && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var animate = opts.animate !== false && !calm;
  var frameMs = opts.fps > 0 ? 1000 / opts.fps : 0, lastFrame = 0, visible = true, paused = 0;
  function tick(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    raf = requestAnimationFrame(tick);
    if (frameMs && now - lastFrame < frameMs - 1) return;
    lastFrame = now;
    draw(now);
  }
  function resume() {
    if (!animate || raf || !visible || document.hidden) return;
    // Pick up where it stopped rather than jumping ahead by the time away.
    if (paused) { start += performance.now() - paused; paused = 0; }
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!paused) paused = performance.now();
  }
  function draw(now) {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (size[0] !== w || size[1] !== h) {
      targets.forEach(function (t) {
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      });
      size = [w, h];
    }
    var time = look.time + (animate ? ((now - start) / 1000) * speed : 0);
    gl.viewport(0, 0, w, h);
    layers.forEach(function (layer, i) {
      var last = i === layers.length - 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : targets[i % 2].fbo);
      gl.useProgram(layer.p);
      var t = layer.frozen == null ? time : layer.frozen, mv = motionAt(layer.m, t);
      uniforms(layer.p, Object.assign({}, look.uniforms, {
        uRes: [w, h], uDetail: 1, uPixel: 1, uImgSize: [1, 1], uTime: t * layer.tp,
        uMoveOff: mv.off, uMoveRot: mv.rot, uMoveZoom: mv.zoom || 0, uWander: mv.wander, uCellWander: mv.cell, uLayerOpacity: layer.o, uLayerBlend: layer.b
      }));
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, i === 0 ? base : targets[(i - 1) % 2].tex);
      gl.uniform1i(gl.getUniformLocation(layer.p, "uInput"), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }
  // A still look (or a paused one) redraws only when its box changes size.
  var ro = new ResizeObserver(function () { if (!raf) draw(paused || performance.now()); });
  ro.observe(canvas);
  var io = typeof IntersectionObserver === "function" ? new IntersectionObserver(function (e) {
    visible = e[e.length - 1].isIntersecting;
    if (visible) resume(); else pause();
  }, { rootMargin: "100px" }) : null;
  if (io) io.observe(canvas);
  function onVisibility() { if (document.hidden) pause(); else resume(); }
  document.addEventListener("visibilitychange", onVisibility);
  if (animate) raf = requestAnimationFrame(tick); else requestAnimationFrame(function (now) { draw(now); });
  return function () {
    if (raf) cancelAnimationFrame(raf);
    ro.disconnect();
    if (io) io.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}`;

/** Inlines only the layer shaders the embed needs. */
const runtime = (keys: readonly SectionKey[]) =>
  RUNTIME.replace("var S = SHADERS;", () => `var S = ${shadersFor(keys)};`);

const used = (look: Look) => look.layers.map((l) => l.key);

/** A CSS colour for browsers without WebGL: the look's first colour, else near-black. */
function fallbackOf(look: Look) {
  for (const v of Object.values(look.uniforms)) {
    if (Array.isArray(v) && v.length === 3 && v.every((n) => n >= 0 && n <= 1)) {
      return `#${v.map((n) => Math.round(n * 255).toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return "#0a0a0a";
}

export function htmlEmbed(look: Look, animate: boolean) {
  return `<!-- Imaginry look. Size the canvas with CSS; it fills its box. -->
<canvas id="imaginry" style="display:block;width:100%;height:100%"></canvas>
<script>
${runtime(used(look))}
// fps: cap the frame rate (0 = display rate). It pauses off screen and shows a still frame for reduced motion.
mountImaginry(document.getElementById("imaginry"), ${JSON.stringify(look)}, { animate: ${animate}, speed: 1, fps: 0, fallback: "${fallbackOf(look)}" });
</script>
`;
}

export function reactEmbed(look: Look, animate: boolean) {
  return `"use client";
// @ts-nocheck
import { useEffect, useRef } from "react";

const LOOK = ${JSON.stringify(look)};

${runtime(used(look))}

/** fps caps the frame rate (0 = display rate). Pauses off screen; a still frame for reduced motion. */
export default function ImaginryLook({ className, style, animate = ${animate}, speed = 1, fps = 0, fallback = "${fallbackOf(look)}" }) {
  const ref = useRef(null);
  useEffect(() => mountImaginry(ref.current, LOOK, { animate, speed, fps, fallback }), [animate, speed, fps, fallback]);
  return <canvas ref={ref} className={className} style={{ display: "block", width: "100%", height: "100%", ...style }} />;
}
`;
}

/** The Framer component carries every layer shader, since any look can be pasted into it. */
export function framerComponent() {
  return `// @ts-nocheck
import { addPropertyControls, ControlType } from "framer";
import { useEffect, useRef } from "react";

${runtime(SECTION_KEYS)}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 */
export default function ImaginryLook({ look, animate, speed, fps, reducedMotion, style }) {
  const ref = useRef(null);
  useEffect(() => {
    let parsed;
    try { parsed = JSON.parse(look); } catch { return; }
    return mountImaginry(ref.current, parsed, { animate, speed, fps, reducedMotion });
  }, [look, animate, speed, fps, reducedMotion]);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", ...style }} />;
}

addPropertyControls(ImaginryLook, {
  look: { type: ControlType.String, title: "Look", displayTextArea: true, defaultValue: "" },
  animate: { type: ControlType.Boolean, title: "Animate", defaultValue: true },
  speed: { type: ControlType.Number, title: "Speed", min: 0, max: 4, step: 0.1, defaultValue: 1 },
  fps: { type: ControlType.Enum, title: "Frame rate", options: [0, 60, 30, 24], optionTitles: ["Display", "60", "30", "24"], defaultValue: 0 },
  reducedMotion: { type: ControlType.Boolean, title: "Reduced motion", enabledTitle: "Respect", disabledTitle: "Ignore", defaultValue: true },
});
`;
}

export function framerLook(look: Look) {
  return JSON.stringify(look);
}
