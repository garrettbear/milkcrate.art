import React, { useRef, useEffect } from "react";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader";
import { OrbitControls } from "three-stdlib";

// Gallery palette — keep in sync with App.css custom properties
const STAGE_BG = 0xf2efe9;
const FLOOR_COLOR = 0xdcd7cd;

const MilkCrateViewer = ({ tintColor = "#ffffff" }) => {
  const mountRef = useRef(null);
  const glassMaterialRef = useRef(null);
  const tintRef = useRef(tintColor);
  tintRef.current = tintColor;

  useEffect(() => {
    const mount = mountRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STAGE_BG);
    scene.fog = new THREE.Fog(STAGE_BG, 120, 420);

    const camera = new THREE.PerspectiveCamera(
      40,
      mount.clientWidth / mount.clientHeight || 1,
      0.1,
      1000
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    // Environment map for glass reflections & refraction
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    new RGBELoader().load("/z/studio1.hdr", (texture) => {
      const envMap = pmremGenerator.fromEquirectangular(texture).texture;
      scene.environment = envMap;
      texture.dispose();
      pmremGenerator.dispose();
    });

    // Lighting: soft key + fill, like a gallery spot
    const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.0002;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.5);
    fillLight.position.set(-6, 4, -4);
    scene.add(fillLight);

    scene.add(new THREE.AmbientLight(0xffffff, 0.35));

    // Seamless gallery floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({
        color: FLOOR_COLOR,
        roughness: 0.4,
        metalness: 0.08,
        envMapIntensity: 0.55,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.ShadowMaterial({ opacity: 0.3 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.01;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = false; // let the page scroll
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = Math.PI / 4;

    const loader = new OBJLoader();
    loader.load(
      "/z/PlasticCrate3.obj",
      (object) => {
        object.scale.set(0.1, 0.1, 0.1);

        // Center on the floor
        const box = new THREE.Box3().setFromObject(object);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        object.position.x -= center.x;
        object.position.z -= center.z;
        object.position.y -= box.min.y;
        const maxDim = Math.max(size.x, size.y, size.z);

        const glassMaterial = new THREE.MeshPhysicalMaterial({
          color: tintRef.current,
          metalness: 0,
          roughness: 0.03,
          transmission: 1,
          thickness: maxDim * 0.12,
          ior: 1.5,
          specularIntensity: 1,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.8,
          side: THREE.DoubleSide,
          attenuationColor: new THREE.Color(tintRef.current),
          attenuationDistance: maxDim * 2,
        });
        glassMaterialRef.current = glassMaterial;

        object.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.material = glassMaterial;
            child.castShadow = true;
          }
        });

        scene.add(object);

        // Scale lighting rig to the crate
        keyLight.position.set(maxDim, maxDim * 1.6, maxDim);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = maxDim * 6;
        keyLight.shadow.camera.left = -maxDim * 1.5;
        keyLight.shadow.camera.right = maxDim * 1.5;
        keyLight.shadow.camera.top = maxDim * 1.5;
        keyLight.shadow.camera.bottom = -maxDim * 1.5;
        keyLight.shadow.camera.updateProjectionMatrix();

        // Frame like a plinth shot; pull back further on tall/narrow screens
        const aspect = mount.clientWidth / Math.max(mount.clientHeight, 1);
        const dist = aspect < 0.85 ? 1.55 : 1;
        camera.position.set(
          maxDim * 1.45 * dist,
          maxDim * 0.85 * dist,
          maxDim * 1.85 * dist
        );
        controls.target.set(0, size.y * (aspect < 0.85 ? 0.55 : 0.42), 0);
        controls.update();
      },
      undefined,
      (error) => console.log("Crate failed to load", error)
    );

    camera.position.set(0, 6, 20);

    const handleResize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", handleResize);

    let frameId;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      controls.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Retint without rebuilding the scene
  useEffect(() => {
    const material = glassMaterialRef.current;
    if (material) {
      material.color.set(tintColor);
      material.attenuationColor.set(tintColor);
    }
  }, [tintColor]);

  return <div ref={mountRef} className="crate-stage" aria-label="Rotating clear milk crate, object number one" />;
};

export default MilkCrateViewer;
