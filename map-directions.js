import { searchTool } from "./map-searchTool.js";
import { floorBounds, detectFinalFloor } from "./map-floor.js";

// Path pieces drawn by ./map-Engine.js createLine(), in SVG units.
let segments = [];
let steps = [], index = 0, panel, marker;

export const recordSegment = (x1, y1, x2, y2, id) =>
  segments.push({ a: [x1, y1], b: [x2, y2], id });

export const clearDirections = () => {
  segments = [];
  panel?.remove();
  marker?.remove();
  panel = marker = null;
  window.speechSynthesis?.cancel();
};

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const nameOf = (id) => searchTool[id]?.name || "your room";

// Centre of a room, expressed in the same coordinates as the path lines.
const centre = (id, space) => {
  const el = document.getElementById(String(id));
  if (!el || !space) return null;
  const r = (el.querySelector("rect, path") || el).getBoundingClientRect();
  const p = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2)
    .matrixTransform(space.getScreenCTM().inverse());
  return [p.x, p.y];
};

// Join the pieces into one walking line, beginning at the start room.
const toPolyline = (from) => {
  const left = segments.filter((s) => dist(s.a, s.b) > 1);
  const line = [];
  let here = from;
  while (left.length) {
    let best = 0, flip = false, d = Infinity;
    left.forEach((s, i) => {
      if (dist(here, s.a) < d) { d = dist(here, s.a); best = i; flip = false; }
      if (dist(here, s.b) < d) { d = dist(here, s.b); best = i; flip = true; }
    });
    const [s] = left.splice(best, 1);
    const [a, b] = flip ? [s.b, s.a] : [s.a, s.b];
    if (!line.length) line.push(a);
    line.push(b);
    here = b;
  }
  return line;
};

// Positive angle means a right turn, because SVG's y axis points down.
const angle = (a, b, c) => {
  const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
  return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 / Math.PI;
};

const turnWords = (deg) => {
  const side = deg > 0 ? "right" : "left";
  const size = Math.abs(deg);
  if (size > 150) return "Turn back";
  if (size < 55) return `Bear ${side}`;
  return `Turn ${side}`;
};

const landmark = (point, mapNo, space, skip) => {
  const bounds = floorBounds(mapNo);
  let best = null, d = Infinity;
  if (!bounds) return null;
  for (let i = bounds.first; i <= bounds.last; i++) {
    if (skip.includes(String(i)) || !searchTool[i]?.name) continue;
    const c = centre(i, space);
    if (c && dist(c, point) < d) { d = dist(c, point); best = searchTool[i].name; }
  }
  return best;
};

const build = ({ start, end, finalEnd, mapNo, mode }) => {
  const space = document.getElementById(segments[0]?.id)?.parentNode;
  const from = centre(start, space);
  if (!from) return [];
  const raw = toPolyline(from);
  if (raw.length < 2) return [];

  // Drop bends too small to count as a turn.
  const line = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++)
    if (Math.abs(angle(line.at(-1), raw[i], raw[i + 1])) > 30) line.push(raw[i]);
  line.push(raw.at(-1));

  const out = [{ text: `Start at ${nameOf(start)} and follow the blue line`, at: line[0] }];
  for (let i = 1; i < line.length - 1; i++) {
    const near = landmark(line[i], mapNo, space, [String(start), String(end)]);
    const words = turnWords(angle(line[i - 1], line[i], line[i + 1]));
    out.push({ text: near ? `${words} near ${near}` : words, at: line[i] });
  }

  const last = line.at(-1);
  const to = centre(end, space);
  let side = "ahead";
  if (to && dist(last, to) > 1) {
    const deg = angle(line.at(-2), last, to);
    if (Math.abs(deg) > 30 && Math.abs(deg) < 150) side = deg > 0 ? "on your right" : "on your left";
  }

  if (String(end) !== String(finalEnd)) {
    const floor = detectFinalFloor(finalEnd)[0];
    const by = mode === "L" ? "lift" : "stairs";
    const where = floor === "Back" ? "Go to the backyard through" : `Take the ${by} to the ${floor.toLowerCase()} floor at`;
    out.push({ text: `${where} ${nameOf(end)}, ${side}. Then tap the floor alert to continue`, at: last });
  } else {
    out.push({ text: `${nameOf(end)} is ${side}. You have arrived`, at: last });
  }
  out.space = space;
  return out;
};

const speak = (text) => {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
};

const show = (i, aloud) => {
  index = Math.max(0, Math.min(i, steps.length - 1));
  const step = steps[index];
  panel.querySelector("p").textContent = step.text;
  panel.querySelector("small").textContent = `Step ${index + 1} of ${steps.length}`;
  panel.querySelector("[data-prev]").disabled = index === 0;
  panel.querySelector("[data-next]").disabled = index === steps.length - 1;
  marker.setAttribute("cx", step.at[0]);
  marker.setAttribute("cy", step.at[1]);
  if (aloud) speak(step.text);
};

export const showDirections = (route) => {
  steps = build(route);
  if (!steps.length) return;

  marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  const box = steps.space.ownerSVGElement || steps.space;
  marker.setAttribute("r", (box.viewBox.baseVal.width || 500) / 90);
  marker.setAttribute("style", "fill:#ff5a36;stroke:#fff;stroke-width:1;pointer-events:none");
  steps.space.appendChild(marker);

  panel = document.createElement("section");
  panel.id = "directions";
  panel.setAttribute("aria-label", "Step by step directions");
  panel.innerHTML = `<style>
    #directions{position:relative;max-width:440px;margin:8px auto;z-index:5;background:#0c2340;color:#fff;border-radius:14px;padding:12px;font:15px/1.4 system-ui,sans-serif}
    #directions p{margin:2px 0 10px;font-size:18px;font-weight:600}
    #directions div{display:flex;gap:8px}
    #directions button{flex:1;min-height:44px;border:0;border-radius:8px;background:#fff;color:#0c2340;font:inherit}
    #directions button:disabled{opacity:.4}
  </style><small></small><p aria-live="polite"></p><div>
    <button data-prev>Back</button><button data-say>Speak</button><button data-next>Next step</button><button data-close>Close</button></div>`;
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-prev")) show(index - 1, true);
    if (b.hasAttribute("data-next")) show(index + 1, true);
    if (b.hasAttribute("data-say")) speak(steps[index].text);
    if (b.hasAttribute("data-close")) { panel.remove(); marker.remove(); }
  });
  if (!window.speechSynthesis) panel.querySelector("[data-say]").remove();
  const map = document.getElementById("removal");
  map ? map.before(panel) : document.body.appendChild(panel);
  show(0);
};
