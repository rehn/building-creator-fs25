// A small 3D preview of one material row (a ball in the same light and sky as the modeller's view), drawn with the same parameters as the parts (materialLook.mjs).
// Drag to turn the ball. three.js only.
import * as THREE from "three";
import { standardParams } from "./materialLook.mjs";
import { skyEnvironment } from "./skyEnv.mjs";

/** Mounts a preview on canvas. setTexture(id, {width, height, rgba, normal?, rough?, metal?}) gives it a picture (as the view's setTexture); show(row) draws the row (null: nothing); dispose() frees it. */
export function createMaterialPreview(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8a72, 0.4));
  scene.environment = skyEnvironment(renderer);
  const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(3, 4, 5); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20); camera.position.set(0, 0, 3.2);
  const sphere = new THREE.SphereGeometry(0.5, 64, 32);
  sphere.setAttribute("uv2", sphere.getAttribute("uv"));   // (an occlusion map reads the second uv set)
  const ball = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial());
  ball.rotation.set(0.3, 0, 0); scene.add(ball);
  const textures = new Map();   // texture id -> THREE.Texture (a clone with its own repeat is made for each show)
  const render = () => {
    const w = canvas.clientWidth || 160, h = canvas.clientHeight || 160;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.render(scene, camera);
  };
  const make = (pixels, width, height) => {
    const flipped = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) flipped.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);   // (v goes up, a picture's first row is its top)
    const tex = new THREE.DataTexture(flipped, width, height, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.needsUpdate = true;
    return tex;
  };
  const drop = tex => { tex?.dispose(); tex?.userData.normal?.dispose(); tex?.userData.rough?.dispose(); tex?.userData.metal?.dispose(); tex?.userData.ao?.dispose(); };
  let drag = null;
  const down = e => { drag = {x: e.clientX, y: e.clientY}; canvas.setPointerCapture?.(e.pointerId); };
  const move = e => { if (!drag) return; ball.rotation.y += (e.clientX - drag.x) * 0.012; ball.rotation.x += (e.clientY - drag.y) * 0.012; drag = {x: e.clientX, y: e.clientY}; render(); };
  const up = () => { drag = null; };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  return {
    setTexture(id, {width, height, rgba, normal, rough, metal, ao}) {
      const tex = make(rgba, width, height); tex.userData = {};   // (three r128's Texture has no userData of its own)
      for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) { tex.userData.hasAlpha = true; break; }   // (holes: the material cuts them out)
      if (normal) tex.userData.normal = make(normal, width, height);
      if (rough) tex.userData.rough = make(rough, width, height);
      if (metal) tex.userData.metal = make(metal, width, height);
      if (ao) tex.userData.ao = make(ao, width, height);
      drop(textures.get(id)); textures.set(id, tex);
    },
    hasTexture: id => textures.has(id),
    show(row) {
      const map = row && row.texture ? textures.get(row.texture.id) : null;
      if (row && row.texture && !map) { ball.visible = false; render(); return; }   // (the picture is on its way)
      ball.visible = !!row;
      if (map) {   // one repeat is texture.meters of the real world; the ball is about 3 m round and 1.5 m from pole to pole
        const rx = Math.max(1, Math.round(Math.PI / row.texture.meters)), ry = Math.max(1, Math.round(Math.PI / 2 / row.texture.meters));
        for (const t of [map, map.userData.normal, map.userData.rough, map.userData.metal, map.userData.ao]) if (t) { t.repeat.set(rx, ry); }
      }
      ball.material.dispose();
      ball.material = new THREE.MeshStandardMaterial(standardParams(row, map, row ? row.color : "#cccccc"));
      render();
    },
    dispose() {
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
      for (const t of textures.values()) drop(t);
      ball.material.dispose(); ball.geometry.dispose(); scene.environment?.dispose(); renderer.dispose();
    },
  };
}
