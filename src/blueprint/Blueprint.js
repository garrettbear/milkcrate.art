import React, { useEffect, useRef, useState } from "react";
import "./Blueprint.css";

const ISO = Math.asin(Math.tan(Math.PI / 6));
const VIEWS = [
  { fig: "FIG. 1", name: "Elevation", turn: 0, pitch: 0 },
  { fig: "FIG. 2", name: "Plan", turn: 0, pitch: Math.PI / 2 },
  { fig: "FIG. 3", name: "Isometric", turn: Math.PI / 4, pitch: ISO },
];
const PARTS = ["Rim", "Hand hold", "Lattice", "Corner post", "Foot", "Floor"];

const mod = (v, n) => ((v % n) + n) % n;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// Dimension lines and numbered leaders for the crate as it currently stands
function annotate(project, view, size, width) {
  const turned = ([x, y, z], k) => {
    // k quarter turns, so notes always land on the side facing the reader
    const a = (k * Math.PI) / 2;
    return [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
  };
  const facing = (k) => Math.cos(view.turn + (k * Math.PI) / 2);
  const sides = [0, 1, 2, 3].sort((a, b) => facing(b) - facing(a) || a - b);
  const at = (p, k) => project(turned(p, k), view);
  const sin = Math.sin(view.pitch);
  const cos = Math.cos(view.pitch);
  const gap = size < 420 ? 0.13 : 0.15;

  const dims = [];
  const addDim = (from, to, off, label) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length < size * 0.3) return;
    const a = [from[0] + off[0], from[1] + off[1]];
    const b = [to[0] + off[0], to[1] + off[1]];
    let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (angle >= 89.9) angle -= 180;
    if (angle < -90.1) angle += 180;
    dims.push({ from, to, a, b, angle, label, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] });
  };
  sides.slice(0, 2).forEach((k, i) => {
    if (i === 1 && facing(k) < 0.15 && sin < 0.9) return;
    const side = i === 1 && sin >= 0.9 ? sides.find((s) => mod(s - sides[0], 4) === 1) : k;
    const from = at([-0.5, 0, 0.5], side);
    const to = at([0.5, 0, 0.5], side);
    const out = at([0, -gap * cos, 0.5 + gap * sin], side);
    const base = at([0, 0, 0.5], side);
    addDim(from, to, [out[0] - base[0], out[1] - base[1]], "13 IN.");
  });
  const corners = [0, 1, 2, 3].map((k) => at([-0.5, 0, 0.5], k));
  const left = corners.reduce((m, c, k) => (c[0] < corners[m][0] - 0.5 ? k : m), 0);
  addDim(at([-0.5, 0.86, 0.5], left), corners[left], [-gap * size, 0], "11 IN.");

  // Anchors are given on one side of the crate, then placed on whichever side
  // is on the reader's left or right.
  const front = sides[0];
  const corner = facing(sides[1]) > 0.35;
  const [west, east] = corner
    ? sides.slice(0, 2).sort((a, b) => at([0, 0, 0.5], a)[0] - at([0, 0, 0.5], b)[0])
    : [front, front];
  const plan = sin > 0.85;
  const back = mod(front + 2, 4);
  let notes;
  if (plan) {
    notes = [
      { n: 1, p: at([-0.24, 0.85, 0.5], back), d: [0.12, -0.13] },
      { n: 4, p: at([-0.48, 0.5, 0.48], front), d: [-0.2, 0.03] },
      { n: 6, p: at([0.0868, 0.03, 0.0868], front), d: [-0.72, -0.22] },
    ];
  } else if (corner) {
    notes = [
      { n: 1, p: at([0.2, 0.855, 0.5], east), d: [0.1, -0.24] },
      { n: 2, p: at([-0.12, 0.717, 0.5], west), d: [-0.2, -0.42], bow: -0.22 },
      { n: 3, p: at([0.347, 0.4955, 0.5], east), d: [0.34, -0.1] },
      { n: 4, p: at([0.492, 0.36, 0.492], east), d: [0.19, 0.0] },
      { n: 5, p: at([0.3255, 0.09, 0.5], east), d: [0.34, -0.02] },
    ];
  } else {
    notes = [
      { n: 1, p: at([0.26, 0.852, 0.5], front), d: [0.1, -0.2] },
      { n: 2, p: at([-0.17, 0.72, 0.5], front), d: [-0.08, -0.31] },
      { n: 4, p: at([0.492, 0.62, 0.492], front), d: [0.18, -0.12] },
      { n: 3, p: at([0.347, 0.4955, 0.5], front), d: [0.33, -0.02] },
      { n: 5, p: at([0.3255, 0.09, 0.5], front), d: [0.35, 0.05] },
    ];
  }
  return {
    dims,
    notes: notes.map(({ n, p, d, bow = 0.22 }) => {
      const q = [Math.max(36, Math.min(width - 36, p[0] + d[0] * size)), p[1] + d[1] * size];
      const bend = [(p[0] + q[0]) / 2 + d[1] * size * bow, (p[1] + q[1]) / 2 - d[0] * size * bow];
      return { n, p, q, bend };
    }),
  };
}

export default function Blueprint() {
  const sheetRef = useRef(null);
  const goRef = useRef(() => {});
  const [notes, setNotes] = useState(null);
  const [settled, setSettled] = useState(false);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sheet = sheetRef.current;
    let stop = null;
    let gone = false;
    // The drawing code is large, so fetch it only as the sheet comes near
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        import("./drawing")
          .then(({ createDrawing }) => {
            if (!gone) stop = start(sheet, createDrawing(sheet));
          })
          .catch((error) => {
            console.warn(error);
            setFailed(true);
          });
      },
      { rootMargin: "900px 0px" }
    );
    near.observe(sheet);

    function start(sheet, drawing) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)");
      const view = { turn: 0, pitch: 0, reveal: still.matches ? 1 : 0 };
      let size = 1;
      let box = { width: 1, height: 1 };
      let move = null;
      let drag = null;
      let frame = 0;
      let last = 0;
      let onScreen = false;
      let quiet = 0;

      const settle = () => {
        setNotes({ ...annotate(drawing.project, view, size, box.width), ...box });
        setSettled(true);
      };
      const tick = (now) => {
        frame = 0;
        const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
        last = now;
        if (view.reveal < 1) view.reveal = Math.min(1, view.reveal + dt / 2.4);
        if (move) {
          move.t = Math.min(1, move.t + dt / move.time);
          const e = ease(move.t);
          view.turn = move.from.turn + (move.to.turn - move.from.turn) * e;
          view.pitch = move.from.pitch + (move.to.pitch - move.from.pitch) * e;
          if (move.t === 1) move = null;
        }
        drawing.render(view);
        if (move || drag || view.reveal < 1) schedule();
        else {
          last = 0;
          clearTimeout(quiet);
          quiet = setTimeout(settle, 120);
        }
      };
      const schedule = () => {
        if (!frame && onScreen) frame = requestAnimationFrame(tick);
      };
      const unsettle = () => {
        clearTimeout(quiet);
        setSettled(false);
      };

      goRef.current = (index) => {
        const target = VIEWS[index];
        const quarter = Math.PI / 2; // the crate looks the same every quarter turn
        const turn = target.turn + Math.round((view.turn - target.turn) / quarter) * quarter;
        unsettle();
        setActive(index);
        view.reveal = 1;
        move = {
          from: { ...view },
          to: { turn, pitch: target.pitch },
          t: 0,
          time: still.matches ? 0.001 : 1.5,
        };
        schedule();
      };

      const layout = () => {
        const width = sheet.clientWidth;
        const height = sheet.clientHeight;
        if (!width || !height) return;
        const wide = width > 1080;
        size = wide ? Math.min(width * 0.36, height * 0.52) : Math.min(width * 0.46, height * (width < 740 ? 0.265 : 0.38));
        box = { width, height };
        drawing.resize({
          width,
          height,
          scale: size,
          x: width * 0.5,
          y: height * (wide ? 0.47 : 0.345),
        });
        drawing.render(view);
        if (view.reveal === 1 && !move && !drag) settle();
      };

      const down = (e) => {
        drag = { x: e.clientX, y: e.clientY };
        move = null;
        view.reveal = 1;
        drawing.canvas.setPointerCapture(e.pointerId);
      };
      const moved = (e) => {
        if (!drag) return;
        unsettle();
        setActive(-1);
        view.turn += (e.clientX - drag.x) * 0.0075;
        if (e.pointerType === "mouse") {
          const pitch = view.pitch + (e.clientY - drag.y) * 0.006;
          view.pitch = Math.max(0, Math.min(Math.PI / 2, pitch));
        }
        drag = { x: e.clientX, y: e.clientY };
        schedule();
      };
      const up = () => {
        drag = null;
        schedule();
      };
      const events = { pointerdown: down, pointermove: moved, pointerup: up, pointercancel: up };
      Object.entries(events).forEach(([name, fn]) => drawing.canvas.addEventListener(name, fn));

      const visibility = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry.isIntersecting;
          last = 0;
          schedule();
        },
        { threshold: 0.2 }
      );
      visibility.observe(sheet);
      const sizes = new ResizeObserver(layout);
      sizes.observe(sheet);

      return () => {
        cancelAnimationFrame(frame);
        clearTimeout(quiet);
        visibility.disconnect();
        sizes.disconnect();
        goRef.current = () => {};
        drawing.dispose();
      };
    }

    return () => {
      gone = true;
      near.disconnect();
      if (stop) stop();
    };
  }, []);

  const point = (p) => p.map((v) => v.toFixed(1)).join(" ");

  return (
    <section
      className={`blueprint ${failed ? "blueprint-flat" : ""}`}
      aria-label="Working drawing of the crate"
    >
      <div className="blueprint-sheet" ref={sheetRef}>
        {notes && (
          <svg
            className={`blueprint-notes ${settled ? "is-set" : ""}`}
            viewBox={`0 0 ${notes.width} ${notes.height}`}
            aria-hidden="true"
          >
            <defs>
              <marker id="bp-arrow" viewBox="0 0 12 6" refX="11.5" refY="3" markerWidth="12" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 .6 12 3 0 5.4z" />
              </marker>
              <filter id="bp-hand" x="-2%" y="-2%" width="104%" height="104%">
                <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="4" />
                <feDisplacementMap in="SourceGraphic" scale="1.7" />
              </filter>
            </defs>
            <g filter="url(#bp-hand)">
              {notes.dims.map((d) => (
                <g key={d.label + d.angle.toFixed(0)}>
                  <path className="thin" d={`M${point(d.from)}L${point(d.a)}M${point(d.to)}L${point(d.b)}`} />
                  <path markerStart="url(#bp-arrow)" markerEnd="url(#bp-arrow)" d={`M${point(d.a)}L${point(d.b)}`} />
                  <text className="dim" transform={`translate(${point(d.mid)}) rotate(${d.angle.toFixed(1)})`} dy="-7">
                    {d.label}
                  </text>
                </g>
              ))}
              {notes.notes.map(({ n, p, q, bend }) => (
                <g key={n}>
                  <path d={`M${point(p)}Q${point(bend)} ${point(q)}`} />
                  <circle cx={p[0]} cy={p[1]} r="1.8" />
                  <text className="no" x={q[0]} y={q[1]} dx={q[0] >= p[0] ? 9 : -9} dy={q[1] > p[1] ? 12 : 2}>
                    {n}
                  </text>
                </g>
              ))}
            </g>
          </svg>
        )}
        <div className="blueprint-frame" />
        <ol className="blueprint-key">
          {PARTS.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ol>
        <div className="blueprint-views" role="group" aria-label="Choose a view">
          {VIEWS.map((v, i) => (
            <button key={v.fig} aria-pressed={active === i} onClick={() => goRef.current(i)}>
              <b>{v.fig}</b>
              {v.name}
            </button>
          ))}
        </div>
        <div className="blueprint-title">
          <h2>The Clear Milk Crate</h2>
          <p>Object № 001</p>
          <p>Milkcrate.art</p>
          <p>Sheet 1 of 1</p>
          <p>Not to scale</p>
        </div>
      </div>
    </section>
  );
}
