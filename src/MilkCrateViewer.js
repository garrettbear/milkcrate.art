import React, { useEffect, useRef, useState } from "react";
import { createCrateScene } from "./crate/scene";
import { createPacer } from "./crate/pace";

const REST_ANGLE = 1.06;
const SPIN = 0.1; // radians per second
// Shown when the browser cannot draw the crate, washed so the headline reads
const FALLBACK =
  "linear-gradient(75deg, rgba(242, 239, 233, 0.9) 25%, rgba(242, 239, 233, 0) 70%), url(/photos/1.webp)";

const MilkCrateViewer = ({ tintColor = "#ffffff" }) => {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const drawRef = useRef(() => {});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    let scene;
    try {
      scene = createCrateScene(mount);
    } catch (error) {
      console.warn(error);
      setFailed(true);
      return undefined;
    }
    sceneRef.current = scene;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const view = { angle: REST_ANGLE, lift: 0 };
    let velocity = 0;
    let drag = null;
    let onScreen = true;
    let frame = 0;
    let last = 0;
    const pace = createPacer();

    const tick = (now) => {
      frame = 0;
      const gap = now - last;
      const dt = Math.min(gap / 1000, 0.05);
      const change = last ? pace(gap) : null;
      if (change === "lower") scene.lowerQuality();
      if (change === "restore") scene.raiseQuality();
      last = now;
      if (!drag) {
        velocity *= Math.exp(-dt * 2.6);
        view.angle += (velocity + (still.matches ? 0 : SPIN)) * dt;
      }
      scene.render(view);
      if (!still.matches || drag || Math.abs(velocity) > 0.01) schedule();
      else last = 0;
    };
    const schedule = () => {
      if (!frame && onScreen) frame = requestAnimationFrame(tick);
    };
    drawRef.current = schedule;

    const down = (e) => {
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      velocity = 0;
      scene.canvas.setPointerCapture(e.pointerId);
      schedule();
    };
    const move = (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x) * 0.0075;
      const dt = Math.max(e.timeStamp - drag.t, 8) / 1000;
      view.angle += dx;
      velocity = Math.max(-4, Math.min(4, velocity * 0.6 + (dx / dt) * 0.4));
      if (e.pointerType === "mouse") {
        view.lift = Math.max(-0.17, Math.min(0.3, view.lift + (e.clientY - drag.y) * 0.002));
      }
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const up = (e) => {
      if (e.type === "pointercancel" || (drag && e.timeStamp - drag.t > 120)) velocity = 0;
      drag = null;
    };
    scene.canvas.addEventListener("pointerdown", down);
    scene.canvas.addEventListener("pointermove", move);
    scene.canvas.addEventListener("pointerup", up);
    scene.canvas.addEventListener("pointercancel", up);

    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      last = 0;
      schedule();
    });
    visibility.observe(mount);
    const sizes = new ResizeObserver(() => {
      // Resizing wipes the canvas, so redraw before the browser paints
      scene.resize();
      scene.render(view);
    });
    sizes.observe(mount);

    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      sizes.disconnect();
      sceneRef.current = null;
      drawRef.current = () => {};
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    sceneRef.current.setTint(tintColor);
    drawRef.current();
  }, [tintColor]);

  return (
    <div
      ref={mountRef}
      className={`crate-stage${failed ? " crate-stage-photo" : ""}`}
      style={failed ? { backgroundImage: FALLBACK } : undefined}
      role="img"
      aria-label="Clear milk crate in a studio, turning slowly"
    />
  );
};

export default MilkCrateViewer;
