import * as THREE from "three";
import { buildCrate } from "../crate/geometry";

// Draws the crate as white ink on blueprint paper. The crate is rendered twice
// into data buffers (whole crate, then far half only); a second pass finds the
// outlines in them and inks those lines over the paper.

const rodVertex = /* glsl */ `
attribute vec2 grain;
varying vec3 vN;
varying vec2 vGrain;
varying float vDepth;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal;
  vGrain = grain;
  vDepth = -p.z;
  gl_Position = projectionMatrix * p;
}
`;

// group, depth, distance along the rod, side light
const rodFragment = /* glsl */ `
varying vec3 vN;
varying vec2 vGrain;
varying float vDepth;
void main() {
  gl_FragColor = vec4(vGrain.x + 0.05, vDepth, vGrain.y, dot(normalize(vN), normalize(vec3(-0.5, 0.6, 0.6))));
}
`;

const sheetVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const sheetFragment = /* glsl */ `
uniform sampler2D uNear;
uniform sampler2D uFar;
uniform vec2 uSize;   // canvas, in device pixels
uniform float uUnit;  // device pixels per layout pixel
uniform float uReveal;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.15 + noise(p * 9.0) * 0.08;
}

float differs(vec4 a, vec4 b) {
  float shape = step(0.004, abs(a.r - b.r));
  float fold = step(0.035, abs(a.g - b.g));
  return max(shape, fold);
}
// Lines sit on the inside of each shape. Edges facing away from the light are
// drawn heavier, as a draughtsman would.
float outline(sampler2D map, vec2 uv, float w, float heavy, out vec4 here) {
  vec2 px = w / uSize;
  here = texture2D(map, uv);
  if (here.r < 0.01) return 0.0;
  float e = 0.0;
  e = max(e, differs(here, texture2D(map, uv + vec2(px.x, 0.0))));
  e = max(e, differs(here, texture2D(map, uv - vec2(px.x, 0.0))));
  e = max(e, differs(here, texture2D(map, uv + vec2(0.0, px.y))));
  e = max(e, differs(here, texture2D(map, uv - vec2(0.0, px.y))));
  e = max(e, heavy * differs(here, texture2D(map, uv + vec2(1.5, -1.5) * px)));
  return e;
}

void main() {
  vec2 p = vUv * uSize / uUnit; // layout pixels

  // Paper: Prussian blue that has faded unevenly and been folded twice
  float c = cloud(p * 0.0042);
  float wide = smoothstep(0.95, 0.15, distance(vUv, vec2(0.56, 0.52)));
  vec3 paper = mix(vec3(0.118, 0.213, 0.385), vec3(0.105, 0.335, 0.452), wide * 0.75 + (c - 0.5) * 0.5);
  paper *= 0.93 + 0.16 * cloud(p * 0.018 + 4.0);
  float fibre = noise(vec2(p.x * 0.9, p.y * 0.28)) * 0.5 + noise(vec2(p.x * 0.3, p.y * 1.1)) * 0.5;
  paper += (fibre - 0.5) * 0.030 + (hash(floor(p * uUnit)) - 0.5) * 0.028;
  float wander = (noise(p * 0.03) - 0.5) * 1.6;
  vec2 fold = abs(vec2(mod(vUv.x * 3.0 + 0.5, 1.0) - 0.5, vUv.y - 0.5) * vec2(uSize.x / 3.0, uSize.y) / uUnit + wander);
  float crease = exp(-fold.x * 0.9) + exp(-fold.y * 0.9);
  float worn = exp(-fold.x * 0.09) + exp(-fold.y * 0.09);
  paper += crease * 0.055 * noise(p * 0.11) + worn * 0.014;
  paper += smoothstep(0.72, 0.80, cloud(p * 0.011 + 20.0)) * 0.03;

  // Ink. The hand is not perfectly steady, and the print breaks up in places.
  vec2 shake = (vec2(noise(p * 0.055), noise(p * 0.055 + 40.0)) - 0.5) * 1.1 * uUnit / uSize;
  float press = noise(p * 0.35) * 0.6 + noise(p * 1.3) * 0.4;
  float near = 0.0;
  float far = 0.0;
  float hatch = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i == 0 || i == 2 ? -0.25 : 0.25, i < 2 ? -0.25 : 0.25) / uSize;
    vec4 a, b;
    near += outline(uNear, vUv + shake + o, uUnit * (0.85 + press * 0.4), 1.0, a);
    float e = outline(uFar, vUv + shake + o, uUnit * 0.8, 0.0, b);
    float behind = a.r < 0.01 || abs(a.g - b.g) < 0.002 ? 1.0 : 0.0;
    far += e * behind * step(0.38, fract(b.b * 26.0));
    hatch += (1.0 - step(0.01, e)) * step(0.01, a.r) * smoothstep(0.30, 0.05, a.a);
  }
  near *= 0.25; far *= 0.25; hatch *= 0.25;
  hatch *= smoothstep(0.55, 0.75, sin((p.y + shake.x * uSize.x) * 2.1) * 0.5 + 0.5) * step(0.35, noise(p * 0.2 + 9.0));
  float ink = max(near * mix(0.70, 1.0, smoothstep(0.15, 0.5, press)), max(far * 0.40, hatch * 0.34));
  ink *= 1.0 - 0.75 * step(0.965, hash(floor(p * 0.9))); // flecks the print missed
  ink *= smoothstep(0.0, 0.06, uReveal * 1.3 - vUv.x * 0.8 - noise(p * 0.02) * 0.28);
  float bleed = near * 0.06;
  vec3 col = mix(paper + bleed, vec3(0.90, 0.95, 0.955), ink * 0.94);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createDrawing(mount) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false });
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has("EXT_color_buffer_float")) {
    renderer.dispose();
    throw new Error("The drawing needs WebGL 2 with float buffers");
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are authored for the screen
  renderer.setClearColor(0x000000, 0);
  mount.prepend(renderer.domElement);

  const buffer = () =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.FloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
  const nearView = buffer();
  const farView = buffer();

  const scene = new THREE.Scene();
  const crate = new THREE.Group();
  const ink = new THREE.ShaderMaterial({ vertexShader: rodVertex, fragmentShader: rodFragment });
  const { parts, shadow } = buildCrate();
  shadow.dispose();
  parts.forEach(({ geometry, facing }) => {
    const mesh = new THREE.Mesh(geometry, ink);
    mesh.frustumCulled = false;
    mesh.userData.facing = facing;
    crate.add(mesh);
  });
  scene.add(crate);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);

  const uniforms = {
    uNear: { value: nearView.texture },
    uFar: { value: farView.texture },
    uSize: { value: new THREE.Vector2() },
    uUnit: { value: 1 },
    uReveal: { value: 0 },
  };
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: sheetVertex,
      fragmentShader: sheetFragment,
      depthTest: false,
      depthWrite: false,
    })
  );
  sheet.frustumCulled = false;
  const sheetScene = new THREE.Scene();
  sheetScene.add(sheet);

  let frame = { width: 1, height: 1, scale: 1, x: 0, y: 0 };

  return {
    canvas: renderer.domElement,
    // scale: layout pixels per crate width; x, y: where its centre sits
    resize(next) {
      frame = next;
      const { width, height, scale, x, y } = next;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height);
      renderer.getDrawingBufferSize(uniforms.uSize.value);
      uniforms.uUnit.value = ratio;
      // The buffers are drawn larger than the sheet so lines come out smooth
      const fine = ratio < 1.5 ? 2 : 1.5;
      [nearView, farView].forEach((t) =>
        t.setSize(uniforms.uSize.value.x * fine, uniforms.uSize.value.y * fine)
      );
      camera.left = -x / scale;
      camera.right = (width - x) / scale;
      camera.top = y / scale;
      camera.bottom = -(height - y) / scale;
      camera.updateProjectionMatrix();
    },
    render({ turn, pitch, reveal }) {
      const above = pitch > 1.2; // seen from overhead, no side is the far one
      const eye = [0, Math.sin(pitch), Math.cos(pitch)];
      camera.position.set(0, 0.43 + eye[1] * 5, eye[2] * 5);
      camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
      camera.lookAt(0, 0.43, 0);
      crate.rotation.y = turn;
      uniforms.uReveal.value = reveal;
      const up = new THREE.Vector3(0, 1, 0);
      const isFar = (mesh) =>
        !above &&
        mesh.userData.facing.length > 0 &&
        !mesh.userData.facing.some((n) => n.clone().applyAxisAngle(up, turn).z > 0.02);
      crate.children.forEach((m) => {
        m.visible = !isFar(m);
      });
      renderer.setRenderTarget(nearView);
      renderer.render(scene, camera);
      crate.children.forEach((m) => {
        m.visible = isFar(m);
      });
      renderer.setRenderTarget(farView);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(sheetScene, camera);
    },
    // Crate coordinates to layout pixels
    project([px, py, pz], { turn, pitch }) {
      const x = px * Math.cos(turn) + pz * Math.sin(turn);
      const z = -px * Math.sin(turn) + pz * Math.cos(turn);
      const y = (py - 0.43) * Math.cos(pitch) - z * Math.sin(pitch);
      return [frame.x + x * frame.scale, frame.y - y * frame.scale];
    },
    dispose() {
      [nearView, farView, ink, sheet.geometry, sheet.material].forEach((o) => o.dispose());
      crate.children.forEach((m) => m.geometry.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
