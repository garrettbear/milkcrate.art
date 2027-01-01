import * as THREE from "three";
import { buildCrate } from "./geometry";
import {
  WALL_Z,
  causticFragment,
  causticVertex,
  floorFragment,
  glassFragment,
  glassVertex,
  gradeFragment,
  screenVertex,
  stageVertex,
  wallFragment,
} from "./shaders";

const MAX_PIXELS = 3.2e6;
const LIGHT = new THREE.Vector3(0.86, -1, -0.3);
const CAUSTIC_AREA = new THREE.Vector4(-1.3, -1.35, 3.6, 2.9); // x, z, width, depth

function makeNoise(size = 256) {
  // Smooth tiling noise in three channels, so the shaders need one lookup each
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let ch = 0; ch < 3; ch++) {
    const sum = new Float32Array(size * size);
    for (let cells = 8, amp = 1; cells <= 128; cells *= 2, amp *= 0.56) {
      const grid = Float32Array.from({ length: cells * cells }, rand);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells;
          const gy = (y / size) * cells;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          const fx = (gx - ix) ** 2 * (3 - 2 * (gx - ix));
          const fy = (gy - iy) ** 2 * (3 - 2 * (gy - iy));
          const at = (i, j) => grid[((iy + j) % cells) * cells + ((ix + i) % cells)];
          const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
          const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
          sum[y * size + x] += amp * (top * (1 - fy) + bottom * fy);
        }
      }
    }
    let lo = Infinity;
    let hi = -Infinity;
    sum.forEach((v) => {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    });
    sum.forEach((v, i) => {
      data[i * 4 + ch] = ((v - lo) / (hi - lo)) * 255;
    });
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// Throws if WebGL 2 is unavailable; the caller shows a photograph instead.
export function createCrateScene(mount) {
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
  });
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has("EXT_color_buffer_float")) {
    renderer.dispose();
    throw new Error("Glass rendering needs WebGL 2 with float buffers");
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // graded in the shader
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  mount.appendChild(renderer.domElement);

  const target = (options) =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      generateMipmaps: true,
      ...options,
    });
  const roomView = target(); // empty studio, seen through the far half
  const farView = target(); // studio plus far half, seen through the near half
  const mirrorView = target();
  const finalView = target({ samples: 4 });
  [roomView, farView].forEach((t) => {
    t.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  });
  const causticView = target({ depthBuffer: false });
  causticView.setSize(1024, 1024);

  const noise = makeNoise();
  const shared = {
    uNoise: { value: noise },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uViewProjection: { value: new THREE.Matrix4() },
    uCausticArea: { value: CAUSTIC_AREA },
  };
  const resolution = { value: new THREE.Vector2() };
  const screen = { value: new THREE.Vector2() };

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const scene = new THREE.Scene();

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14).translate(0, 7, WALL_Z),
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: stageVertex,
      fragmentShader: wallFragment,
    })
  );
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 12).rotateX(-Math.PI / 2).translate(0, 0, WALL_Z + 6),
    new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uCaustics: { value: causticView.texture },
        uMirror: { value: mirrorView.texture },
        uResolution: resolution,
      },
      vertexShader: stageVertex,
      fragmentShader: floorFragment,
    })
  );
  scene.add(wall, floor);

  const glass = (behind, reach, mirrored = 0) =>
    new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uBehind: { value: behind },
        uReach: { value: reach },
        uMirrorPass: { value: mirrored },
        uPixel: { value: 0.001 }, // size of one pixel at unit distance
      },
      vertexShader: glassVertex,
      fragmentShader: glassFragment,
      side: THREE.DoubleSide,
    });
  const farGlass = glass(roomView.texture, 40);
  const nearGlass = glass(farView.texture, 1.1);
  const mirrorGlass = glass(null, 40, 1);

  const { parts, shadow } = buildCrate();
  const crate = new THREE.Group();
  const meshes = parts.map(({ geometry, facing }) => {
    const mesh = new THREE.Mesh(geometry, farGlass);
    mesh.frustumCulled = false;
    mesh.userData.facing = facing;
    crate.add(mesh);
    return mesh;
  });
  scene.add(crate);

  const causticScene = new THREE.Scene();
  const caustics = new THREE.Mesh(
    shadow,
    new THREE.ShaderMaterial({
      uniforms: {
        uCausticArea: shared.uCausticArea,
        uLight: { value: LIGHT },
        uCrate: { value: crate.matrixWorld },
      },
      vertexShader: causticVertex,
      fragmentShader: causticFragment,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  caustics.frustumCulled = false;
  causticScene.add(caustics);

  const gradeScene = new THREE.Scene();
  const grade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uImage: { value: finalView.texture }, uResolution: screen },
      vertexShader: screenVertex,
      fragmentShader: gradeFragment,
      depthTest: false,
      depthWrite: false,
    })
  );
  grade.frustumCulled = false;
  gradeScene.add(grade);

  let quality = 1;
  const local = new THREE.Vector3();

  const resize = () => {
    const w = Math.max(mount.clientWidth, 1);
    const h = Math.max(mount.clientHeight, 1);
    // Draw at up to twice the layout size even on ordinary screens: the rods
    // are only a few pixels wide and shimmer without it.
    const ratio = Math.min(2, Math.sqrt(MAX_PIXELS / (w * h))) * quality;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratio));
    renderer.setSize(w, h);
    renderer.getDrawingBufferSize(screen.value);
    const x = Math.ceil(w * ratio);
    const y = Math.ceil(h * ratio);
    finalView.setSize(x, y);
    [roomView, farView].forEach((t) => t.setSize(Math.ceil(x * 0.6), Math.ceil(y * 0.6)));
    mirrorView.setSize(Math.ceil(x * 0.4), Math.ceil(y * 0.4));

    // Frame by crate size on screen: right of the headline on wide screens,
    // above it on narrow ones.
    const wide = w / h > 1.05;
    const cratePx = wide ? Math.min(w * (w < 1300 ? 0.41 : 0.46), h * 0.84) : Math.min(w * 0.88, h * 0.5);
    const centerX = wide ? (w < 1300 ? 0.71 : 0.66) : 0.5;
    const centerY = wide ? 0.505 : 0.305;
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((h / cratePx) * 0.186));
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / y;
    nearGlass.uniforms.uPixel.value = pixel;
    farGlass.uniforms.uPixel.value = pixel;
    mirrorGlass.uniforms.uPixel.value = pixel / 0.4;
    camera.setViewOffset(w, h, (0.5 - centerX) * w, (0.5 - centerY) * h, w, h);
  };

  const render = ({ angle, lift }) => {
    const pitch = 0.31 + lift;
    camera.position.set(0, 0.41 + Math.sin(pitch) * 3.75, Math.cos(pitch) * 3.75);
    camera.lookAt(0, 0.41, 0);
    camera.updateMatrixWorld();
    shared.uViewProjection.value.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    crate.rotation.y = angle;
    crate.updateMatrixWorld(true);

    const near = meshes.map((mesh) =>
      mesh.userData.facing.some((n) => {
        local.copy(n).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle);
        return local.dot(camera.position) > 0.5;
      })
    );

    renderer.setRenderTarget(causticView);
    renderer.render(causticScene, camera);

    wall.visible = floor.visible = false;
    meshes.forEach((m) => {
      m.visible = true;
      m.material = mirrorGlass;
    });
    renderer.setRenderTarget(mirrorView);
    renderer.render(scene, camera);

    wall.visible = floor.visible = true;
    meshes.forEach((m) => {
      m.visible = false;
    });
    resolution.value.set(roomView.width, roomView.height);
    renderer.setRenderTarget(roomView);
    renderer.render(scene, camera);

    meshes.forEach((m, i) => {
      m.visible = !near[i];
      m.material = near[i] ? nearGlass : farGlass;
    });
    renderer.setRenderTarget(farView);
    renderer.render(scene, camera);

    meshes.forEach((m) => {
      m.visible = true;
    });
    resolution.value.set(finalView.width, finalView.height);
    renderer.setRenderTarget(finalView);
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.render(gradeScene, camera);
  };

  resize();

  return {
    canvas: renderer.domElement,
    resize,
    render,
    setTint: (hex) => shared.uTint.value.set(hex),
    lowerQuality: () => {
      if (quality <= 0.5) return;
      quality *= 0.8;
      resize();
    },
    raiseQuality: () => {
      if (quality >= 1) return;
      quality /= 0.8;
      resize();
    },
    dispose: () => {
      [roomView, farView, mirrorView, finalView, causticView, noise, shadow].forEach((o) =>
        o.dispose()
      );
      meshes.forEach((m) => m.geometry.dispose());
      [farGlass, nearGlass, mirrorGlass, caustics.material].forEach((m) => m.dispose());
      [wall, floor, grade].forEach((m) => {
        m.geometry.dispose();
        m.material.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
