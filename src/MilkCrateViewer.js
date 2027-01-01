import React, { useEffect, useRef, useState } from "react";
import { createPlayer, COUNT, REST, TURNS } from "./crate/player";

const PER_PIXEL = 0.38; // degrees turned per pixel dragged
const TURN = 4.6; // seconds for the one quarter turn it makes on arrival

// Shown when the browser cannot draw the crate, shaded so the headline reads
const FALLBACK =
  "linear-gradient(75deg, rgba(20, 14, 9, 0.92) 25%, rgba(20, 14, 9, 0.25) 75%), url(/share.jpg)";

const MilkCrateViewer = ({ tintColor = "#ffffff" }) => {
  const mountRef = useRef(null);
  const playerRef = useRef(null);
  const drawRef = useRef(() => {});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    let frame = 0;
    let schedule = () => {};
    let player;
    try {
      player = createPlayer(mount, { onChange: () => schedule() });
    } catch (error) {
      console.warn(error);
      setFailed(true);
      return undefined;
    }
    playerRef.current = player;

    let angle = REST;
    let velocity = 0; // degrees per second
    let heading = 0;
    let drag = null;
    let arrival = null;
    let touched = false;
    let onScreen = true;
    let last = 0;
    // Every frame, those closest to the resting angle first
    const nearest = Array.from({ length: COUNT }, (_, i) => REST + (i % 2 ? 1 : -1) * Math.ceil(i / 2));

    const tick = (now) => {
      frame = 0;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      if (arrival) {
        arrival.t = Math.min(1, arrival.t + dt / TURN);
        angle = REST + COUNT * (0.5 - Math.cos(arrival.t * Math.PI) / 2);
        heading = 1;
        if (arrival.t === 1) arrival = null;
      } else if (!drag && velocity) {
        velocity *= Math.exp(-dt * 2.8);
        angle += velocity * dt;
        if (Math.abs(velocity) < 2) velocity = 0;
      }
      const moving = Boolean(arrival || drag || velocity);
      const fading = player.render(angle, heading, !moving, dt);
      if (arrival || velocity || fading) schedule();
      else last = 0;
    };
    schedule = () => {
      if (!frame && onScreen) frame = requestAnimationFrame(tick);
    };
    drawRef.current = schedule;

    const down = (e) => {
      drag = { x: e.clientX, t: e.timeStamp };
      velocity = 0;
      arrival = null;
      if (!touched) {
        touched = true;
        player.prepare(nearest).catch(() => {});
      }
      player.canvas.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (!drag) return;
      const turn = (e.clientX - drag.x) * PER_PIXEL;
      const dt = Math.max(e.timeStamp - drag.t, 8) / 1000;
      angle += turn;
      if (turn) heading = Math.sign(turn);
      velocity = Math.max(-220, Math.min(220, velocity * 0.6 + (turn / dt) * 0.4));
      drag = { x: e.clientX, t: e.timeStamp };
      schedule();
    };
    const up = (e) => {
      if (e.type === "pointercancel" || (drag && e.timeStamp - drag.t > 120)) velocity = 0;
      drag = null;
      schedule();
    };
    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
    if (TURNS) Object.entries(events).forEach(([type, fn]) => player.canvas.addEventListener(type, fn));

    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      last = 0;
      schedule();
    });
    visibility.observe(mount);
    const sizes = new ResizeObserver(() => {
      player.resize();
      // Resizing wipes the canvas, so redraw before the browser paints
      player.render(angle, 0, !(arrival || drag || velocity), 0);
      schedule();
    });
    sizes.observe(mount);

    // Once the still is up, fetch every frame and make one quarter turn. Phones
    // skip it, to spare their data; they fetch frames when the crate is touched.
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const thrifty = navigator.connection && navigator.connection.saveData;
    if (TURNS && !calm && !thrifty && window.innerWidth > 860) {
      const began = performance.now();
      player.still
        .then(() => player.prepare(nearest))
        .then(() => {
          const waited = performance.now() - began;
          if (touched || !onScreen || window.scrollY > 80 || waited > 9000) return;
          arrival = { t: 0 };
          schedule();
        })
        .catch(() => {});
    }

    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      sizes.disconnect();
      playerRef.current = null;
      drawRef.current = () => {};
      player.dispose();
    };
  }, []);

  useEffect(() => {
    if (!playerRef.current) return;
    playerRef.current.setTint(tintColor);
    drawRef.current();
  }, [tintColor]);

  return (
    <div
      ref={mountRef}
      className={`crate-stage${failed ? " crate-stage-photo" : ""}`}
      style={failed ? { backgroundImage: FALLBACK } : undefined}
      role="img"
      aria-label={`A clear glass milk crate on a studio floor, late sun falling through tall windows.${TURNS ? " Drag to turn it." : ""}`}
    />
  );
};

export default MilkCrateViewer;
