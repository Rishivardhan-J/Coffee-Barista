// Brewing "show": a choreographed 3D sequence (stage-in, bean rain, pour, latte art / crema, reveal)
// that plays in the background scene while the recipe is being generated.
import * as THREE from "three";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eo3 = (t) => 1 - Math.pow(1 - t, 3);
const eio = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eob = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const seg = (t, a, b) => clamp((t - a) / (b - a));
const rnd = (a, b) => a + Math.random() * (b - a);

// Cup geometry in cup space (see scene3d.js): surface height range and inner wall radius.
const BASE = 0.18, BOT = 0.3, TOP = 1.7, SPAWN_TOP = 7.5;
const levelY = (f) => BOT + f * (TOP - BOT);
function innerR(y) {
  if (y <= 0.25) return 0.97;
  if (y <= 0.95) return lerp(1.0, 1.3, (y - 0.25) / 0.7) - 0.03;
  return lerp(1.3, 1.45, clamp((y - 0.95) / 0.95)) - 0.03;
}

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createBrewDirector(ctx) {
  const { cupGroup, coffee, coffeeMat, beanGeo, beanMat, key, camera, look, rest, cur, dotTex } = ctx;

  /* ---------- textures ---------- */
  const streakTex = canvasTex(16, 256, (g, w, h) => {
    g.fillStyle = "#b9b9b9"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { const v = 150 + Math.random() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 20 + Math.random() * 90); }
  });
  streakTex.wrapS = streakTex.wrapT = THREE.RepeatWrapping; streakTex.repeat.set(2, 3);
  const heartTex = canvasTex(256, 256, (g, s) => {
    const cx = s / 2, cy = s / 2 + 8, k = 62;
    const heart = (m) => {
      g.beginPath(); g.moveTo(cx, cy + k * 0.95 * m);
      g.bezierCurveTo(cx + k * 1.55 * m, cy - k * 0.05 * m, cx + k * 0.85 * m, cy - k * 1.25 * m, cx, cy - k * 0.5 * m);
      g.bezierCurveTo(cx - k * 0.85 * m, cy - k * 1.25 * m, cx - k * 1.55 * m, cy - k * 0.05 * m, cx, cy + k * 0.95 * m); g.closePath();
    };
    heart(1); g.fillStyle = "rgba(255,246,232,.97)"; g.fill();
    g.lineWidth = 3.5; g.strokeStyle = "rgba(170,112,68,.8)";
    [0.78, 0.56, 0.34].forEach((m) => { heart(m); g.stroke(); });
    g.beginPath(); g.moveTo(cx, cy - k * 0.5); g.lineTo(cx, cy + k * 1.05); g.stroke();
  });
  const cremaTex = canvasTex(256, 256, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, "#e9bb7c"); gr.addColorStop(0.55, "#b97a3e"); gr.addColorStop(1, "#5d3216");
    g.fillStyle = gr; g.beginPath(); g.arc(r, r, r, 0, 7); g.fill(); g.lineWidth = 5;
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = `rgba(255,${200 + ((i * 7) % 40)},140,${0.1 + (i % 3) * 0.06})`; g.beginPath();
      for (let a = 0; a < Math.PI * 3; a += 0.1) { const rr = (a / (Math.PI * 3)) * r * 0.95 + i * 0.6, an = a + i * 0.4; g.lineTo(r + Math.cos(an) * rr, r + Math.sin(an) * rr); }
      g.stroke();
    }
  });

  /* ---------- objects (all live in cup space and hide when idle) ---------- */
  const root = new THREE.Group(); root.visible = false; cupGroup.add(root);

  const N_BEANS = 40;
  const beanMesh = new THREE.InstancedMesh(beanGeo, beanMat, N_BEANS); beanMesh.frustumCulled = false; beanMesh.castShadow = true; root.add(beanMesh);
  const beans = Array.from({ length: N_BEANS }, () => ({}));
  const dummy = new THREE.Object3D();

  const streamGeo = new THREE.CylinderGeometry(0.75, 1, 1, 28, 1, true);
  const mkStream = (color) => new THREE.Mesh(streamGeo, new THREE.MeshStandardMaterial({ color, map: streakTex.clone(), roughness: 0.12, metalness: 0.05, side: THREE.DoubleSide, transparent: true, opacity: 0.96 }));
  const stream = mkStream(0x4a2915), milk = mkStream(0xfff6e8);
  milk.material.emissive.setHex(0xffe9cf); milk.material.emissiveIntensity = 0.55;
  [stream, milk].forEach((m) => { m.material.map.wrapS = m.material.map.wrapT = THREE.RepeatWrapping; m.material.map.repeat.set(2, 3); m.material.map.needsUpdate = true; m.visible = false; root.add(m); });

  const ripples = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; root.add(m); return m;
  });
  const art = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ map: heartTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  art.rotation.x = -Math.PI / 2; art.visible = false; root.add(art);

  const N_DROPS = 70;
  const dropGeo = new THREE.BufferGeometry(); dropGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N_DROPS * 3), 3));
  const dropMat = new THREE.PointsMaterial({ color: 0x3b2012, size: 0.2, map: dotTex, transparent: true, depthWrite: false, opacity: 0.95 });
  const dropPts = new THREE.Points(dropGeo, dropMat); dropPts.frustumCulled = false; root.add(dropPts);
  const drops = Array.from({ length: N_DROPS }, () => ({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0 }));

  const N_SPARK = 150;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N_SPARK * 3), 3));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N_SPARK * 3), 3));
  const sparkMat = new THREE.PointsMaterial({ size: 0.22, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const sparkPts = new THREE.Points(sparkGeo, sparkMat); sparkPts.frustumCulled = false; root.add(sparkPts);
  const sparks = Array.from({ length: N_SPARK }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color() }));

  /* ---------- state ---------- */
  let state = "idle", time = 0, tState = 0, pending = null, resolved = false;
  let PH = null, surprise = false, onPhase = null, phaseIdx = -1, latte = true;
  let thick = 0, milkThick = 0, fillHold = 0, fillNow = 1, dropAcc = 0, sparkled = false;
  const dark = new THREE.Color(0x2a140a), tmp = new THREE.Color(), v3 = new THREE.Vector3();

  const setPhase = (i) => { if (i !== phaseIdx) { phaseIdx = i; onPhase?.(i); } };
  const fillAt = (tm) => {
    if (tm < 0.5) return 1 - eo3(tm / 0.5);
    if (tm < PH.p0) return 0;
    if (tm < PH.p1) return 0.78 * eio(seg(tm, PH.p0, PH.p1));
    if (tm < PH.f1) return lerp(0.78, 1, eo3(seg(tm, PH.p1, PH.f1)));
    return 1;
  };

  function start(opts = {}) {
    surprise = !!opts.surprise; onPhase = opts.onPhase || null; phaseIdx = -1;
    const T0 = surprise ? 1.3 : 0;
    PH = { g0: 0.5 + T0, g1: 1.45 + T0, p0: 1.35 + T0, p1: 2.95 + T0, f1: 3.7 + T0, min: 3.8 + T0 };
    latte = ctx.variantName() === "latte3d";
    stream.material.color.setHex(latte ? 0x4a2915 : 0x2a140a);
    art.material.map = latte ? heartTex : cremaTex; art.material.needsUpdate = true;
    state = "run"; time = 0; tState = 0; pending = null; resolved = false; thick = milkThick = 0; fillNow = 1; sparkled = false; dropAcc = 0;
    root.visible = true; art.visible = false; ripples.forEach((r) => (r.visible = false)); stream.visible = milk.visible = false;
    beans.forEach((b) => {
      const into = Math.random() < 0.72, r = into ? rnd(0, 0.95) : rnd(1.95, 2.55), a = rnd(0, 6.283);
      Object.assign(b, { t0: PH.g0 + Math.random() * 0.85, into, x: Math.cos(a) * r, z: Math.sin(a) * r, y: SPAWN_TOP + rnd(0, 1.6), vx: into ? rnd(-0.1, 0.1) : rnd(-0.3, 0.3), vy: -rnd(0, 1.5), vz: into ? rnd(-0.1, 0.1) : rnd(-0.3, 0.3),
        s: rnd(0.9, 1.35), rx: rnd(-6, 6), ry: rnd(-6, 6), rz: rnd(-6, 6), ex: rnd(0, 6), ey: rnd(0, 6), ez: rnd(0, 6), shrink: 0, fade: 0, bounces: 0, dead: false });
    });
    drops.forEach((d) => { d.life = 0; d.y = -99; });
    sparks.forEach((s) => { s.life = 0; });
    setPhase(0);
  }

  function emitDrop(sy) {
    const d = drops.find((x) => x.life <= 0); if (!d) return;
    d.life = rnd(0.35, 0.7); d.x = rnd(-0.12, 0.12); d.z = rnd(-0.12, 0.12); d.y = sy + 0.02;
    d.vx = rnd(-1.1, 1.1); d.vz = rnd(-1.1, 1.1); d.vy = rnd(1.4, 3.4);
  }
  function burst() {
    sparkled = true;
    sparks.forEach((s) => {
      const a = rnd(0, 6.283), up = rnd(0.2, 1), sp = rnd(1.6, 4.8);
      s.life = s.max = rnd(0.9, 1.5); s.x = rnd(-0.6, 0.6); s.y = 2.2; s.z = rnd(-0.6, 0.6);
      s.vx = Math.cos(a) * sp * (1 - up * 0.4); s.vz = Math.sin(a) * sp * (1 - up * 0.4); s.vy = sp * (0.5 + up);
      s.c.setHex([0xffd9a0, 0xffc27a, 0xfff2d6, 0xffa95c][(Math.random() * 4) | 0]);
    });
  }

  function finish(ok) {
    if (state === "idle" || state === "return") return Promise.resolve();
    return new Promise((resolve) => { pending = { ok, resolve }; });
  }
  function cancel() {
    if (state === "idle" || state === "return") return;
    if (pending) pending.resolve();
    pending = null; resolved = true; fillHold = fillNow; state = "return"; tState = 0;
  }
  function skip() { if (state === "run" && time < PH.min) time = PH.min; }

  function cleanup() {
    root.visible = false; art.visible = false; stream.visible = milk.visible = false; ripples.forEach((r) => (r.visible = false));
    cupGroup.rotation.z = 0; ctx.setBoost(0); ctx.onDone?.(); state = "idle";
    coffee.visible = true; coffee.position.y = BASE + levelY(1); coffee.scale.setScalar(innerR(levelY(1)) / 1.5); coffeeMat.color.copy(cur.coffee);
  }

  /** Called every frame after the idle pose has been applied. Returns true while the director drives the scene. */
  function update(dt, t, mouse) {
    if (state === "idle") return false;
    time += dt;

    // ---- state machine
    if (state === "run" && pending && time >= (pending.ok ? PH.min : Math.min(PH.min, 1.8))) {
      state = pending.ok ? "reveal" : "oops"; tState = 0; fillHold = fillNow; setPhase(pending.ok ? 3 : -2);
    }
    if (state === "reveal" || state === "oops") {
      tState += dt;
      if (state === "reveal" && !sparkled) burst();
      if (!resolved && tState >= (state === "reveal" ? 0.55 : 0.5)) { resolved = true; pending?.resolve(); }
      if (tState >= (state === "reveal" ? 1.1 : 0.8)) { state = "return"; tState = 0; }
    } else if (state === "return") tState += dt;

    const running = state === "run", rev = state === "reveal", oops = state === "oops", ret = state === "return";
    if (running) setPhase(time < PH.p0 ? 0 : time < PH.p1 ? 1 : 2);

    // ---- stage blend: 0 = resting beside the form, 1 = centre stage
    const p = ret ? 1 - eio(seg(tState, 0, 0.9)) : eio(seg(time, 0, 0.7));
    if (ret && tState >= 0.9) { cleanup(); return false; }

    // ---- fill level & liquid
    if (running || rev) fillNow = fillAt(time);
    else if (oops) fillNow = fillHold;
    else if (ret) fillNow = lerp(fillHold, 1, eio(seg(tState, 0, 0.9)));
    if (rev) fillNow = 1;
    const ly = levelY(fillNow), sY = BASE + ly, R = innerR(ly);
    coffee.visible = fillNow > 0.03; coffee.position.y = sY; coffee.scale.setScalar(R / 1.5);
    const mix = running || rev ? seg(time, PH.p1, PH.f1) : 1;
    coffeeMat.color.copy(dark).lerp(cur.coffee, mix);

    // ---- cup pose
    const sc = lerp(rest.sc, Math.min(innerWidth * 0.72, 340) * rest.upp / 5.6, p);
    const breathe = 1 + 0.012 * Math.sin(time * 2.4) * p;
    let spin = 0, hop = 0;
    if (surprise && running) { const q = seg(time, 0.35, 1.45); spin = q < 1 ? eio(q) * Math.PI * 2 : 0; hop = Math.sin(Math.PI * q) * 0.9; }
    cupGroup.scale.setScalar(sc * breathe);
    cupGroup.position.x = lerp(rest.x, 0, p); cupGroup.position.y = -0.6 + hop * sc;
    cupGroup.rotation.y = lerp(cupGroup.rotation.y, Math.sin(time * 0.6) * 0.45 + spin, p);
    cupGroup.rotation.z = oops ? Math.sin(tState * 30) * 0.1 * Math.exp(-tState * 4.5) : 0;

    // ---- camera: low & dramatic for the beans, rising to look into the cup for the pour / art
    const keys = [[0, 11], [0.7, 19], [PH.g1, 24], [PH.p1, 44], [PH.f1, 58], [PH.f1 + 3, 60]];
    let el = keys[keys.length - 1][1];
    for (let i = 0; i < keys.length - 1; i++) if (time <= keys[i + 1][0]) { el = lerp(keys[i][1], keys[i + 1][1], eio(seg(time, keys[i][0], keys[i + 1][0]))); break; }
    const push = rev ? eo3(seg(tState, 0, 0.8)) : 0;
    const Rc = lerp(13.5, 11.4, push);
    const elr = (el + push * 6) * Math.PI / 180, az = Math.sin(time * 0.55) * 0.3 + mouse.x * 0.15 + (time > PH.f1 ? (time - PH.f1) * 0.25 : 0);
    const tx = cupGroup.position.x, ty = cupGroup.position.y - 0.05 * sc;
    camera.position.lerp(v3.set(tx + Rc * Math.sin(az) * Math.cos(elr), ty + Rc * Math.sin(elr), Rc * Math.cos(az) * Math.cos(elr)), p);
    look.lerp(v3.set(tx, ty, 0), p);

    // ---- stream, droplets, ripples
    const streamOn = running && time >= PH.p0 && time < PH.p1 + 0.1;
    const milkOn = running && latte && time >= PH.p1 && time < PH.f1 - 0.1;
    thick += ((streamOn ? 1 : 0) - thick) * Math.min(1, dt * (streamOn ? 16 : 9));
    milkThick += ((milkOn ? 1 : 0) - milkThick) * Math.min(1, dt * (milkOn ? 14 : 9));
    const place = (m, th, r, x) => {
      m.visible = th > 0.02; if (!m.visible) return;
      const top = 12, h = top - sY; m.scale.set(r * th * (1 + 0.07 * Math.sin(time * 34)), h, r * th * (1 + 0.07 * Math.cos(time * 29)));
      m.position.set(x, sY + h / 2, 0); m.material.map.offset.y -= dt * 3.2;
    };
    place(stream, thick, 0.17, 0); place(milk, milkThick, 0.1, Math.sin(time * 7) * 0.2);
    const impact = Math.max(thick, milkThick);
    if (impact > 0.3) { dropAcc += dt * 80 * impact; while (dropAcc > 1) { dropAcc--; emitDrop(sY); } }
    const dp = dropGeo.attributes.position;
    drops.forEach((d, i) => {
      if (d.life > 0) { d.life -= dt; d.vy -= 9 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.y < sY || d.life <= 0) { d.life = 0; d.y = -99; } }
      dp.setXYZ(i, d.x, d.y, d.z);
    });
    dp.needsUpdate = true; dropMat.size = 0.17 * sc; dropMat.color.copy(latte && milkThick > 0.3 ? tmp.setHex(0xfff1dc) : tmp.setHex(0x3b2012));
    ripples.forEach((r, i) => {
      const ph = (time * 0.95 + i / 3) % 1, on = Math.max(thick, milkThick) > 0.2;
      r.visible = on || r.material.opacity > 0.01; r.position.y = sY + 0.012;
      r.scale.setScalar(Math.max(0.01, R * (0.12 + 0.88 * ph)));
      r.material.opacity += ((on ? (1 - ph) * 0.5 : 0) - r.material.opacity) * Math.min(1, dt * 10);
    });

    // ---- art overlay: latte-art heart blooms / crema swirl settles
    const ap = latte ? seg(time, PH.p1 + 0.25, PH.f1 + 0.1) : seg(time, PH.p1, PH.f1);
    art.visible = (running || rev || oops) && ap > 0.001 && fillNow > 0.9;
    if (art.visible) {
      art.position.y = sY + 0.008;
      art.scale.setScalar(Math.max(0.01, R * (latte ? 0.86 * eob(ap) : 0.985)));
      art.material.opacity = latte ? clamp(ap * 2.2) : 0.92 * eo3(ap);
      art.rotation.z = latte ? 0 : time * 0.35;
    }

    // ---- falling beans
    for (let i = 0; i < N_BEANS; i++) {
      const b = beans[i];
      if (b.dead || time < b.t0) { dummy.scale.setScalar(0); dummy.position.set(0, -50, 0); dummy.updateMatrix(); beanMesh.setMatrixAt(i, dummy.matrix); continue; }
      b.vy -= 12 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.ex += b.rx * dt; b.ey += b.ry * dt; b.ez += b.rz * dt;
      if (b.into) { if (b.y < 2.0) b.shrink += dt * 6; if (b.shrink >= 1) b.dead = true; }
      else {
        if (b.y <= 0.3 && b.vy < 0) { b.y = 0.3; b.vy *= -0.42; b.vx *= 0.6; b.vz *= 0.6; b.rx *= 0.5; b.ry *= 0.5; b.rz *= 0.5; b.bounces++; }
        if (b.bounces >= 2) { b.fade += dt * 2.2; if (b.fade >= 1) b.dead = true; }
      }
      dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(b.ex, b.ey, b.ez);
      dummy.scale.setScalar(b.s * Math.max(0, 1 - b.shrink) * Math.max(0, 1 - b.fade)); dummy.updateMatrix(); beanMesh.setMatrixAt(i, dummy.matrix);
    }
    beanMesh.instanceMatrix.needsUpdate = true;

    // ---- sparkles
    const sp = sparkGeo.attributes.position, sc2 = sparkGeo.attributes.color;
    sparks.forEach((s, i) => {
      if (s.life > 0) { s.life -= dt; s.vx *= 1 - 1.6 * dt; s.vz *= 1 - 1.6 * dt; s.vy += (-1.2 - s.vy * 1.2) * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
      const f = s.life > 0 ? Math.pow(s.life / s.max, 0.8) : 0;
      sp.setXYZ(i, s.x, s.y, s.z); sc2.setXYZ(i, s.c.r * f, s.c.g * f, s.c.b * f);
    });
    sp.needsUpdate = sc2.needsUpdate = true; sparkMat.size = 0.2 * sc;

    // ---- lighting & steam: warm pulse and a steam burst on reveal, fizzle on error
    const pulse = rev ? Math.exp(-tState * 3) : 0;
    key.intensity *= 1 + 0.7 * pulse + (running ? 0.15 * seg(time, PH.p1, PH.f1) : 0);
    ctx.setBoost(rev ? 2.8 * Math.exp(-tState * 2.2) : oops ? -2 : running ? (time < PH.p0 ? -0.35 : 0.3 + 0.9 * seg(time, PH.p1, PH.f1 + 1)) : 0);
    return true;
  }

  return { start, update, finish, cancel, skip, get state() { return state; } };
}
