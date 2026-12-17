// Something for shiny and metal surfaces to reflect (a sky, a bright horizon, a darker ground): without it metal is black and gloss invisible. Used by the part view and the material preview.
import * as THREE from "three";

/** The environment texture for scene.environment, made on this renderer. */
export function skyEnvironment(renderer) {
  const sky = document.createElement("canvas"); sky.width = 256; sky.height = 128;
  const sg = sky.getContext("2d"), grad = sg.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#9ec3ee"); grad.addColorStop(0.45, "#ffffff"); grad.addColorStop(0.55, "#dfe3d8"); grad.addColorStop(1, "#6f7a68");
  sg.fillStyle = grad; sg.fillRect(0, 0, 256, 128);
  // a bright sun and a bright window band so a shiny surface shows something sharp to reflect (a smooth gradient alone hardly shows)
  sg.fillStyle = "#f4f4f0"; sg.beginPath(); sg.arc(150, 34, 6, 0, 2 * Math.PI); sg.fill();
  sg.fillStyle = "#3a4238"; sg.fillRect(0, 74, 256, 10);
  const skyTex = new THREE.CanvasTexture(sky); skyTex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer), envRT = pmrem.fromEquirectangular(skyTex);
  skyTex.dispose(); pmrem.dispose();
  return envRT.texture;
}
