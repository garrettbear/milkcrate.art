import React, { useEffect, useRef, useState } from "react";
import MilkCrateViewer from "./MilkCrateViewer";
import Blueprint from "./blueprint/Blueprint";
import { TURNS } from "./crate/player";
import "./App.css";

const TINTS = [
  { name: "Whole", hex: "#ffffff" },
  { name: "Strawberry", hex: "#f3bccd" },
  { name: "Banana", hex: "#f2dfa7" },
  { name: "Matcha", hex: "#c7d6b4" },
  { name: "Blueberry", hex: "#bccbe3" },
  { name: "Oat", hex: "#e2d3bd" },
];

const SUPABASE_URL =
  process.env.REACT_APP_SUPABASE_URL || "https://aqccbuzftzvqxvwbyaxu.supabase.co";
// Publishable key — safe to expose; the table is insert-only under RLS.
const SUPABASE_KEY =
  process.env.REACT_APP_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_mmVJiXk2cABx7TxTcOpJag_cSwMyCS9";

// Reveal-on-scroll wrapper
function Reveal({ children, className = "", as: Tag = "div" }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            el.classList.add("is-visible");
            io.unobserve(el);
          }
        });
      },
      { threshold: 0.18 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${className}`}>
      {children}
    </Tag>
  );
}

function Nav() {
  return (
    <nav className="nav">
      <span className="nav-brand">MILKCRATE.ART</span>
      <span className="nav-no">OBJECT № 001</span>
      <a className="nav-cta" href="#waitlist">
        Waitlist
      </a>
    </nav>
  );
}

function Hero({ tint }) {
  return (
    <header className="hero">
      <MilkCrateViewer tintColor={tint} />
      <div className="hero-copy">
        <p className="eyebrow">MILKCRATE.ART — OBJECT № 001</p>
        <h1>
          The world&rsquo;s first
          <br />
          <em>clear</em> milk crate.
        </h1>
        <p className="hero-sub">
          Cast in a single pour of optical resin. An edition released in
          waves. It carries twelve-inch records, sixty-four oranges, or the
          weight of its own idea.
        </p>
        <a className="hero-link" href="#waitlist">
          Request a place on the waitlist&ensp;→
        </a>
      </div>
      {TURNS && <p className="hero-hint">drag to rotate</p>}
    </header>
  );
}

function Manifesto() {
  return (
    <section className="manifesto">
      <Reveal>
        <p>
          The milk crate is the most honest object ever produced —
          borrowed, stacked, sat on, flipped, milked, never owned. We cast it in
          glass-clear resin so that, at last, it could be <em>seen</em>.
        </p>
        <span className="rule" />
      </Reveal>
    </section>
  );
}

function Room({ src, alt, width, height, roman, title, note, tone }) {
  return (
    <figure className={`room ${tone || ""}`}>
      <Reveal>
        <img src={src} alt={alt} width={width} height={height} loading="lazy" />
        <figcaption className="placard">
          <span className="placard-roman">ROOM {roman}</span>
          <h2 className="placard-title">{title}</h2>
          <span className="placard-note">{note}</span>
        </figcaption>
      </Reveal>
    </figure>
  );
}

function Specs() {
  const rows = [
    ["OBJECT", "№ 001 — THE CRATE"],
    ["MATERIAL", "OPTICAL RESIN, SINGLE POUR"],
    ["DIMENSIONS", "13 × 13 × 11 IN"],
    ["TRANSPARENCY", "92% LIGHT TRANSMISSION"],
    ["LOAD", "40 LB / 12″ LP × 60"],
    ["STACKABLE", "INDEFINITELY"],
    ["EDITION", "RELEASED IN WAVES — WAVE I: 36"],
    ["UTILITY", "OPTIONAL"],
  ];
  return (
    <section className="specs">
      <Reveal className="specs-photo">
        <img src="/photos/1.webp" alt="Clear glass-like milk crate photographed in a grey studio" width="1254" height="1254" loading="lazy" />
        <p className="placard-note specs-caption">Object № 001, studio view. Unlit.</p>
      </Reveal>
      <Reveal className="specs-table" as="div">
        <h2 className="section-label">SPECIFICATION</h2>
        <dl>
          {rows.map(([k, v]) => (
            <div className="spec-row" key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}

function Tints({ tint, setTint }) {
  return (
    <section className="tints">
      <Reveal>
        <h2 className="section-label">THE TINTS</h2>
        <p className="tints-lede">
          Six pours. <em>Whole</em> — perfectly clear — opens Wave I. The
          flavored tints follow, one wave at a time.
        </p>
        <div className="tint-row" role="radiogroup" aria-label="Crate tint">
          {TINTS.map((t) => (
            <button
              key={t.name}
              className={`tint ${tint === t.hex ? "active" : ""}`}
              onClick={() => {
                setTint(t.hex);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              role="radio"
              aria-checked={tint === t.hex}
            >
              <span className="tint-chip" style={{ background: t.hex }} />
              <span className="tint-name">{t.name}</span>
            </button>
          ))}
        </div>
        <p className="tint-hint">Select a pour — the object above will take it.</p>
      </Reveal>
    </section>
  );
}

function Interlude() {
  return (
    <section className="interlude">
      <Reveal>
        <img src="/photos/4.webp" alt="Two hands flipping through vinyl records in a clear milk crate, golden afternoon light" width="1254" height="1254" loading="lazy" />
      </Reveal>
      <Reveal as="p" className="interlude-copy">
        It holds your records.
        <br />
        It holds its shape.
        <br />
        It holds its value.
      </Reveal>
    </section>
  );
}

function Waitlist() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState("idle");
  // Read after mounting: the page is also rendered ahead of time, without a browser
  useEffect(() => {
    if (localStorage.getItem("mc_waitlist")) setState("done");
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    setState("sending");
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/milkcrate_waitlist`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_KEY,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({ email, object: "№ 001", source: "milkcrate.art" }),
      });
      // 201 = joined; 409 = already in the queue — both are a place held
      if (res.ok || res.status === 409) {
        localStorage.setItem("mc_waitlist", email);
        setState("done");
      } else {
        setState("error");
      }
    } catch {
      setState("error");
    }
  };

  return (
    <section className="waitlist" id="waitlist">
      <Reveal>
        <p className="eyebrow light">ACQUISITION</p>
        <h2>
          You cannot buy it.
          <br />
          You can only <em>wait</em>.
        </h2>
        <p className="waitlist-sub">
          Object № 001 is released in waves. Places are offered in the order
          requests arrive. One crate per person.
        </p>
        {state === "done" ? (
          <p className="waitlist-done">
            REQUEST RECEIVED — YOU ARE IN THE QUEUE.
            <br />
            <span>We will write to you when a crate becomes available.</span>
          </p>
        ) : (
          <form className="waitlist-form" onSubmit={submit}>
            <input
              type="email"
              required
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="Email address"
            />
            <button type="submit" disabled={state === "sending"}>
              {state === "sending" ? "…" : "Request a place"}
            </button>
          </form>
        )}
        {state === "error" && (
          <p className="waitlist-error">
            THE QUEUE DID NOT ANSWER. TRY ONCE MORE.
          </p>
        )}
        <p className="waitlist-fine">
          No payment is taken. A place is not a promise. The wave decides.
        </p>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <span>MILKCRATE.ART © MMXXVII</span>
      <span>AN OBJECT OF NO UTILITY, PERFECTED.</span>
      <a href="#waitlist">WAITLIST</a>
    </footer>
  );
}

export default function App() {
  const [tint, setTint] = useState(TINTS[0].hex);
  return (
    <div className="page">
      <Nav />
      <main>
        <Hero tint={tint} />
        <Manifesto />
        <Room
          src="/photos/2.webp"
          width="1086"
          height="1448"
          alt="A monumental glowing clear milk crate in a vaulted room, visitors seated on the floor"
          roman="I"
          title="“Pasteurized Light”"
          note="Installation view. Optical resin, sodium light, silence. 2027."
          tone="dark"
        />
        <Blueprint />
        <Specs />
        <Room
          src="/photos/3.webp"
          width="1030"
          height="1527"
          alt="A wall of stacked translucent crates in pastel tints, lit by warehouse windows"
          roman="II"
          title="“Thirty-five Crates, One Wall”"
          note="The tints, stacked. Each pour catches the afternoon differently."
        />
        <Tints tint={tint} setTint={setTint} />
        <Interlude />
        <Room
          src="/photos/5.webp"
          width="1085"
          height="1450"
          alt="Rows of pastel translucent crates arranged on a gallery floor"
          roman="III"
          title="“Wave I, Awaiting Assignment”"
          note="Thirty-six crates on the gallery floor. Every one is spoken for before it is poured."
        />
        <Waitlist />
      </main>
      <Footer />
    </div>
  );
}
