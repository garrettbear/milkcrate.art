// Shows the ray-traced crate: a still studio backdrop with one traced frame of
// the crate laid over it. There is a frame for every degree of a quarter turn;
// the crate looks the same after that, so the frames repeat.
//
// Places are measured in crate widths from the point the camera looks at, the
// same unit the frames were rendered in.
const PLATE = { left: 2.1, right: 1.3, up: 1.05, down: 2.15 };
const FRAME = { left: 0.68, right: 1.5, up: 0.54, down: 0.72 };
export const TURNS = false; // becomes true once every frame is in public/crate/f
export const COUNT = 90;
export const REST = 61; // the degree that also exists as a large, sharp still
const KEEP = 26; // decoded frames held in memory

const vertex = `
attribute vec2 corner;
varying vec2 vPixel;
uniform vec2 uSize;
void main() {
  vPixel = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5) * uSize;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const fragment = `
precision highp float;
varying vec2 vPixel;
uniform sampler2D uPlate, uFrame, uGlass;
uniform vec2 uCentre;
uniform float uCrate;     // crate width, in pixels
uniform float uReady;     // fades the crate up over the empty studio
uniform vec3 uTint;
uniform vec4 uPlateBox, uFrameBox; // left, up, width, height
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 q = (vPixel - uCentre) / uCrate;
  vec3 plate = texture2D(uPlate, (q + uPlateBox.xy) / uPlateBox.zw).rgb;
  vec2 uv = (q + uFrameBox.xy) / uFrameBox.zw;
  vec2 rim = smoothstep(vec2(0.0), vec2(0.035), uv) * smoothstep(vec2(1.0), vec2(0.965), uv);
  float inside = rim.x * rim.y * uReady;
  vec3 colour = plate;
  if (inside > 0.0) {
    vec3 crate = texture2D(uFrame, uv).rgb;
    // How many walls of glass the eye looks through here
    float walls = -log(max(texture2D(uGlass, uv).r, 0.02)) * 4.4814;
    float glass = clamp(walls, 0.0, 1.0);
    vec3 luma = vec3(0.3, 0.59, 0.11);
    float shadow = clamp(1.0 - dot(crate, luma) / max(dot(plate, luma), 0.02), 0.0, 1.0) * (1.0 - glass);
    vec3 stain = pow(uTint, vec3(0.9 + 0.42 * walls));
    crate *= mix(vec3(1.0), stain, glass) * mix(vec3(1.0), uTint * uTint, shadow);
    // Coloured glass still throws light back
    crate += glass * (1.0 - uTint.r * uTint.g * uTint.b) * uTint * uTint * 0.07;
    colour = mix(plate, crate, inside);
  }
  colour += (hash(floor(vPixel)) - 0.5) * 0.028;
  gl_FragColor = vec4(colour, 1.0);
}`;

const wrap = (n) => ((Math.round(n) % COUNT) + COUNT) % COUNT;
const name = (n) => String(n).padStart(2, "0");

async function decode(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return createImageBitmap(await response.blob());
}

export function createPlayer(mount, { onChange }) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (!gl) throw new Error("The crate needs WebGL");

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  };
  const program = gl.createProgram();
  compile(gl.VERTEX_SHADER, vertex);
  compile(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Shader failed");
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, "corner"), 2, gl.FLOAT, false, 0, 0);
  const at = (key) => gl.getUniformLocation(program, key);
  const box = (b) => [b.left, b.up, b.left + b.right, b.up + b.down];
  gl.uniform4fv(at("uPlateBox"), box(PLATE));
  gl.uniform4fv(at("uFrameBox"), box(FRAME));
  gl.uniform3f(at("uTint"), 1, 1, 1);

  const textures = ["uPlate", "uFrame", "uGlass"].map((key, unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(at(key), unit);
    return texture;
  });
  const largest = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const upload = (unit, image) => {
    if (image.width > largest || image.height > largest) return false;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    return true;
  };

  let gone = false;
  let plateReady = false;
  let sharp = null; // large still at REST
  let tinted = false;
  let shown = ""; // which image is in the frame texture
  let shownGlass = -1;
  let ready = 0;

  // Downloaded files stay compressed; only a few neighbours are decoded
  const files = { f: new Map(), m: new Map() };
  const decoded = { f: new Map(), m: new Map() };
  const load = (kind, n) => {
    if (!files[kind].has(n)) {
      const request = fetch(`/crate/${kind}/${name(n)}.webp`)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .catch((error) => {
          files[kind].delete(n);
          throw error;
        });
      files[kind].set(n, request);
    }
    return files[kind].get(n);
  };
  const open = (kind, n) => {
    const shelf = decoded[kind];
    if (shelf.has(n)) {
      const image = shelf.get(n);
      shelf.delete(n); // move to the newest end
      shelf.set(n, image);
      return image;
    }
    shelf.set(n, null);
    load(kind, n)
      .then((blob) => createImageBitmap(blob))
      .then((image) => {
        if (gone || !shelf.has(n)) return image.close();
        shelf.set(n, image);
        return onChange();
      })
      .catch(() => shelf.delete(n));
    while (shelf.size > KEEP) {
      const [oldest, image] = shelf.entries().next().value;
      shelf.delete(oldest);
      if (image) image.close();
    }
    return null;
  };

  decode("/crate/plate.webp")
    .then((image) => {
      if (gone) return;
      plateReady = upload(0, image);
      image.close();
      onChange();
    })
    .catch(() => {});
  const still = decode("/crate/rest.webp")
    .then((image) => {
      if (gone) return;
      sharp = image;
      onChange();
    })
    .catch(() => {});

  if (!TURNS) canvas.style.cursor = "default";
  mount.appendChild(canvas);

  return {
    canvas,
    still,
    resize() {
      const w = Math.max(mount.clientWidth, 1);
      const h = Math.max(mount.clientHeight, 1);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
      // Right of the headline on wide screens, above it on narrow ones
      const wide = w / h > 1.05;
      const x = w * (wide ? (w < 1300 ? 0.69 : 0.645) : 0.47);
      const y = h * (wide ? 0.5 : 0.3);
      const crate = Math.max(
        wide ? Math.min(w * (w < 1300 ? 0.38 : 0.43), h * 0.78) : Math.min(w * 0.8, h * 0.46),
        x / PLATE.left,
        (w - x) / PLATE.right,
        y / PLATE.up,
        (h - y) / PLATE.down
      );
      gl.uniform2f(at("uSize"), canvas.width, canvas.height);
      gl.uniform2f(at("uCentre"), x * ratio, y * ratio);
      gl.uniform1f(at("uCrate"), crate * ratio);
    },
    setTint(hex) {
      const n = parseInt(hex.slice(1), 16);
      const rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
      tinted = rgb.some((v) => v < 0.999);
      gl.uniform3fv(at("uTint"), rgb);
    },
    // Fetch the frames the crate is about to need; resolves when all are here
    prepare: (list) => Promise.all(list.map((n) => load("f", wrap(n)))),
    // Returns true while something is still fading in
    render(angle, heading, settled, dt) {
      const n = wrap(angle);
      let image = null;
      let key = "";
      if (!TURNS && !sharp) {
        // only the still exists, and it has not arrived yet
      } else if (settled && n === REST && sharp) {
        image = sharp;
        key = "sharp";
      } else {
        image = n === REST && !settled && !files.f.has(n) ? null : open("f", n);
        key = `f${n}`;
        if (heading) for (let i = 1; i <= 7; i++) open("f", wrap(n + i * heading));
      }
      if (image && shown !== key && upload(1, image)) shown = key;
      if (tinted && shownGlass !== n) {
        const glass = open("m", n);
        if (heading) for (let i = 1; i <= 5; i++) open("m", wrap(n + i * heading));
        if (glass && upload(2, glass)) shownGlass = n;
      }
      if (plateReady && shown && ready < 1) ready = Math.min(1, ready + dt / 0.7);
      if (!plateReady) return false;
      gl.uniform1f(at("uReady"), ready * ready * (3 - 2 * ready));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return Boolean(shown) && ready < 1;
    },
    dispose() {
      gone = true;
      Object.values(decoded).forEach((shelf) => shelf.forEach((image) => image && image.close()));
      if (sharp) sharp.close();
      textures.forEach((t) => gl.deleteTexture(t));
      canvas.remove();
    },
  };
}
