// The studio the crate sits in, shared by everything that can "see" it: the
// wall and floor themselves, and every ray refracted or reflected by a rod.
// Units are crate widths; the floor is y = 0 and the wall is z = WALL_Z.
export const WALL_Z = -1.25;

const STUDIO = /* glsl */ `
#define WALL_Z ${WALL_Z.toFixed(3)}
uniform sampler2D uNoise;

vec3 wallColor(vec2 p) {
  float glow = exp(-pow((p.x + 0.5) / 3.4, 2.0) - pow((p.y - 0.9) / 2.3, 2.0));
  return mix(vec3(0.115, 0.108, 0.100), vec3(0.690, 0.668, 0.632), glow);
}

vec3 floorColor(vec2 p) {
  float glow = exp(-pow((p.x + 0.35) / 2.7, 2.0) - pow((p.y - 0.25) / 2.5, 2.0));
  return mix(vec3(0.050, 0.051, 0.054), vec3(0.335, 0.340, 0.350), glow);
}

float panel(vec3 rd, vec3 c, vec3 u, vec3 v, vec2 size, float soft) {
  float d = dot(rd, c);
  if (d <= 0.05) return 0.0;
  vec2 q = abs(vec2(dot(rd, u), dot(rd, v)) / d);
  vec2 e = smoothstep(size + soft, size - soft, q);
  return e.x * e.y;
}

// Lights and dark room behind the camera. 'soft' widens the edges of the
// lights so thin rods do not shimmer.
vec3 roomColor(vec3 rd, float soft) {
  vec3 c = mix(vec3(0.030), vec3(0.130, 0.127, 0.122), smoothstep(-0.2, 1.0, rd.y));
  soft = clamp(soft, 0.025, 0.5);
  float key = panel(rd, normalize(vec3(-0.74, 0.56, 0.37)), normalize(vec3(0.37, 0.0, 0.74)),
    normalize(vec3(0.42, 0.68, -0.21)), vec2(0.10, 0.46), soft);
  float strip = panel(rd, normalize(vec3(0.90, 0.22, 0.36)), normalize(vec3(-0.36, 0.0, 0.90)),
    vec3(0.0, 1.0, 0.0), vec2(0.07, 0.70), soft);
  float top = panel(rd, normalize(vec3(0.1, 1.0, -0.12)), vec3(1.0, 0.0, 0.0),
    vec3(0.0, 0.0, 1.0), vec2(0.80, 0.07), soft);
  float side = panel(rd, normalize(vec3(-0.95, 0.10, -0.12)), normalize(vec3(-0.12, 0.0, 0.95)),
    vec3(0.0, 1.0, 0.0), vec2(0.06, 0.60), soft);
  float front = panel(rd, normalize(vec3(0.25, 0.42, 0.87)), normalize(vec3(0.87, 0.0, -0.25)),
    normalize(vec3(-0.10, 0.90, -0.40)), vec2(0.45, 0.035), soft);
  return c + vec3(1.0, 0.975, 0.94) * key * 10.0 + vec3(0.95, 0.98, 1.0) * (strip + side) * 8.0
    + vec3(1.0) * (top * 5.0 + front * 5.0);
}

// Nearest studio surface along a ray; returns distance, or -1 for the room.
float studioHit(vec3 ro, vec3 rd, out vec3 hit) {
  float tf = rd.y < -1e-4 ? -ro.y / rd.y : 1e5;
  float tw = rd.z < -1e-4 ? (WALL_Z - ro.z) / rd.z : 1e5;
  float t = min(max(tf, 0.0), max(tw, 0.0));
  hit = ro + rd * t;
  return t > 40.0 ? -1.0 : t;
}

vec3 studioColor(vec3 ro, vec3 rd, float soft) {
  vec3 h;
  float t = studioHit(ro, rd, h);
  vec3 room = roomColor(rd, soft);
  if (t < 0.0) return room;
  vec3 c = h.y < 0.001 ? floorColor(h.xz) : wallColor(h.xy);
  // Overhead light still shows above the top of the wall
  float over = h.y < 0.001 ? 0.0 : smoothstep(2.6, 3.4, h.y);
  return mix(c, room, over);
}
`;

export const stageVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const wallFragment = /* glsl */ `
${STUDIO}
varying vec3 vWorld;
float plaster(vec2 p) {
  return texture2D(uNoise, p * 1.7).r * 0.5 + texture2D(uNoise, p * 4.1 + 0.31).g * 0.4
    + texture2D(uNoise, p * 0.6 + 0.7).b * 0.3;
}
void main() {
  vec2 p = vWorld.xy;
  vec2 e = vec2(0.006, 0.0);
  // Light rakes across the plaster from the left
  float relief = (plaster(p + e.xy) - plaster(p - e.xy)) + 0.6 * (plaster(p - e.yx) - plaster(p + e.yx));
  vec3 c = wallColor(p) * (1.0 + clamp(relief, -0.4, 0.4) * 0.20);
  c *= 0.965 + 0.07 * texture2D(uNoise, p * 0.11).r;
  float board = 0.085;
  c *= 1.0 + 0.045 * smoothstep(board + 0.004, board - 0.004, p.y);
  c *= 1.0 - 0.16 * exp(-pow((p.y - board) / 0.0045, 2.0));
  c *= 1.0 - 0.45 * exp(-p.y / 0.022);
  gl_FragColor = vec4(c, 1.0);
}
`;

export const floorFragment = /* glsl */ `
${STUDIO}
uniform sampler2D uCaustics;
uniform vec4 uCausticArea;
uniform sampler2D uMirror;
uniform vec2 uResolution;
uniform vec3 uTint;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xz;
  float mottle = texture2D(uNoise, p * 0.17).r * 0.55 + texture2D(uNoise, p * 0.61 + 0.2).g * 0.3
    + texture2D(uNoise, p * 2.3).b * 0.15;
  vec3 base = floorColor(p) * (0.86 + 0.28 * mottle);

  // Light bent by the glass ripples; push the lookup around to match
  vec2 warp = vec2(texture2D(uNoise, p * 0.9).r, texture2D(uNoise, p * 0.9 + 0.5).g) - 0.5;
  vec2 uv = (p - uCausticArea.xy) / uCausticArea.zw;
  vec4 s = texture2D(uCaustics, uv);
  float bright = texture2D(uCaustics, uv + warp * 0.016).g * 0.6
    + texture2D(uCaustics, uv + warp.yx * 0.034 + 0.003).g * 0.5;
  float shade = 1.0 - exp(-s.r * 0.95);
  vec3 tinted = mix(vec3(1.0), uTint, 0.65);
  vec3 c = base * mix(vec3(1.0), 0.27 * tinted, shade);
  c += base * tinted * min(bright * (0.25 + 0.85 * mottle), 2.2);

  // Polished concrete: blurred mirror image, stretched towards the viewer
  vec3 v = normalize(vWorld - cameraPosition);
  float fres = 0.05 + 0.95 * pow(1.0 - abs(v.y), 5.0);
  vec2 suv = gl_FragCoord.xy / uResolution + warp * 0.006;
  vec4 m = vec4(0.0);
  for (int i = -3; i <= 3; i++) {
    float f = float(i);
    float k = 1.0 - abs(f) * 0.2;
    m += textureLod(uMirror, suv + vec2(f * 0.004, f * 0.016), 3.2) * k;
    m += textureLod(uMirror, suv + vec2(-f * 0.009, f * 0.016), 3.2) * k;
  }
  m *= smoothstep(1.75, 0.55, length(p)) / 9.2;
  vec3 wallMirror = wallColor(vec2(vWorld.x, 0.35)) * 0.55;
  vec3 mirror = mix(wallMirror, m.rgb / max(m.a, 0.001), m.a);
  c += (mirror - base * 0.4) * clamp(fres * 1.3 + 0.05 * m.a, 0.0, 0.5);
  c *= 1.0 - 0.28 * exp((WALL_Z - p.y) / 0.05);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
}
`;

export const glassVertex = /* glsl */ `
attribute vec3 axis;
attribute float rodRadius;
attribute vec2 grain;
uniform float uMirrorPass;
// centroid: edge pixels must not be shaded from a point outside the rod
centroid varying vec3 vWorld;
centroid varying vec3 vNormalW;
centroid varying vec3 vAxis;
centroid varying vec3 vObject;
centroid varying float vRadius;
centroid varying vec2 vGrain;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * normal;
  vAxis = mat3(modelMatrix) * axis;
  vObject = position;
  vRadius = rodRadius;
  vGrain = grain;
  // The mirror pass draws the crate upside down below the floor, but is shaded
  // as the real crate seen from the mirrored camera.
  if (uMirrorPass > 0.5) w.y = -w.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const glassFragment = /* glsl */ `
${STUDIO}
uniform sampler2D uBehind;
uniform float uPixel;
uniform float uMirrorPass;
uniform float uReach;
uniform vec3 uTint;
uniform mat4 uViewProjection;
// centroid: edge pixels must not be shaded from a point outside the rod
centroid varying vec3 vWorld;
centroid varying vec3 vNormalW;
centroid varying vec3 vAxis;
centroid varying vec3 vObject;
centroid varying float vRadius;
centroid varying vec2 vGrain;

const float IOR = 1.49;

float fresnel(float c) {
  float g = sqrt(max(IOR * IOR - 1.0 + c * c, 0.0));
  float a = (g - c) / (g + c);
  float b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return clamp(0.5 * a * a * (1.0 + b * b), 0.0, 1.0);
}

// Cross a solid rod (or a ball, when the axis is zero) from surface normal n
// along d. Returns the exit normal; 'len' is the distance travelled.
vec3 crossRod(vec3 n, vec3 d, vec3 ax, out float len) {
  vec3 dp = d - ax * dot(d, ax);
  float k = -2.0 * dot(n, dp) / max(dot(dp, dp), 1e-4);
  len = k * vRadius;
  return normalize(n + dp * k);
}

// A rod squeezes a wide view into a few pixels, so the lookup is filtered by
// how fast it moves across the screen.
vec3 seeThrough(vec3 ro, vec3 rd, float soft) {
  vec3 fallback = studioColor(ro, rd, soft);
  vec3 h;
  float t = studioHit(ro, rd, h);
  vec3 q = ro + rd * clamp(t, 0.0, uReach);
  vec4 clip = uViewProjection * vec4(q, 1.0);
  vec2 uv = clip.xy / max(clip.w, 0.1) * 0.5 + 0.5;
  vec2 gx = clamp(dFdx(uv), -0.2, 0.2);
  vec2 gy = clamp(dFdy(uv), -0.2, 0.2);
  if (uMirrorPass > 0.5 || t < 0.0 || clip.w < 0.1) return fallback;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(1.0), vec2(0.94), uv);
  float inside = edge.x * edge.y * smoothstep(3.4, 2.4, h.y);
  return mix(fallback, textureGrad(uBehind, uv, gx, gy).rgb, inside);
}

void main() {
  vec3 eye = cameraPosition;
  if (uMirrorPass > 0.5) eye.y = -eye.y;
  vec3 v = normalize(vWorld - eye);
  vec3 ax = length(vAxis) > 0.5 ? normalize(vAxis) : vec3(0.0);

  // Slight unevenness, as in drawn glass
  vec3 wob = vec3(textureLod(uNoise, vObject.xy * 0.42 + vObject.z * 0.23, 2.0).r,
                  textureLod(uNoise, vObject.yz * 0.42 + 0.37, 2.0).g,
                  textureLod(uNoise, vObject.zx * 0.42 + vObject.y * 0.3 + 0.71, 2.0).b) - 0.5;
  vec3 n = normalize(normalize(vNormalW) + wob * 0.16);
  float c = -dot(n, v);
  if (c < 0.02) { n = normalize(n - v * (0.02 - c)); c = 0.02; }

  float soft = clamp(length(fwidth(n)) * 0.55, 0.02, 0.6);
  float f = fresnel(c);
  vec3 glint = studioColor(vWorld, reflect(v, n), soft) * f;

  vec3 d = refract(v, n, 1.0 / IOR);
  float l1;
  vec3 n2 = crossRod(n, d, ax, l1);
  vec3 p2 = vWorld + d * l1;
  vec3 outDir = refract(d, -n2, IOR);
  if (dot(outDir, outDir) < 0.01) outDir = reflect(d, -n2);
  // What the rod gathers from the darker parts of the room: soft grey streaks
  // that run its length, a dark band just inside the edge, then a bright rim.
  float shade;
  float spark;
  if (length(vAxis) > 0.5) {
    vec3 across = cross(ax, v);
    across /= max(length(across), 1e-3);
    float s = dot(n, across);
    // Width of one pixel across the rod. Every edge below is at least that
    // wide, otherwise the streaks blink on and off as the crate turns.
    float px = length(vWorld - eye) * uPixel / vRadius;
    float a = textureLod(uNoise, vec2(s * 0.19 + vGrain.x * 7.0, vGrain.y * 0.35 + vGrain.x * 3.0),
      log2(max(px * 60.0, 1.0))).r;
    float b = textureLod(uNoise, vec2(s * 0.34 - vGrain.x * 5.0, vGrain.y * 0.75 + vGrain.x),
      log2(max(px * 110.0, 1.0))).g;
    float k = min(px * 0.35, 0.16);
    float streak = 0.03 + smoothstep(0.55 - k, 0.64 + k, a) * 0.72 + smoothstep(0.56 - k, 0.64 + k, b) * 0.52;
    float e = abs(s);
    float q = min(px * 0.8, 0.3);
    float band = smoothstep(0.66 - q, 0.82 + q, e)
      * (1.0 - 0.8 * smoothstep(0.86 - q, 0.92, e) * (1.0 - smoothstep(0.94, 1.0, e)) * clamp(1.0 - px * 4.0, 0.0, 1.0));
    shade = 1.0 - (1.0 - streak) * (1.0 - band * mix(0.45, 1.05, b));
    spark = smoothstep(0.66 - k, 0.80 + k, a * 0.4 + b * 0.6) * 0.8;
  } else {
    // Where rods are fused the glass puddles, and glitters
    float px = length(vWorld - eye) * uPixel / vRadius;
    float lod = log2(max(px * 40.0, 1.0)) + 1.0;
    float k = min(0.03 + px * 0.3, 0.16);
    float a = textureLod(uNoise, n.xy * 0.13 + vObject.xy * 2.1 + vObject.z, lod).r;
    float b = textureLod(uNoise, n.yz * 0.17 - vObject.zy * 1.7 + vObject.x, lod).g;
    shade = 0.08 + smoothstep(0.50 - k, 0.60 + k, a) * 0.75;
    // A round glint facing the key light, a different strength on every joint
    float facing = max(dot(n, normalize(vec3(-0.35, 0.62, 0.70))), 0.0);
    spark = pow(facing, 26.0) * (0.5 + 1.6 * smoothstep(0.35, 0.65, b));
  }
  vec3 absorb = pow(uTint, vec3(0.10 + 0.48 * l1 / (2.0 * vRadius)));
  float through = (1.0 - f) * (1.0 - f);
  vec3 col = seeThrough(p2, outDir, soft) * mix(1.10, 0.02, min(shade, 1.0)) * absorb * through;
  col += roomColor(vec3(0.0, 1.0, 0.0), 0.5) * absorb * spark * 0.55;

  // Light that bounces once inside the rod before leaving: the fine inner lines
  vec3 d2 = reflect(d, -n2);
  float l2;
  vec3 n3 = crossRod(n2, d2, ax, l2);
  vec3 out2 = refract(d2, -n3, IOR);
  if (dot(out2, out2) > 0.01) {
    glint += studioColor(p2 + d2 * l2, out2, soft * 1.5) * absorb * absorb * through * max(f, 0.045);
  }

  col += glint / (1.0 + 0.35 * glint);
  // Anything past white only makes jagged edges once samples are averaged
  gl_FragColor = vec4(min(col, vec3(1.5)), 1.0);
}
`;

// Draws each rod's shadow on the floor: red is blocked light, green is the
// light the rod gathers into a line.
export const causticVertex = /* glsl */ `
attribute vec3 rodStart;
attribute vec3 rodEnd;
attribute float rodRadius;
uniform vec4 uCausticArea;
uniform vec3 uLight;
uniform mat4 uCrate;
varying float vAcross;
varying float vAlong;
varying float vSoft;
varying float vHeight;
varying float vSeed;
vec2 onFloor(vec3 p) { return p.xz - uLight.xz * (p.y / uLight.y); }
void main() {
  vec3 a = (uCrate * vec4(rodStart, 1.0)).xyz;
  vec3 b = (uCrate * vec4(rodEnd, 1.0)).xyz;
  vec2 fa = onFloor(a);
  vec2 fb = onFloor(b);
  float h = mix(a.y, b.y, position.x);
  vec2 dir = fb - fa;
  float len = length(dir);
  dir = len > 1e-4 ? dir / len : vec2(1.0, 0.0);
  float soft = rodRadius * 0.85 + h * 0.016;
  vec2 p = mix(fa, fb, position.x) + vec2(-dir.y, dir.x) * position.y * soft * 3.0
    + dir * (position.x * 2.0 - 1.0) * rodRadius * 0.5;
  vAcross = position.y * 3.0;
  vAlong = position.x * len;
  vSoft = rodRadius / soft;
  vHeight = h;
  vSeed = fract(dot(rodStart, vec3(12.99, 78.23, 37.72)) * 43.75);
  vec2 uv = (p - uCausticArea.xy) / uCausticArea.zw;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const causticFragment = /* glsl */ `
varying float vAcross;
varying float vAlong;
varying float vSoft;
varying float vHeight;
varying float vSeed;
void main() {
  float blocked = exp(-vAcross * vAcross * 0.9) * vSoft * 0.85;
  float swim = sin(vAlong * 23.0 + vSeed * 40.0) * 0.5 + sin(vAlong * 9.0 + vSeed * 17.0) * 0.5;
  float fleck = smoothstep(-0.1, 0.9, sin(vAlong * 31.0 + vSeed * 90.0) * 0.6 + swim * 0.6);
  float line = exp(-pow((vAcross - swim * 0.40) / 0.62, 2.0));
  float gathered = line * (0.16 + 0.95 * fleck) * mix(0.75, 0.26, smoothstep(0.0, 0.8, vHeight));
  gl_FragColor = vec4(blocked, gathered, 0.0, 1.0);
}
`;

export const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Exposure, a little bloom around the glints, and film grain
export const gradeFragment = /* glsl */ `
uniform sampler2D uImage;
uniform vec2 uResolution;
varying vec2 vUv;
vec3 film(vec3 x) {
  x *= 1.06;
  return clamp((x * (1.0 + x / 12.0)) / (1.0 + x * 0.42), 0.0, 1.0);
}
void main() {
  // The picture is drawn larger than the screen; average it down
  vec2 o = 0.25 / uResolution;
  vec3 c = 0.25 * (textureLod(uImage, vUv + o, 0.0).rgb + textureLod(uImage, vUv - o, 0.0).rgb
    + textureLod(uImage, vUv + vec2(o.x, -o.y), 0.0).rgb + textureLod(uImage, vUv + vec2(-o.x, o.y), 0.0).rgb);
  vec3 halo = textureLod(uImage, vUv, 3.0).rgb * 0.6 + textureLod(uImage, vUv, 4.6).rgb * 0.4;
  c += max(halo - 0.85, 0.0) * 0.22;
  c = film(c);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(c + g * 0.018, 1.0);
}
`;
