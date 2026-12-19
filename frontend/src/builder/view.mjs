// The modeller's 3D view (docs/PLAN_BUILDER.md): the parts on a ground grid, drag to turn, wheel to zoom, click a part to choose it,
// drag a part to move it (mode "object"; shift: up and down) or click a face to choose it (mode "material").
// three.js only; it knows nothing about the house editor. The model comes from model.mjs (partMesh gives each part's mesh).
import * as THREE from "three";
import { partMesh, partUv, faceOfTriangle, faceColor, faceMaterial } from "./model.mjs";
import { rayPlane, dragTarget, rectsOverlap, screenRect, slideAlong, turnAngle, snapAngle, SNAP, ANGLE_STEP } from "./drag.mjs";
import { pivotOf, isHidden } from "./model.mjs";
import { standardParams } from "./materialLook.mjs";
import { weatherProfiles, weatherBounds, weatherUv, weatherMaskPixels, weatherShader } from "./weatherMask.mjs";
import { skyEnvironment } from "./skyEnv.mjs";
import { meshFaceIds, meshEdges, edgeEnds } from "./mesh.mjs";

/** Mounts a view on canvas. show(model, selectedId, selectedFace) draws the parts; onPick(id | null, faceId | null) is told which part and face was clicked
 * (in mode "object" no face: the part only; {add} is true with shift or ctrl held: the part is added to the choice or taken out of it); onSelect(ids, add) is told which parts a rectangle dragged
 * over empty space with shift or ctrl held took in; onSlide(ids, [dx, dy, dz]) and onTurn(ids, axis, degrees, pivot) are told what the handles at the middle of the choice did (arrows slide along an axis, rings turn about one); edit (the 4th argument of show: {kind: "vertex" | "edge" | "face", sel: ids (an edge is an edgeId)} for the one chosen part, a mesh part) draws its vertices and edges and picks vertices or faces instead of parts: onEditPick(ids, add) is told what a click or a rectangle took, onEditSlide([dx, dy, dz]) how far the arrow handle moved the choice (world axes); with edit.slideDir (a world vector) one orange arrow along it takes the place of the axis arrows and onEditSlideLoop(metres) is told how far it was dragged (sliding a loop of edges); selectedId may be a list of ids (all are outlined, and dragging one of them moves them all); onMoveEnd(id, {x, y, z}) is told where a part was dragged to, when the mouse is let go; setMode("object" | "material"); dispose() frees it. */
export function createBuilderView(canvas, {onPick = () => {}, onMoveEnd = () => {}, onSelect = () => {}, onSlide = () => {}, onTurn = () => {}, onEditPick = () => {}, onEditSlide = () => {}, onEditSlideLoop = () => {}, onEditTurn = () => {}, onEditScale = () => {}, onScale = () => {}, onEditExtrude = () => {}} = {}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9ece4);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8a72, 0.4));
  scene.environment = skyEnvironment(renderer);   // (something for shiny and metal surfaces to reflect)
  const sun = new THREE.DirectionalLight(0xffffff, 0.7);
  sun.position.set(6, 10, 8); scene.add(sun);
  scene.add(new THREE.GridHelper(40, 40, 0x8a9484, 0xc4cabd));
  // the axes: x red, y green (up), z blue, with a letter at each tip
  scene.add(new THREE.AxesHelper(2));
  for (const [text, color, pos] of [["X", "#d33", [2.35, 0, 0]], ["Y", "#2a2", [0, 2.35, 0]], ["Z", "#33d", [0, 0, 2.35]]]) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"); x.fillStyle = color; x.font = "bold 52px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 32, 34);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), depthTest: false, transparent: true}));
    label.position.set(...pos); label.scale.set(0.5, 0.5, 1); scene.add(label);
  }
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
  const group = new THREE.Group(); scene.add(group);
  // the handles: an arrow and a ring for each axis, drawn over the parts, at the middle of the choice and the same size on the screen
  const AXES = {x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}, COLORS = {x: 0xd33333, y: 0x22aa22, z: 0x3333dd};
  const gizmo = new THREE.Group(); gizmo.visible = false; scene.add(gizmo);
  for (const axis of ["x", "y", "z"]) {
    const mat = () => new THREE.MeshBasicMaterial({color: COLORS[axis], depthTest: false, transparent: true, opacity: 0.9});
    const arrow = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), mat()), tip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 12), mat());
    shaft.position.y = 0.45; tip.position.y = 1.05; arrow.add(shaft, tip);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 8, 48), mat());
    if (axis === "x") { arrow.rotation.z = -Math.PI / 2; ring.rotation.y = Math.PI / 2; } else if (axis === "z") { arrow.rotation.x = Math.PI / 2; } else ring.rotation.x = Math.PI / 2;
    for (const [o, kind] of [[arrow, "slide"], [ring, "turn"]]) { o.traverse(c => { c.userData.handle = {kind, axis}; c.renderOrder = 10; }); gizmo.add(o); }
    // the scale handle of the axis (mesh editing): a shaft with a cube on the end
    const cube = new THREE.Group(), cshaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), mat()), cbox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat());
    cshaft.position.y = 0.45; cbox.position.y = 1.0; cube.add(cshaft, cbox);
    if (axis === "x") cube.rotation.z = -Math.PI / 2; else if (axis === "z") cube.rotation.x = Math.PI / 2;
    cube.traverse(c => { c.userData.handle = {kind: "scale", axis}; c.renderOrder = 10; }); gizmo.add(cube);
  }
  {   // the cube in the middle scales every way at once
    const mid = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshBasicMaterial({color: 0xdddddd, depthTest: false, transparent: true, opacity: 0.95}));
    mid.userData.handle = {kind: "scale", axis: "all"}; mid.renderOrder = 10; gizmo.add(mid);
  }
  // the arrow that slides a loop of edges (mesh editing, edit.slideDir): orange, along the way the loop slides
  const loopArrow = new THREE.Group();
  {
    const mat = () => new THREE.MeshBasicMaterial({color: 0xe87722, depthTest: false, transparent: true, opacity: 0.95}), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), mat()), tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.35, 12), mat());
    shaft.position.y = 0.55; tip.position.y = 1.27; loopArrow.add(shaft, tip);
    loopArrow.traverse(c => { c.userData.handle = {kind: "slideloop", axis: "loop"}; c.renderOrder = 10; });
    loopArrow.userData.handle = {kind: "slideloop", axis: "loop"};
    loopArrow.visible = false; gizmo.add(loopArrow);
  }
  // the arrow that pulls chosen faces out (mesh editing, edit.extrudeDir): cyan, along their normal
  const extrudeArrow = new THREE.Group();
  {
    const mat = () => new THREE.MeshBasicMaterial({color: 0x11bbcc, depthTest: false, transparent: true, opacity: 0.95}), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 8), mat()), tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 12), mat());
    shaft.position.y = 0.65; tip.position.y = 1.49; extrudeArrow.add(shaft, tip);
    extrudeArrow.traverse(c => { c.userData.handle = {kind: "extrude", axis: "extrude"}; c.renderOrder = 10; });
    extrudeArrow.visible = false; gizmo.add(extrudeArrow);
  }
  const handleMeshes = () => { const out = []; gizmo.traverse(c => { if (c.userData.handle && c.isMesh && c.visible && c.parent.visible) out.push(c); }); return out; };
  const look = {theta: 0.7, phi: 1.05, dist: 9, target: new THREE.Vector3(0, 1, 0)};
  const RUST_COLOUR = [0.42, 0.2, 0.08];   // (the preview's rust: flat, with the grain of the shader)
  let maskTexture = null;   // (the dirt and moss mask of the model that is drawn)
  let meshes = [], tool = "move", snap = SNAP, angleStep = ANGLE_STEP, wire = false;   // (snap: the step of a move in metres, 0 = none; angleStep: of a turn in degrees)
  const textures = new Map();   // texture id -> THREE.Texture (setTexture)

  function place() {
    const s = Math.sin(look.phi), p = new THREE.Vector3(Math.sin(look.theta) * s, Math.cos(look.phi), Math.cos(look.theta) * s).multiplyScalar(look.dist);
    camera.position.copy(look.target).add(p); camera.lookAt(look.target);
  }
  function render() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    place();
    gizmo.scale.setScalar(look.dist * (tool === "rotate" ? 0.13 : 0.09));   // (a share of the distance to the camera, so the handles stay the same size on the screen: the arrows small enough not to hide the part, the rings, which are alone and have to be grabbed, a little bigger)
    renderer.render(scene, camera);
  }

  /** Draws the project (each face in its own colour); the chosen part gets an outline, the chosen face an orange tint. Keeps the camera where it is. */
  let shown = null, editObj = null;
  function show(model, selectedId, selectedFace = null, edit = null) {
    shown = [model, selectedId, selectedFace, edit]; editObj = null;
    const chosen = (selectedId === null || selectedId === undefined ? [] : [].concat(selectedId)).filter(id => { const q = model.parts.find(x => x.id === id); return q && !isHidden(model, q); });
    for (const m of meshes) { m.geometry.dispose(); [].concat(m.material).forEach(x => x.dispose()); }
    group.clear(); meshes = [];
    // dirt and moss the way the game does them (weatherMask.mjs): a mask picture for the prop, a second uv on every vertex, and the shader of a row that asks for it mixes them in
    maskTexture?.dispose(); maskTexture = null;
    const wprof = weatherProfiles(model), wbounds = wprof ? weatherBounds(model) : null;
    if (wprof) {
      const img = weatherMaskPixels(wprof, wbounds), flipped = new Uint8Array(img.rgba.length);   // (a texture's first row is v = 0, the bottom: the picture is top first)
      for (let y = 0; y < img.height; y++) flipped.set(img.rgba.subarray(y * img.width * 4, (y + 1) * img.width * 4), (img.height - 1 - y) * img.width * 4);
      maskTexture = new THREE.DataTexture(flipped, img.width, img.height, THREE.RGBAFormat); maskTexture.minFilter = THREE.LinearFilter; maskTexture.magFilter = THREE.LinearFilter; maskTexture.needsUpdate = true;
    }
    for (const part of model.parts) {
      if (isHidden(model, part)) continue;   // (hidden in the tree: not drawn, not hit, but still in the model)
      const g = partMesh(part), geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(g.p, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.n, 3));
      const partUvs = partUv(model, part);
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(partUvs, 2));
      geo.setAttribute("uv2", new THREE.Float32BufferAttribute(partUvs, 2));   // (an occlusion map reads the second uv set)   // (in repeats for a face in a textured material)
      if (wprof) geo.setAttribute("maskUv", new THREE.Float32BufferAttribute(weatherUv(model, part, wprof, wbounds), 2));
      geo.setIndex(g.i);
      geo.translate(0, -part.h / 2, 0);   // (a part turns about its middle, which is where the mesh is placed)
      // one material per face (the faces are runs of triangles in the mesh): its texture if it is loaded, else its colour
      const face = faceOfTriangle(part), mats = [];
      for (let t = 0, start = 0; t <= face.length; t++) {
        if (t < face.length && face[t] === face[start]) continue;
        const row = faceMaterial(model, part, face[start]), map = row && row.texture ? textures.get(row.texture.id) : null;
        geo.addGroup(start * 3, (t - start) * 3, mats.length);
        const mat = new THREE.MeshStandardMaterial({wireframe: wire, ...standardParams(row, map, faceColor(model, part, face[start]))});
        if (wprof && row && (row.dirt > 0 || row.moss > 0 || row.rust > 0)) { const colours = {red: wprof.plan.moss === "rust" ? RUST_COLOUR : undefined, blue: wprof.plan.dirt === "rust" ? RUST_COLOUR : undefined}; mat.onBeforeCompile = shader => weatherShader(shader, {value: maskTexture}, colours); mat.customProgramCacheKey = () => "weather" + (colours.red ? "R" : "") + (colours.blue ? "B" : ""); }
        mats.push(mat);
        start = t;
      }
      const mesh = new THREE.Mesh(geo, mats);
      mesh.userData.faces = face;
      mesh.position.set(part.x, part.y + part.h / 2, part.z);
      const rad = d => d * Math.PI / 180;
      mesh.rotation.set(rad(part.rotX), rad(part.rotY), rad(part.rotZ), "YXZ");   // = Ry * Rx * Rz, as turnMatrix in model.mjs
      mesh.userData.id = part.id;
      if (chosen.includes(part.id)) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({color: 0xe87722}));
        mesh.add(edges);
      }
      if (chosen.length === 1 && part.id === chosen[0] && [].concat(selectedFace ?? []).length) {
        const idx = [], faceSet = new Set([].concat(selectedFace)); face.forEach((f, t) => { if (faceSet.has(f)) idx.push(g.i[t * 3], g.i[t * 3 + 1], g.i[t * 3 + 2]); });
        const tint = new THREE.BufferGeometry();
        tint.setAttribute("position", geo.getAttribute("position")); tint.setIndex(idx);
        const over = new THREE.Mesh(tint, new THREE.MeshBasicMaterial({color: 0xe87722, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
        over.raycast = () => {};   // (a click goes to the face under it, not to the tint)
        mesh.add(over);
      }
      if (edit && chosen.length === 1 && part.id === chosen[0] && part.shape === "mesh") { mesh.add(editOverlay(part, edit)); editObj = mesh; mesh.userData.part = part; }
      group.add(mesh); meshes.push(mesh);
    }
    // one set of handles at a time: the arrows to move or the rings to turn (the toolbar's choice); mesh editing only moves
    for (const c of gizmo.children) c.visible = c.userData.handle?.kind === ({move: "slide", rotate: "turn", scale: "scale"}[tool] ?? "none");
    const dirIn = edit && edit.slideDir ? new THREE.Vector3(...edit.slideDir).normalize() : null;
    if (dirIn) { for (const c of gizmo.children) c.visible = c === loopArrow; loopArrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirIn); } else loopArrow.visible = false;
    const exIn = edit && edit.extrudeDir && !dirIn ? new THREE.Vector3(...edit.extrudeDir).normalize() : null;
    if (exIn) { extrudeArrow.visible = true; extrudeArrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exIn); } else extrudeArrow.visible = false;
    const handles = tool !== "none" || !!dirIn || !!exIn;   // (tool "none": no arrows or rings, only a loop cut's own slide arrow)
    gizmo.visible = handles && mode === "object" && chosen.length > 0;
    if (edit) {
      const at = editObj ? editSelectionCentre(editObj, edit) : null;
      gizmo.visible = handles && mode === "object" && !!at; if (at) gizmo.position.copy(at);
    } else if (gizmo.visible) gizmo.position.set(...pivotOf(model, chosen, "centre"));
    render();
  }

  // mesh editing: the vertices (points), the edges (lines) and the chosen faces (a tint) of the part, as children of its mesh so they are placed and turned with it
  const vertsOf = (part, edit) => {
    const f = part.mesh.f, set = new Set();
    if (edit.kind === "face") { for (const q of f) if (edit.sel.includes(q.id)) q.v.forEach(i => set.add(i)); }
    else if (edit.kind === "edge") edit.sel.forEach(id => edgeEnds(id).forEach(i => set.add(i)));
    else edit.sel.forEach(i => set.add(i));
    return set;
  };
  const toObject = (part, m, i) => new THREE.Vector3(m.v[i * 3], m.v[i * 3 + 1] - part.h / 2, m.v[i * 3 + 2]);   // (the mesh is drawn with its middle at the object's origin)
  function editOverlay(part, edit) {
    const m = part.mesh, o = new THREE.Group(), chosenV = vertsOf(part, edit);
    const pos = [], col = [];
    for (let i = 0; i < m.v.length / 3; i++) { const v = toObject(part, m, i); pos.push(v.x, v.y, v.z); const w = edit.soft ? edit.soft[i] || 0 : 0; col.push(...(chosenV.has(i) ? [0.91, 0.47, 0.13] : w > 0 ? [0.1 + 0.8 * w, 0.1 + 0.62 * w, 0.1 + 0.05 * w] : [0.1, 0.1, 0.1])); }   // (a vertex the soft selection reaches is shaded from dark to the chosen colour by its weight)
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const points = new THREE.Points(pg, new THREE.PointsMaterial({size: 9, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true}));
    points.renderOrder = 8; points.raycast = () => {}; o.add(points);
    const lines = [];
    for (const f of m.f) f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length]; lines.push(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]); });
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
    const edges = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({color: 0x222222, depthTest: false, transparent: true, opacity: 0.55}));
    edges.renderOrder = 7; edges.raycast = () => {}; o.add(edges);
    if (edit.kind === "edge" && edit.sel.length) {   // (the chosen edges, in the colour of the choice)
      const hot = [];
      for (const id of edit.sel) { const [a, b] = edgeEnds(id); if (a * 3 + 2 < pos.length && b * 3 + 2 < pos.length) hot.push(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]); }
      const hg = new THREE.BufferGeometry(); hg.setAttribute("position", new THREE.Float32BufferAttribute(hot, 3));
      const chosenEdges = new THREE.LineSegments(hg, new THREE.LineBasicMaterial({color: 0xe87722, depthTest: false, transparent: true}));
      chosenEdges.renderOrder = 9; chosenEdges.raycast = () => {}; o.add(chosenEdges);
    }
    if (edit.kind === "face") {
      const tri = [];
      for (const f of m.f) if (edit.sel.includes(f.id)) for (let k = 1; k < f.v.length - 1; k++) for (const i of [f.v[0], f.v[k], f.v[k + 1]]) tri.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
      const tint = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({color: 0xe87722, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
      tint.raycast = () => {}; o.add(tint);
    }
    return o;
  }
  /** The middle of the chosen vertices (or of the corners of the chosen faces) in the world, or null for none. */
  function editSelectionCentre(obj, edit) {
    const part = obj.userData.part, set = vertsOf(part, edit);
    if (!set.size) return null;
    obj.updateMatrixWorld(true);
    const c = new THREE.Vector3();
    for (const i of set) c.add(obj.localToWorld(toObject(part, part.mesh, i)));
    return c.multiplyScalar(1 / set.size);
  }
  const screenOf = v => { const p = v.clone().project(camera), r = canvas.getBoundingClientRect(); return {x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, behind: p.z > 1}; };
  /** The vertex numbers (kind "vertex") or face ids (kind "face", by the middle of the face) whose screen position is within the rectangle a-b (client pixels). */
  function editInside(a, b) {
    const part = editObj.userData.part, m = part.mesh, r = rectOf(a, b), out = [];
    editObj.updateMatrixWorld(true);
    const at = i => screenOf(editObj.localToWorld(toObject(part, m, i)));
    const inRect = s => !s.behind && s.x >= r.x0 && s.x <= r.x1 && s.y >= r.y0 && s.y <= r.y1;
    if (shown[3].kind === "vertex") { for (let i = 0; i < m.v.length / 3; i++) if (inRect(at(i))) out.push(i); return out; }
    if (shown[3].kind === "edge") { for (const e of meshEdges(m)) if (edgeEnds(e.id).every(i => inRect(at(i)))) out.push(e.id); return out; }
    for (const f of m.f) {
      const pts = f.v.map(at), cx = pts.reduce((s, q) => s + q.x, 0) / pts.length, cy = pts.reduce((s, q) => s + q.y, 0) / pts.length;
      if (!pts.some(q => q.behind) && cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1) out.push(f.id);
    }
    return out;
  }
  /** The vertex (kind "vertex": the nearest within 12 px) or the face (kind "face": the one under the mouse) at a click. */
  function editPickAt(e) {
    const part = editObj.userData.part, m = part.mesh;
    editObj.updateMatrixWorld(true);
    if (shown[3].kind === "vertex") {
      let best = null, bestD = 12;
      for (let i = 0; i < m.v.length / 3; i++) { const s = screenOf(editObj.localToWorld(toObject(part, m, i))); if (s.behind) continue; const d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < bestD) { best = i; bestD = d; } }
      return best;
    }
    if (shown[3].kind === "edge") {   // (the edge whose line on the screen is nearest the click, within 8 px)
      let best = null, bestD = 8;
      const sc = i => screenOf(editObj.localToWorld(toObject(part, m, i)));
      for (const ed of meshEdges(m)) {
        const [a, b] = edgeEnds(ed.id), p = sc(a), q = sc(b);
        if (p.behind || q.behind) continue;
        const dx = q.x - p.x, dy = q.y - p.y, len2 = dx * dx + dy * dy, t = len2 ? Math.max(0, Math.min(1, ((e.clientX - p.x) * dx + (e.clientY - p.y) * dy) / len2)) : 0;
        const d = Math.hypot(p.x + t * dx - e.clientX, p.y + t * dy - e.clientY);
        if (d < bestD) { best = ed.id; bestD = d; }
      }
      return best;
    }
    const hit = rayOf(e).intersectObject(editObj, false)[0];
    return hit ? meshFaceIds(m)[hit.faceIndex] ?? null : null;
  }

  /** A texture to draw faces with: the picture as RGBA (top row first, as a DDS decodes), repeating. Call show() again afterwards. */
  function setTexture(id, {width, height, rgba, normal, rough, metal, ao}) {
    const make = pixels => {
      const flipped = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) flipped.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);   // (v goes up, a picture's first row is its top)
      const tex = new THREE.DataTexture(flipped, width, height, THREE.RGBAFormat);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.needsUpdate = true;
      return tex;
    };
    const tex = make(rgba); tex.userData = {};   // (three r128's Texture has no userData of its own)
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) { tex.userData.hasAlpha = true; break; }   // (holes: the material cuts them out)
    if (normal) tex.userData.normal = make(normal);   // (a realistic material: its normal and roughness maps go with the picture)
    if (rough) tex.userData.rough = make(rough);
    if (ao) tex.userData.ao = make(ao);
    if (metal) tex.userData.metal = make(metal);   // (a metalness map: where the metal is; the row's Metal is how much)
    const old = textures.get(id); old?.dispose(); old?.userData.normal?.dispose(); old?.userData.rough?.dispose(); old?.userData.metal?.dispose(); old?.userData.ao?.dispose();
    textures.set(id, tex);
  }
  const hasTexture = id => textures.has(id);

  /** Looks at everything: the camera is put back so the whole project is in view. */
  function frame(model) {
    const box = new THREE.Box3();
    for (const m of group.children) { m.updateMatrixWorld(true); box.expandByObject(m); }
    if (!model.parts.length || box.isEmpty()) { look.target.set(0, 1, 0); look.dist = 9; render(); return; }
    box.getCenter(look.target);
    look.dist = Math.max(3, box.getSize(new THREE.Vector3()).length() * 1.7);
    render();
  }

  // orbit: drag; zoom: wheel; a press that hardly moves is a click; in mode "object" a press on a part drags the part (on the ground, with shift up and down)
  let mode = "object", drag = null;
  const rayOf = e => {
    const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    return ray;
  };
  const down = e => {
    canvas.setPointerCapture(e.pointerId); drag = {x: e.clientX, y: e.clientY, moved: 0, part: null, add: undefined, marquee: null};
    if (e.button !== 0) { drag.nav = e.button === 1 ? "pan" : "orbit"; e.preventDefault(); return; }   // (right button turns the view, middle button slides it; the left one picks and moves)
    if (mode !== "object" || !shown) return;
    const grab = gizmo.visible ? rayOf(e).intersectObjects(handleMeshes(), false)[0] : null;
    if (grab) {
      const ids = [].concat(shown[1] ?? []), r = rayOf(e).ray, centre = gizmo.position.toArray();
      drag.handle = {...grab.object.userData.handle, edit: !!shown[3], dir: shown[3] && (grab.object.userData.handle.kind === "extrude" ? shown[3].extrudeDir : shown[3].slideDir) ? new THREE.Vector3(...(grab.object.userData.handle.kind === "extrude" ? shown[3].extrudeDir : shown[3].slideDir)).normalize().toArray() : null, ids, centre, start: {origin: r.origin.toArray(), dir: r.direction.toArray()}, by: 0, px: [e.clientX, e.clientY],
        was: meshes.filter(m => ids.includes(m.userData.id)).map(m => ({m, pos: m.position.clone(), quat: m.quaternion.clone(), base: m.matrix.clone()}))};
      return;
    }
    if (shown[3] && editObj) {   // (mesh editing: a click takes a vertex or a face of the part, a rectangle with shift or ctrl takes several; no part is chosen or moved)
      drag.edit = true; drag.add = e.shiftKey || e.ctrlKey || e.metaKey;
      if (drag.add) drag.marquee = {x: e.clientX, y: e.clientY};
      return;
    }
    const hit = rayOf(e).intersectObjects(meshes, false)[0], part = hit && shown[0].parts.find(p => p.id === hit.object.userData.id);
    if (!part) { if (e.shiftKey || e.ctrlKey || e.metaKey) drag.marquee = {x: e.clientX, y: e.clientY}; return; }
    const chosen = [].concat(shown[1] ?? []), add = e.shiftKey || e.ctrlKey || e.metaKey;
    // shift or ctrl on a part that is not chosen only adds it (on release); on one that is chosen a click takes it out and a drag moves them all; without them a part is chosen as it is taken,
    // so it can be chosen and moved in one go (a part in a group of chosen ones keeps the group, and a click on it alone chooses it only)
    if (add && !chosen.includes(part.id)) { drag.add = part.id; return; }
    if (!add && !chosen.includes(part.id)) onPick(part.id, null, {add: false});
    const group = chosen.includes(part.id) && chosen.length > 1 ? chosen : [part.id];
    drag.part = {id: part.id, h: part.h, at: [part.x, part.y, part.z], start: [part.x, part.y, part.z], from: hit.point.toArray(), vertical: false, current: null, add, group,
      others: group.filter(id => id !== part.id).map(id => { const q = shown[0].parts.find(x => x.id === id); return q && {id, h: q.h, start: [q.x, q.y, q.z]}; }).filter(Boolean)};
  };
  // a rectangle dragged over empty space with shift or ctrl held (an element over the view)
  let box = null;
  const rectOf = (a, b) => ({x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y)});
  function drawBox(a, b) {
    if (!box) {
      box = document.createElement("div");
      Object.assign(box.style, {position: "absolute", border: "1px solid #e87722", background: "rgba(232,119,34,0.15)", pointerEvents: "none", zIndex: 2});
      canvas.parentElement?.appendChild(box);
    }
    const p = canvas.parentElement.getBoundingClientRect(), r = rectOf(a, b);
    Object.assign(box.style, {left: `${r.x0 - p.left}px`, top: `${r.y0 - p.top}px`, width: `${r.x1 - r.x0}px`, height: `${r.y1 - r.y0}px`, display: "block"});
  }
  const dropBox = () => { box?.remove(); box = null; };
  /** The parts whose screen rectangle (their bounding box seen from the camera) meets the one dragged, a and b the corners in client pixels. */
  function inside(a, b) {
    const c = canvas.getBoundingClientRect(), r = rectOf(a, b), out = [];
    for (const m of meshes) {
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m), pts = [];
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(camera);
        if (v.z > 1) continue;   // (behind the camera)
        pts.push([c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height]);
      }
      if (pts.length && rectsOverlap(screenRect(pts), r)) out.push(m.userData.id);
    }
    return out;
  }
  // a handle is being dragged: the chosen parts and the handles follow the mouse (the model changes when the mouse is let go)
  const dragHandle = (e, h) => {
    const r = rayOf(e).ray, now = {origin: r.origin.toArray(), dir: r.direction.toArray()};
    if (h.kind === "slideloop" || h.kind === "extrude") {
      if (h.dir) h.by = slideAlong(now, h.start, h.centre, h.dir, snap);
      const d = (h.dir || [0, 0, 0]).map(v => v * h.by);
      gizmo.position.set(...h.centre.map((v, i) => v + d[i]));
    } else if (h.kind === "slide") {
      h.by = slideAlong(now, h.start, h.centre, AXES[h.axis], snap);
      const d = AXES[h.axis].map(v => v * h.by);
      for (const w of h.was) w.m.position.copy(w.pos).add(new THREE.Vector3(...d));
      gizmo.position.set(...h.centre.map((v, i) => v + d[i]));
    } else if (h.kind === "scale") {
      // a factor from how far the mouse went along the axis (the cube in the middle: right and up on the screen), shown by stretching the part about the middle of the choice
      const tip = gizmo.scale.x * 1.0;
      h.by = h.axis === "all" ? Math.exp(((e.clientX - h.px[0]) - (e.clientY - h.px[1])) * 0.005) : Math.max(0.05, (tip + slideAlong(now, h.start, h.centre, AXES[h.axis], 0.0001)) / tip);
      h.by = Math.round(h.by * 100) / 100;
      const d = h.axis === "all" ? null : new THREE.Vector3(...AXES[h.axis]), c = new THREE.Vector3(...h.centre);
      const S = d ? new THREE.Matrix4().set(1 + (h.by - 1) * d.x * d.x, (h.by - 1) * d.x * d.y, (h.by - 1) * d.x * d.z, 0, (h.by - 1) * d.y * d.x, 1 + (h.by - 1) * d.y * d.y, (h.by - 1) * d.y * d.z, 0, (h.by - 1) * d.z * d.x, (h.by - 1) * d.z * d.y, 1 + (h.by - 1) * d.z * d.z, 0, 0, 0, 0, 1) : new THREE.Matrix4().makeScale(h.by, h.by, h.by);
      const M = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(S).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      for (const w of h.was) { w.m.matrixAutoUpdate = false; w.m.matrix.copy(M).multiply(w.base); w.m.matrixWorldNeedsUpdate = true; }
    } else {
      const a = turnAngle(now, h.start, h.centre, h.axis);
      if (a === null) return;
      h.by = snapAngle(a, angleStep);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...AXES[h.axis]), h.by * Math.PI / 180), c = new THREE.Vector3(...h.centre);
      for (const w of h.was) { w.m.position.copy(w.pos).sub(c).applyQuaternion(q).add(c); w.m.quaternion.copy(q).multiply(w.quat); }
    }
    render();
  };
  const dragPart = (e, p) => {
    const vertical = e.shiftKey, ray = rayOf(e);
    // the plane the mouse moves in: the ground through where the part was taken, or (shift) a wall facing the camera
    const dir = camera.getWorldDirection(new THREE.Vector3()), normal = vertical ? [-dir.x, 0, -dir.z] : [0, 1, 0];
    if (vertical && Math.hypot(normal[0], normal[2]) < 1e-6) return;
    const now = rayPlane(ray.ray.origin.toArray(), ray.ray.direction.toArray(), p.from, normal);
    if (!now) return;
    if (vertical !== p.vertical) { p.vertical = vertical; p.start = p.current || p.start; p.from = now; return; }   // (shift pressed or let go: carry on from here)
    p.current = dragTarget(p.start, p.from, now, vertical, snap);
    const mesh = meshes.find(m => m.userData.id === p.id);
    if (mesh) mesh.position.set(p.current[0], p.current[1] + p.h / 2, p.current[2]);
    // the other chosen parts go the same way
    const by = p.current.map((v, i) => v - p.at[i]);
    for (const o of p.others) { const m2 = meshes.find(m => m.userData.id === o.id); if (m2) m2.position.set(o.start[0] + by[0], o.start[1] + by[1] + o.h / 2, o.start[2] + by[2]); }
    render();
  };
  const move = e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.nav === "pan") {
      const k = 2 * look.dist * Math.tan(camera.fov * Math.PI / 360) / canvas.clientHeight, right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      look.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k); render(); return;
    }
    if (drag.handle) { if (drag.moved >= 2) dragHandle(e, drag.handle); return; }
    if (drag.marquee) { if (drag.moved >= 4) drawBox(drag.marquee, {x: e.clientX, y: e.clientY}); return; }
    if (drag.part) { if (drag.moved >= 4) { canvas.style.cursor = "move"; dragPart(e, drag.part); } return; }
    look.theta -= dx * 0.008; look.phi = Math.min(Math.PI - 0.05, Math.max(0.05, look.phi - dy * 0.008));
    render();
  };
  const up = e => {
    if (!drag) return;
    if (drag.nav) { drag = null; return; }
    const handle = drag.handle;
    if (handle) {
      drag = null;
      if (handle.by === 0 || (handle.kind === "scale" && handle.by === 1)) { if (shown) show(...shown); return; }
      if (handle.edit) { if (handle.kind === "slideloop") onEditSlideLoop(handle.by); else if (handle.kind === "extrude") { onEditExtrude(handle.by); if (shown) show(...shown); } else if (handle.kind === "slide") onEditSlide(AXES[handle.axis].map(v => v * handle.by)); else if (handle.kind === "turn") onEditTurn(handle.axis, handle.by); else if (handle.kind === "scale") { onEditScale(handle.axis, handle.by); if (shown) show(...shown); } return; }
      if (handle.kind === "scale") { onScale(handle.ids, handle.axis, handle.by, handle.centre); if (shown) show(...shown); return; }
      if (handle.kind === "slide") onSlide(handle.ids, AXES[handle.axis].map(v => v * handle.by)); else onTurn(handle.ids, handle.axis, handle.by, handle.centre);
      return;
    }
    const click = drag.moved < 4, moved = drag.part && drag.part.current, part = drag.part, add = drag.add, marquee = drag.marquee, editing = drag.edit; drag = null; canvas.style.cursor = ""; dropBox();
    if (editing && shown && shown[3] && editObj) {
      if (marquee && !click) { onEditPick(editInside(marquee, {x: e.clientX, y: e.clientY}), true); return; }
      if (click) { const hit = editPickAt(e); onEditPick(hit === null ? [] : [hit], !!add && hit !== null); }
      return;
    }
    if (marquee && !click) { onSelect(inside(marquee, {x: e.clientX, y: e.clientY}), true); return; }
    if (add !== undefined && click) { onPick(add, null, {add: true}); return; }
    if (part && click && part.add) { onPick(part.id, null, {add: true}); return; }   // (a click on a chosen part with shift or ctrl takes it out)
    if (part && click && part.group.length > 1) { onPick(part.id, null, {add: false}); return; }   // (a click on one of a group chooses it alone)
    if (moved) { onMoveEnd(part.id, {x: moved[0], y: moved[1], z: moved[2]}); return; }
    if (!click && part) { if (shown) show(...shown); return; }   // (taken and put back where it was: draw it there again)
    if (!click) return;
    const hit = rayOf(e).intersectObjects(meshes, false)[0];
    onPick(hit ? hit.object.userData.id : null, hit && mode === "material" ? hit.object.userData.faces[hit.faceIndex] ?? null : null, {add: mode === "material" && (e.shiftKey || e.ctrlKey || e.metaKey)});   // (shift or ctrl in Material: adds the face to the faces chosen)
  };
  const wheel = e => { e.preventDefault(); look.dist = Math.min(200, Math.max(0.5, look.dist * Math.exp(e.deltaY * 0.001))); render(); };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up);
  canvas.addEventListener("wheel", wheel, {passive: false});
  const noMenu = e => e.preventDefault(); canvas.addEventListener("contextmenu", noMenu);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(render) : null;
  if (ro) ro.observe(canvas);
  render();

  return {
    // A small picture for the project list (the server refuses a data URL over 300 KB, which a full-size canvas on a big or retina window is).
    show, frame, setTexture,
    /** The steps a move and a turn snap to (metres, 0 = free; degrees, 0 = free) and whether the parts are drawn as wires: the toolbar's settings. */
    setSnap(move, angle) { snap = Math.max(0, move); angleStep = Math.max(0, angle); },
    /** Which handles are shown: "move" (the arrows), "rotate" (the rings) or "none". */
    setTool(name) { tool = name === "rotate" ? "rotate" : name === "scale" ? "scale" : name === "none" ? "none" : "move"; if (shown) show(...shown); },
    setWireframe(on) { wire = !!on; if (shown) show(...shown); },
    /** Looks at the project from "front" (along -z), "side" (from +x), "top" or "corner" (the start view), keeping the distance. */
    setLook(name) {
      const l = {front: [0, Math.PI / 2], side: [Math.PI / 2, Math.PI / 2], top: [0, 0.05], corner: [0.7, 1.05]}[name];
      if (l) { look.theta = l[0]; look.phi = l[1]; render(); }
    }, hasTexture, setMode: m => { mode = m === "material" ? "material" : "object"; gizmo.visible = gizmo.visible && mode === "object"; }, snapshot: () => {
      try {
        render();
        const W = 480, H = 300, c = document.createElement("canvas"); c.width = W; c.height = H;
        const k = Math.max(W / canvas.width, H / canvas.height), sw = W / k, sh = H / k;
        c.getContext("2d").drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, W, H);
        return c.toDataURL("image/jpeg", 0.8);
      } catch { return null; }
    },
    /** A square picture (size px) of the middle of the view, without the selection marks, as pixels {width, height, rgba}: the shop picture and icon of the game mod (made into DDS by the page). */
    picture: size => new Promise(resolve => {
      try {
        const keep = shown; if (keep) show(keep[0], null, null, null);
        render();
        const c = document.createElement("canvas"); c.width = c.height = size;
        const side = Math.min(canvas.width, canvas.height), x = c.getContext("2d");
        x.fillStyle = "#e9ece4"; x.fillRect(0, 0, size, size);
        x.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, size, size);
        if (keep) show(keep[0], keep[1], keep[2], keep[3]);
        resolve({width: size, height: size, rgba: x.getImageData(0, 0, size, size).data});
      } catch { resolve(null); }
    }),
    dispose() {
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("wheel", wheel); canvas.removeEventListener("contextmenu", noMenu); if (ro) ro.disconnect();
      for (const m of meshes) { m.geometry.dispose(); [].concat(m.material).forEach(x => x.dispose()); }
      for (const t of textures.values()) { t.dispose(); t.userData.normal?.dispose(); t.userData.rough?.dispose(); t.userData.metal?.dispose(); t.userData.ao?.dispose(); }
      scene.environment?.dispose(); maskTexture?.dispose();
      renderer.dispose();
    },
  };
}
