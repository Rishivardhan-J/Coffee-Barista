// Procedural 3D coffee scene (Three.js). Loaded lazily only for the 3D themes.
import * as THREE from "three";
import { createBrewDirector } from "./brew3d.js";

const VARIANTS = {
  night3d: { bg: 0x0c0806, fog: 0x0c0806, key: 0xffc58a, keyI: 90, rim: 0x6aa0ff, rimI: 35, amb: 0.35, cup: 0xf4ece2, coffee: 0x3a1f10, bean: 0x2a1509, table: 0x20140d, steam: 0xfff1e0 },
  latte3d: { bg: 0xe9d5bd, fog: 0xe9d5bd, key: 0xfff0d8, keyI: 110, rim: 0xffb36b, rimI: 40, amb: 0.9, cup: 0xfffaf2, coffee: 0x8a5a38, bean: 0x5a3320, table: 0xc9a77f, steam: 0xffffff },
};

export function createScene(container, variantName) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 3.2, 9);

  const amb = new THREE.AmbientLight(0xffffff, 0.5);
  const key = new THREE.SpotLight(0xffffff, 80, 40, 0.5, 0.6, 1.5);
  key.position.set(-4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  const rim = new THREE.PointLight(0xffffff, 30, 30);
  rim.position.set(5, 3, -4);
  scene.add(amb, key, rim);

  // --- Cup (lathe) ---
  const cupMat = new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
  const profile = [[0, 0], [0.9, 0], [1.15, 0.1], [1.45, 0.9], [1.6, 1.9], [1.62, 2.05], [1.5, 2.05], [1.45, 1.9], [1.3, 0.95], [1.0, 0.25], [0, 0.2]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), cupMat);
  cup.castShadow = true;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.14, 20, 40, Math.PI * 1.25), cupMat);
  handle.position.set(1.5, 1.15, 0); handle.rotation.z = -Math.PI * 0.62; handle.castShadow = true;
  const saucer = new THREE.Mesh(new THREE.LatheGeometry(
    [[0, 0], [2.5, 0], [2.7, 0.12], [2.8, 0.18], [2.6, 0.16], [1.2, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 64), cupMat);
  saucer.receiveShadow = true;
  const coffeeMat = new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 0.6 });
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(1.5, 64), coffeeMat);
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 1.7; coffee.scale.setScalar(0.93);

  const cupGroup = new THREE.Group();
  cup.position.y = 0.18; handle.position.y += 0.18; coffee.position.y += 0.18;
  cupGroup.add(saucer, cup, handle, coffee);
  scene.add(cupGroup);

  // Table
  const table = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x20140d, roughness: 0.7 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -0.6; table.receiveShadow = true;
  scene.add(table);

  // --- Steam sprites ---
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"); const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,.6)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const steamTex = new THREE.CanvasTexture(c);
  const steam = [];
  for (let i = 0; i < 22; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData = { t: Math.random(), sp: 0.12 + Math.random() * 0.1, ox: (Math.random() - 0.5) * 1.2 };
    steam.push(s); cupGroup.add(s);
  }

  // --- Floating beans ---
  const beanGeo = new THREE.SphereGeometry(0.22, 16, 12); beanGeo.scale(1, 0.65, 0.7);
  const beanMat = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  const beans = [];
  for (let i = 0; i < 28; i++) {
    const b = new THREE.Mesh(beanGeo, beanMat);
    const r = 4 + Math.random() * 7, a = Math.random() * Math.PI * 2;
    b.position.set((Math.random() - 0.5) * 30, -0.3 + Math.random() * 9, -3 - Math.random() * 12);
    b.userData = { sp: 0.1 + Math.random() * 0.25, ph: Math.random() * 6, rot: [Math.random(), Math.random(), Math.random()] };
    const sc = 0.6 + Math.random() * 1.1; b.scale.setScalar(sc);
    beans.push(b); scene.add(b);
  }

  let v = null, brewing = false, intensity = 0.55, fill = 1, running = true, raf = 0, boost = 0, frozen = false;
  const look = new THREE.Vector3(0, 0.6, 0), rest = { x: 0, sc: 1, upp: 0.01 }, idleCam = { x: 0, y: 3 };
  const mouse = { x: 0, y: 0 };

  // Colours/intensities ease toward the target variant so theme switches cross-fade instead of snapping.
  const COLORS = ["bg", "key", "rim", "cup", "coffee", "bean", "table", "steam"];
  const cur = {}, tgt = {};
  COLORS.forEach((k) => { cur[k] = new THREE.Color(); tgt[k] = new THREE.Color(); });
  const num = { keyI: 0, rimI: 0, amb: 0 }, numT = { keyI: 0, rimI: 0, amb: 0 };
  scene.background = cur.bg; scene.fog = new THREE.Fog(0xffffff, 14, 34);
  function applyLook() {
    scene.fog.color.copy(cur.bg); amb.intensity = num.amb; key.color.copy(cur.key); key.intensity = num.keyI;
    rim.color.copy(cur.rim); rim.intensity = num.rimI; cupMat.color.copy(cur.cup); coffeeMat.color.copy(cur.coffee);
    beanMat.color.copy(cur.bean); table.material.color.copy(cur.table); steam.forEach((p) => p.material.color.copy(cur.steam));
  }
  function ease(k) {
    COLORS.forEach((c) => cur[c].lerp(tgt[c], k));
    for (const n in num) num[n] += (numT[n] - num[n]) * k;
    applyLook();
  }
  function setVariant(name, instant = false) {
    v = VARIANTS[name] || VARIANTS.latte3d;
    COLORS.forEach((c) => tgt[c].setHex(v[c]));
    numT.keyI = v.keyI; numT.rimI = v.rimI; numT.amb = v.amb;
    if (instant || reduce) { ease(1); if (reduce) renderer.render(scene, camera); }
  }
  setVariant(variantName, true);

  const DIST = 14;
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h); camera.aspect = w / h;
    if (!frozen) camera.position.set(0, 3, DIST);
    camera.updateProjectionMatrix();
    // Fit the cup into the free space beside the 760px content column (or centre it, smaller, on narrow screens).
    const upp = (2 * Math.tan((camera.fov * Math.PI) / 360) * DIST) / h; // world units per pixel
    const free = (w - 760) / 2, wide = free > 260;
    const px = wide ? Math.min(free * 0.92, 520) : w * 0.5, cx = wide ? w - free / 2 : w / 2;
    rest.sc = (px * upp) / 5.6; rest.x = (cx - w / 2) * upp; rest.upp = upp;
    if (!frozen) { cupGroup.scale.setScalar(rest.sc); cupGroup.position.set(rest.x, -0.6, 0); }
    if (reduce) renderer.render(scene, camera);
  }
  const onMove = (e) => { mouse.x = (e.clientX / innerWidth - 0.5) * 2; mouse.y = (e.clientY / innerHeight - 0.5) * 2; };
  const onTilt = (e) => { if (e.gamma != null) { mouse.x = Math.max(-1, Math.min(1, e.gamma / 30)); mouse.y = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); } };
  const onVis = () => { if (document.hidden) stop(); else start(); };
  addEventListener("resize", resize); addEventListener("pointermove", onMove);
  addEventListener("deviceorientation", onTilt); document.addEventListener("visibilitychange", onVis);
  resize();

  const director = createBrewDirector({
    cupGroup, coffee, coffeeMat, beanGeo, beanMat, key, camera, look, rest, cur, dotTex: steamTex,
    variantName: () => (v === VARIANTS.night3d ? "night3d" : "latte3d"),
    setBoost: (b) => { boost = b; }, onDone: () => { fill = 1; },
  });

  const clock = new THREE.Clock();
  let tAcc = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (frozen) { renderer.render(scene, camera); return; } // debug: hold the stepped frame on screen
    tick(Math.min(clock.getDelta(), 0.05), true);
  }
  function tick(dt, draw) {
    tAcc += dt; const t = tAcc;
    ease(Math.min(1, dt * 4));
    const target = brewing ? 1 : 0.55;
    intensity += (target - intensity) * 0.05;
    idleCam.x += (mouse.x * 1.4 - idleCam.x) * 0.04; idleCam.y += (3 - mouse.y * 0.8 - idleCam.y) * 0.04;
    camera.position.set(idleCam.x, idleCam.y, DIST); look.set(0, 0.6, 0);
    cupGroup.position.set(rest.x, -0.6, 0); cupGroup.scale.setScalar(rest.sc);
    cupGroup.rotation.set(0, Math.sin(t * 0.3) * 0.3 + mouse.x * 0.2, 0);
    if (!director.update(dt, t, mouse)) {
      // Idle: coffee surface gently "fills" while a plain loading state is shown.
      fill += ((brewing ? 0.82 + 0.18 * Math.sin(t * 3) : 1) - fill) * 0.06;
      coffee.position.y = 0.18 + 1.2 + 0.5 * fill;
    }
    camera.lookAt(look);
    const steamLvl = Math.max(0, intensity + boost);
    steam.forEach((s) => {
      const d = s.userData; d.t = (d.t + dt * d.sp * (0.6 + steamLvl)) % 1;
      s.position.set(d.ox * 0.4 + Math.sin(d.t * 8 + d.ox * 5) * 0.25 * d.t, 2 + d.t * 3.2, Math.cos(d.t * 6 + d.ox * 3) * 0.2);
      s.scale.setScalar(0.4 + d.t * 1.1);
      s.material.opacity = Math.min(0.85, Math.sin(d.t * Math.PI) * 0.3 * steamLvl);
    });
    beans.forEach((b) => {
      const d = b.userData;
      b.position.y += Math.sin(t * d.sp * 3 + d.ph) * 0.004;
      b.rotation.x += d.rot[0] * dt * 0.6; b.rotation.y += d.rot[1] * dt * 0.6; b.rotation.z += d.rot[2] * dt * 0.6;
    });
    if (draw) renderer.render(scene, camera);
  }
  function start() { if (!running || !raf) { running = true; clock.getDelta(); if (reduce) renderer.render(scene, camera); else frame(); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; running = false; }
  if (reduce) { intensity = 0.55; steam.forEach((s) => (s.material.opacity = 0.2)); renderer.render(scene, camera); running = true; }
  else { running = true; frame(); }

  return {
    setVariant,
    setBrewing(b) { brewing = b; if (reduce) renderer.render(scene, camera); },
    /** Cinematic brew show. Unavailable (returns false) with reduced motion. */
    startBrew(opts) { if (reduce) return false; director.start(opts); return true; },
    finishBrew: (ok) => director.finish(ok),
    cancelBrew: () => director.cancel(),
    skipBrew: () => director.skip(),
    get brewState() { return director.state; },
    get debug() { return { cam: camera.position.toArray(), look: look.toArray(), cup: cupGroup.position.toArray(), sc: cupGroup.scale.x, rest: { ...rest }, state: director.state }; },
    /** Debug/testing: pause the render loop and step the simulation deterministically. */
    advance(seconds, step = 1 / 30) { frozen = true; if (!raf) start(); for (let i = 0; i < Math.round(seconds / step); i++) tick(step, false); tick(step, true); },
    dispose() {
      stop();
      removeEventListener("resize", resize); removeEventListener("pointermove", onMove);
      removeEventListener("deviceorientation", onTilt); document.removeEventListener("visibilitychange", onVis);
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.map?.dispose?.(); x.dispose(); }); });
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
