import * as THREE from "three";

// Crate proportions, in units of crate width. Measured from the studio photo.
export const CRATE = { half: 0.5, height: 0.86 };

const CORNER = 0.066;
const INNER = CRATE.half - CORNER;
const RAILS = [0.014, 0.038, 0.14, 0.164, 0.606, 0.63, 0.712, 0.736, 0.826, 0.85];
const HANDLE = { x: 0.21, y: 0.671, r: 0.046 };
const RAIL_R = 0.0125;
const LATTICE_R = 0.0108;
const POST_R = 0.0145;
const GRID_R = 0.0095;

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Collects rods and joints. Every vertex carries the rod's axis and radius so
// the shader can trace light through the solid rod analytically. Joints are
// spheres, flagged by a zero axis.
class GlassBuilder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.axis = [];
    this.radius = [];
    this.grain = []; // per-rod seed, distance along the rod
    this.rods = 0;
    this.group = 0; // non-zero: the next rods belong to one fused shape
    this.index = [];
    this.segments = [];
  }

  tube(points, radius, sides = 16) {
    const base = this.position.length / 3;
    const tangents = points.map((p, i) => {
      const a = points[Math.max(i - 1, 0)];
      const b = points[Math.min(i + 1, points.length - 1)];
      return b.clone().sub(a).normalize();
    });
    const seed = this.group || 0.5 + ((this.rods++ * 0.6180339) % 0.5);
    let run = 0;
    let u = v3(0, 1, 0);
    if (Math.abs(tangents[0].y) > 0.9) u = v3(1, 0, 0);
    points.forEach((p, i) => {
      const t = tangents[i];
      if (i > 0) run += p.distanceTo(points[i - 1]);
      u.addScaledVector(t, -u.dot(t)).normalize();
      const w = t.clone().cross(u);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
        this.position.push(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius);
        this.normal.push(n.x, n.y, n.z);
        this.axis.push(t.x, t.y, t.z);
        this.radius.push(radius);
        this.grain.push(seed, run);
      }
      if (i > 0) {
        this.segments.push([points[i - 1], p, radius]);
        for (let s = 0; s < sides; s++) {
          const a = base + (i - 1) * (sides + 1) + s;
          const b = a + sides + 1;
          this.index.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    });
  }

  joint(center, radius, sides = 14, rings = 9) {
    const base = this.position.length / 3;
    for (let i = 0; i <= rings; i++) {
      const phi = (i / rings) * Math.PI;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = [Math.sin(phi) * Math.cos(a), Math.cos(phi), Math.sin(phi) * Math.sin(a)];
        this.position.push(
          center.x + n[0] * radius,
          center.y + n[1] * radius,
          center.z + n[2] * radius
        );
        this.normal.push(...n);
        this.axis.push(0, 0, 0);
        this.radius.push(radius);
        this.grain.push(this.group, 0);
        if (i > 0 && s > 0) {
          const b = base + i * (sides + 1) + s;
          const t = b - sides - 1;
          this.index.push(t - 1, t, b - 1, b - 1, t, b);
        }
      }
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("grain", new THREE.Float32BufferAttribute(this.grain, 2));
    g.setAttribute("axis", new THREE.Float32BufferAttribute(this.axis, 3));
    g.setAttribute("rodRadius", new THREE.Float32BufferAttribute(this.radius, 1));
    g.setIndex(this.index);
    return g;
  }
}

function clipToRect(a, b, x0, x1, y0, y1) {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [
    [-dx, a[0] - x0],
    [dx, x1 - a[0]],
    [-dy, a[1] - y0],
    [dy, y1 - a[1]],
  ]) {
    if (p < 0) t0 = Math.max(t0, q / p);
    else if (p > 0) t1 = Math.min(t1, q / p);
    else if (q < 0) return null;
  }
  if (t1 - t0 < 0.02) return null;
  return [
    [a[0] + dx * t0, a[1] + dy * t0],
    [a[0] + dx * t1, a[1] + dy * t1],
  ];
}

// One side, authored facing +Z and then turned into place.
function buildSide(turn) {
  const b = new GlassBuilder();
  const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), turn);
  const at = (x, y, z = CRATE.half) => v3(x, y, z).applyQuaternion(q);
  const rod = (x0, y0, x1, y1, r, z) => b.tube([at(x0, y0, z), at(x1, y1, z)], r);

  RAILS.forEach((y) => rod(-INNER, y, INNER, y, RAIL_R));

  // Lattice
  b.group = 0.1;
  const top = RAILS[4];
  const bottom = RAILS[3];
  const cols = 5;
  const rows = 2;
  const cellW = (INNER * 2) / cols;
  const cellH = (top - bottom) / rows;
  for (let i = -rows; i < cols + rows; i++) {
    const x = -INNER + i * cellW;
    [
      clipToRect([x, bottom], [x + rows * cellW, top], -INNER, INNER, bottom, top),
      clipToRect([x + rows * cellW, bottom], [x, top], -INNER, INNER, bottom, top),
    ].forEach((s) => s && rod(s[0][0], s[0][1], s[1][0], s[1][1], LATTICE_R));
  }
  for (let j = 0; j <= rows * 2; j++) {
    for (let i = 0; i <= cols * 2; i++) {
      if ((i + j) % 2) continue;
      b.joint(at(-INNER + (i * cellW) / 2, bottom + (j * cellH) / 2), LATTICE_R * 1.3);
    }
  }

  // Uprights in the foot band and the collar
  b.group = 0;
  for (let i = 1; i < 8; i++) {
    const x = -INNER + (i * INNER * 2) / 8;
    rod(x, RAILS[1], x, RAILS[2], LATTICE_R * 0.95);
  }
  [-0.3, 0.3].forEach((x) => {
    rod(x, RAILS[7], x, RAILS[8], LATTICE_R);
    rod(x, RAILS[5], x, RAILS[6], LATTICE_R);
    [RAILS[5], RAILS[6], RAILS[7], RAILS[8]].forEach((y) => b.joint(at(x, y), RAIL_R * 1.2));
  });

  // Handle: a rounded opening with a thick rim
  const pts = [];
  [1, -1].forEach((side) => {
    for (let i = 0; i <= 18; i++) {
      const a = -Math.PI / 2 + (i / 18) * Math.PI;
      pts.push(
        at(side * (HANDLE.x + Math.cos(a) * HANDLE.r), HANDLE.y + side * Math.sin(a) * HANDLE.r)
      );
    }
  });
  pts.push(pts[0].clone());
  b.group = 0.2;
  b.tube(pts, RAIL_R * 1.1);
  b.group = 0;
  return b;
}

// Corner posts: a fused bundle of parallel rods, plus the curved part of each rail.
function buildCorner(turn) {
  const b = new GlassBuilder();
  const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), turn);
  const at = (a, y) =>
    v3(INNER + Math.sin(a) * CORNER, y, INNER + Math.cos(a) * CORNER).applyQuaternion(q);
  [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
    const a = (t * Math.PI) / 2;
    b.tube([at(a, 0.016), at(a, RAILS[8])], POST_R);
    b.joint(at(a, 0.016), POST_R);
  });
  RAILS.forEach((y) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push(at((i / 8) * (Math.PI / 2), y));
    b.tube(pts, RAIL_R);
    [0.14, 0.5, 0.86].forEach((t) => b.joint(at((t * Math.PI) / 2, y), POST_R * 1.12));
  });
  return b;
}

function buildBase() {
  const b = new GlassBuilder();
  b.group = 0.3;
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const p = -INNER + (i * INNER * 2) / n;
    b.tube([v3(p, 0.034, -CRATE.half), v3(p, 0.034, CRATE.half)], GRID_R);
    b.tube([v3(-CRATE.half, 0.026, p), v3(CRATE.half, 0.026, p)], GRID_R);
  }
  return b;
}

// Parts are split so the viewer can draw the far half of the crate first and
// let the near half refract it. `facing` lists the outward side normals that
// put a part in the near half.
export function buildCrate() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    const n = v3(Math.sin(turn), 0, Math.cos(turn));
    const next = v3(Math.sin(turn + Math.PI / 2), 0, Math.cos(turn + Math.PI / 2));
    parts.push({ builder: buildSide(turn), facing: [n] });
    parts.push({ builder: buildCorner(turn), facing: [n, next] });
  }
  parts.push({ builder: buildBase(), facing: [] });

  const segments = parts.flatMap((p) => p.builder.segments);
  const a = new Float32Array(segments.length * 3);
  const c = new Float32Array(segments.length * 3);
  const r = new Float32Array(segments.length);
  segments.forEach(([from, to, radius], i) => {
    from.toArray(a, i * 3);
    to.toArray(c, i * 3);
    r[i] = radius;
  });

  // Instanced quads, one per rod, used to draw the crate's shadow and caustics
  const shadow = new THREE.InstancedBufferGeometry();
  shadow.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)
  );
  shadow.setIndex([0, 1, 2, 0, 2, 3]);
  shadow.setAttribute("rodStart", new THREE.InstancedBufferAttribute(a, 3));
  shadow.setAttribute("rodEnd", new THREE.InstancedBufferAttribute(c, 3));
  shadow.setAttribute("rodRadius", new THREE.InstancedBufferAttribute(r, 1));
  shadow.instanceCount = segments.length;

  return {
    parts: parts.map(({ builder, facing }) => ({ geometry: builder.build(), facing })),
    shadow,
  };
}
