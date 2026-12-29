// Three.js 3D rendering layer for Echo Heist (lazy-loaded, vendored, no CDN).
// Simulation stays in engine.js (single authority); this layer only mirrors
// state each frame. If WebGL is unavailable or the device is low-end, main.js
// keeps the full 2D canvas renderer — gameplay/controls/ads are untouched.
// Skills applied: threejs_game_dev (reuse geometry/materials, cap pixel
// ratio, lazy load, zero external URLs), game_development_3d (fallback,
// playtest), ui_ux_polish (readability at all widths).
import { WORLD_W, WORLD_H, PERIMETER_WALLS, biomeForLevel } from './levels.js';

const toX = (wy) => wy - WORLD_H / 2;          // world y -> three x (right)
const toZ = (wx) => -(wx - WORLD_W / 2);       // world x -> three z (far = core)
const facing = (angle) => Math.PI / 2 - angle; // world angle -> rotation.y

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext &&
      (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

export function lowEndDevice() {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  return mem <= 2 || cores <= 2;
}

export async function createThreeLayer(canvas, engine) {
  const THREE = await import('../vendor/three.module.min.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false; // perf: blob shadows instead (low-end safe)

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 3000);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x223322, 0.72);
  const sun = new THREE.DirectionalLight(0xffffff, 1.05);
  sun.position.set(220, 520, 180);
  scene.add(hemi, sun);
  const torchLights = [0, 1, 2].map(() => {
    const l = new THREE.PointLight(0xffaa55, 3200, 320, 1.9);
    scene.add(l); return l;
  });

  // Shared geometries (reused, never per-frame allocation)
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(1, 20, 14),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
    cone: new THREE.ConeGeometry(1, 1, 20),
    torus: new THREE.TorusGeometry(1, 0.09, 10, 40),
    octa: new THREE.OctahedronGeometry(1),
    capsule: new THREE.CapsuleGeometry(9, 16, 6, 14),
    disc: new THREE.CircleGeometry(1, 36),
  };

  let levelGroup = null;
  let builtKey = '';
  let dyn = null; // dynamic refs rebuilt per level
  let fpsFrames = 0, fpsTime = performance.now(), fps = 0;

  function mat(color, opts = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.18, ...opts });
  }
  function floorTexture(biome) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      g.fillStyle = biome.floor[y * 2 + x];
      g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      const sheen = g.createLinearGradient(x * 128, y * 128, x * 128 + 128, y * 128 + 128);
      sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
      g.fillStyle = sheen; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
    }
    g.strokeStyle = biome.grout; g.globalAlpha = 0.55; g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254); g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(WORLD_H / 128, WORLD_W / 128);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function buildLevel(level) {
    if (levelGroup) {
      scene.remove(levelGroup);
      levelGroup.traverse((o) => { if (o.material?.map) o.material.map.dispose(); o.material?.dispose?.(); });
    }
    const biome = biomeForLevel(level);
    scene.background = new THREE.Color(biome.bg[1]);
    scene.fog = new THREE.Fog(biome.fog, 900, 1900);
    hemi.color.set(biome.hemiSky); hemi.groundColor.set(biome.hemiGround);
    sun.color.set(biome.sun);
    torchLights.forEach((l, i) => {
      l.color.set(biome.torch);
      l.position.set(toX([145, 280, 415][i]), 72, toZ(WORLD_W - 42));
    });

    const grp = new THREE.Group();
    const wallMat = mat(biome.wallTop);
    const wallFrontMat = mat(biome.wallFront);
    const accentMat = mat(biome.accent, { emissive: biome.accent, emissiveIntensity: 0.35 });
    const darkMat = mat('#141a22', { roughness: 0.5, metalness: 0.45 });

    // Floor slab + foundation
    const floor = new THREE.Mesh(GEO.box,
      new THREE.MeshStandardMaterial({ map: floorTexture(biome), roughness: 0.62, metalness: 0.22 }));
    floor.scale.set(WORLD_H, 10, WORLD_W); floor.position.y = -5;
    grp.add(floor);
    const base = new THREE.Mesh(GEO.box, mat(biome.bg[0]));
    base.scale.set(WORLD_H + 56, 34, WORLD_W + 56); base.position.y = -27;
    grp.add(base);

    // Walls (perimeter taller; accent trim strip on top edge)
    const addWall = (r, h) => {
      const m = new THREE.Mesh(GEO.box, wallMat);
      m.scale.set(r.h, h, r.w);
      m.position.set(toX(r.y + r.h / 2), h / 2, toZ(r.x + r.w / 2));
      grp.add(m);
      const trim = new THREE.Mesh(GEO.box, accentMat);
      trim.scale.set(r.h, 2.5, 3);
      trim.position.set(m.position.x, h + 1, m.position.z + r.w / 2 - 1.5);
      grp.add(trim);
      const front = new THREE.Mesh(GEO.box, wallFrontMat);
      front.scale.set(r.h, h * 0.55, 2);
      front.position.set(m.position.x, h * 0.27, m.position.z + r.w / 2 + 1);
      grp.add(front);
    };
    PERIMETER_WALLS.forEach((r, i) => addWall(r, i === 3 ? 52 : i === 2 ? 18 : 40));
    level.walls.forEach((r) => addWall(r, 40));

    // Spawn pad ring
    const spawnRing = new THREE.Mesh(GEO.torus, mat('#e2e8f0', { emissive: '#94a3b8', emissiveIntensity: 0.4 }));
    spawnRing.rotation.x = Math.PI / 2; spawnRing.scale.setScalar(27);
    spawnRing.position.set(toX(level.spawn.y), 2, toZ(level.spawn.x));
    grp.add(spawnRing);

    // Plates
    const plates = level.plates.map((pl) => {
      const m = new THREE.Mesh(GEO.cyl, mat(pl.color, { emissive: pl.color, emissiveIntensity: 0.12 }));
      m.scale.set(pl.r, 6, pl.r);
      m.position.set(toX(pl.y), 3, toZ(pl.x));
      grp.add(m); return m;
    });
    // Doors (slide down as they open)
    const doors = level.doors.map((d) => {
      const m = new THREE.Mesh(GEO.box, mat(d.color, { emissive: d.color, emissiveIntensity: 0.14, metalness: 0.5 }));
      m.scale.set(d.h, 38, d.w);
      m.position.set(toX(d.y + d.h / 2), 19, toZ(d.x + d.w / 2));
      grp.add(m); return m;
    });
    // Lasers: emitter pylons + beam cylinder (re-aimed each frame if blocked)
    const lasers = level.lasers.map((l) => {
      const beamMat = new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.9 });
      const beam = new THREE.Mesh(GEO.cyl, beamMat);
      grp.add(beam);
      [ [l.x1, l.y1], [l.x2, l.y2] ].forEach(([x, y]) => {
        const pylon = new THREE.Mesh(GEO.box, darkMat);
        pylon.scale.set(12, 34, 12); pylon.position.set(toX(y), 17, toZ(x));
        grp.add(pylon);
        const eye = new THREE.Mesh(GEO.sphere, mat('#ef4444', { emissive: '#ef4444', emissiveIntensity: 1.4 }));
        eye.scale.setScalar(5); eye.position.set(toX(y), 30, toZ(x));
        grp.add(eye);
      });
      return beam;
    });
    // Core pedestal + floating octahedron, chips, extract
    const pedestal = new THREE.Mesh(GEO.cyl, darkMat);
    pedestal.scale.set(24, 18, 24); pedestal.position.set(toX(level.core.y), 9, toZ(level.core.x));
    grp.add(pedestal);
    const core = new THREE.Mesh(GEO.octa, mat('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.9, metalness: 0.65, roughness: 0.25 }));
    core.scale.setScalar(17); core.position.set(toX(level.core.y), 44, toZ(level.core.x));
    grp.add(core);
    const chips = level.chips.map((ch) => {
      const m = new THREE.Mesh(GEO.octa, mat('#22d3ee', { emissive: '#0891b2', emissiveIntensity: 0.8 }));
      m.scale.setScalar(10); m.position.set(toX(ch.y), 26, toZ(ch.x));
      grp.add(m); return m;
    });
    const extract = new THREE.Mesh(GEO.torus, mat('#10b981', { emissive: '#059669', emissiveIntensity: 0.5 }));
    extract.rotation.x = Math.PI / 2; extract.scale.setScalar(level.extract.r);
    extract.position.set(toX(level.extract.y), 4, toZ(level.extract.x));
    grp.add(extract);
    const extractDisc = new THREE.Mesh(GEO.disc, new THREE.MeshBasicMaterial({ color: '#064e3b', transparent: true, opacity: 0.75 }));
    extractDisc.rotation.x = -Math.PI / 2; extractDisc.scale.setScalar(level.extract.r);
    extractDisc.position.set(toX(level.extract.y), 1.5, toZ(level.extract.x));
    grp.add(extractDisc);

    // Actors
    const mkBlob = (r) => {
      const b = new THREE.Mesh(GEO.disc, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.34 }));
      b.rotation.x = -Math.PI / 2; b.scale.setScalar(r); b.position.y = 1.2;
      return b;
    };
    const player = new THREE.Group();
    const body = new THREE.Mesh(GEO.capsule, mat(engine.skin.agentColor, { metalness: 0.35, roughness: 0.4 }));
    body.position.y = 26; body.scale.setScalar(1.28);
    const visor = new THREE.Mesh(GEO.sphere, mat('#0ea5e9', { emissive: '#0284c7', emissiveIntensity: 0.9 }));
    visor.scale.set(7.5, 5, 7.5); visor.position.set(0, 38, 4);
    const ring = new THREE.Mesh(GEO.torus, mat(engine.skin.agentRing, { emissive: engine.skin.agentRing, emissiveIntensity: 0.5 }));
    ring.rotation.x = Math.PI / 2; ring.scale.setScalar(16); ring.position.y = 2.5;
    player.add(mkBlob(17), body, visor, ring);
    grp.add(player);

    const echoPool = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const drone = new THREE.Mesh(GEO.sphere, mat(engine.skin.echoColor, { emissive: engine.skin.echoColor, emissiveIntensity: 0.65, transparent: true, opacity: 0.92 }));
      drone.scale.set(13, 9, 13); drone.position.y = 30;
      const rotor = new THREE.Mesh(GEO.torus, mat('#e2e8f0', { transparent: true, opacity: 0.7 }));
      rotor.rotation.x = Math.PI / 2; rotor.scale.setScalar(19); rotor.position.y = 38;
      const beam = new THREE.Mesh(GEO.cyl, new THREE.MeshBasicMaterial({ color: engine.skin.echoColor, transparent: true, opacity: 0.16 }));
      beam.scale.set(11, 28, 11); beam.position.y = 14;
      g.add(mkBlob(15), drone, rotor, beam);
      g.visible = false; grp.add(g); echoPool.push(g);
    }
    const guardPool = level.guards.map(() => {
      const g = new THREE.Group();
      const bodyG = new THREE.Mesh(GEO.capsule, mat('#7f1d1d', { metalness: 0.4 }));
      bodyG.position.y = 25; bodyG.scale.setScalar(1.12);
      const eyeG = new THREE.Mesh(GEO.sphere, mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 1.3 }));
      eyeG.scale.setScalar(6); eyeG.position.set(0, 40, 6);
      g.add(mkBlob(18), bodyG, eyeG);
      grp.add(g);
      return g;
    });
    const conePool = level.guards.map((gd) => {
      const fov = (gd.fovDeg * Math.PI) / 180;
      const geo = new THREE.CircleGeometry(gd.range, 28, -fov / 2, fov);
      const cone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: '#facc15', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide,
      }));
      cone.rotation.x = -Math.PI / 2;
      grp.add(cone);
      return cone;
    });
    // Ghost-trail lines (one per echo slot): full route + future segment
    const trailPool = [];
    for (let i = 0; i < 5; i++) {
      const mkLine = (opacity, dashed) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 900), 3));
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({
          color: engine.skin.echoColor, transparent: true, opacity,
          dashSize: dashed ? 9 : 10000, gapSize: dashed ? 7 : 0,
        }));
        line.frustumCulled = false; line.visible = false;
        grp.add(line); return line;
      };
      const park = new THREE.Mesh(GEO.torus, mat(engine.skin.echoColor, { emissive: engine.skin.echoColor, emissiveIntensity: 0.9 }));
      park.rotation.x = Math.PI / 2; park.scale.setScalar(16); park.visible = false;
      grp.add(park);
      trailPool.push({ full: mkLine(0.28, false), future: mkLine(0.95, true), park });
    }
    // Hint markers
    const hints = (level.hintPoints || []).map((hp) => {
      const m = new THREE.Mesh(GEO.torus, mat('#22d3ee', { emissive: '#0891b2', emissiveIntensity: 0.8, transparent: true, opacity: 0.85 }));
      m.rotation.x = Math.PI / 2; m.scale.setScalar(34);
      m.position.set(toX(hp.y), 3, toZ(hp.x)); m.visible = false;
      grp.add(m); return m;
    });

    scene.add(grp);
    levelGroup = grp;
    dyn = { biome, plates, doors, lasers, core, chips, extract, player, echoPool, guardPool, conePool, trailPool, hints };
  }

  function setLine(line, rec, from, to) {
    const pos = line.geometry.attributes.position;
    let n = 0;
    for (let i = from; i <= to && n < 900; i += 3) {
      const pt = rec[Math.min(i, rec.length - 1)];
      pos.setXYZ(n++, toX(pt.y), 4, toZ(pt.x));
    }
    if (n > 0 && n < 900) { const e = rec[Math.min(to, rec.length - 1)]; pos.setXYZ(n++, toX(e.y), 4, toZ(e.x)); }
    line.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
    line.computeLineDistances();
    line.visible = n > 1;
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, w < 720 ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const viewH = w < 720 ? 780 : 980; // world units tall: close-up follow cam
    const aspect = w / h;
    camera.left = -viewH * aspect / 2; camera.right = viewH * aspect / 2;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let raf = 0, running = true;

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    fpsFrames++;
    const now = performance.now();
    if (now - fpsTime >= 1000) { fps = fpsFrames * 1000 / (now - fpsTime); fpsFrames = 0; fpsTime = now; }
    const level = engine.level;
    if (!level || engine.mode === 'title') { canvas.style.display = 'none'; return; }
    canvas.style.display = 'block';
    const key = `${level.id}:${engine.skin.echoColor}`;
    if (key !== builtKey) { builtKey = key; buildLevel(level); }
    const t = engine.worldTime;
    const frameIndex = Math.floor(engine.loopElapsed * 60);

    // Camera follows sim camera (same authority as 2D)
    const cx = toX(engine.camWorldY ?? WORLD_H / 2);
    const cz = toZ(engine.camWorldX ?? WORLD_W / 2);
    camera.position.set(cx, 660, cz + 620);
    camera.lookAt(cx, 0, cz + 150); // player sits above touch controls

    // Player
    const p = engine.player;
    dyn.player.position.set(toX(p.y), Math.abs(Math.sin(p.stride * 3.1)) * (p.speed > 18 ? 3 : 0.8), toZ(p.x));
    dyn.player.rotation.y = facing(p.angle);
    // Echoes + ghost trails
    const echoActors = engine.echoes.map((rec) => rec[Math.min(rec.length - 1, Math.max(0, frameIndex))]);
    dyn.echoPool.forEach((g, i) => {
      const a = echoActors[i];
      g.visible = Boolean(a);
      if (a) {
        g.position.set(toX(a.y), Math.sin(t * 5.2 + i * 1.5) * 3, toZ(a.x));
        g.rotation.y = facing(a.angle || 0) + t * 0.6;
      }
      const tr = dyn.trailPool[i];
      const rec = engine.echoes[i];
      if (rec && rec.length > 2) {
        setLine(tr.full, rec, 0, rec.length - 1);
        setLine(tr.future, rec, Math.min(frameIndex, rec.length - 1), rec.length - 1);
        const park = rec[rec.length - 1];
        tr.park.visible = true;
        tr.park.position.set(toX(park.y), 3, toZ(park.x));
        const s = 16 * (1 + Math.sin(t * 4 + i) * 0.1);
        tr.park.scale.setScalar(s);
      } else { tr.full.visible = tr.future.visible = tr.park.visible = false; }
    });
    // Guards + vision cones
    engine.guards.forEach((g, i) => {
      const grp = dyn.guardPool[i]; if (!grp) return;
      grp.position.set(toX(g.y), 0, toZ(g.x));
      grp.rotation.y = facing(g.angle);
      const cone = dyn.conePool[i];
      cone.position.set(toX(g.y), 2.2, toZ(g.x));
      cone.rotation.z = -facing(g.angle) + Math.PI / 2;
      cone.material.opacity = g.distracted ? 0.2 : 0.12;
      cone.material.color.set(g.distracted ? '#fb923c' : '#facc15');
    });
    // Plates / doors / lasers
    level.plates.forEach((pl, i) => {
      const on = Boolean(engine.plateStates[pl.id]);
      dyn.plates[i].material.emissiveIntensity = on ? 0.9 : 0.12;
      dyn.plates[i].position.y = on ? 1.8 : 3;
    });
    level.doors.forEach((d, i) => {
      const open = engine.doorStates[i] || 0;
      dyn.doors[i].position.y = 19 - open * 36;
      dyn.doors[i].visible = open < 0.98;
    });
    const laserStates = engine.getLaserStates(echoActors);
    laserStates.forEach((l, i) => {
      const beam = dyn.lasers[i]; if (!beam) return;
      beam.visible = l.active;
      if (!l.active) return;
      V1.set(toX(l.y1), 30, toZ(l.x1)); V2.set(toX(l.endY), 30, toZ(l.endX));
      const len = V1.distanceTo(V2);
      beam.position.copy(V1).add(V2).multiplyScalar(0.5);
      beam.scale.set(1.6 + Math.sin(t * 22) * 0.35, len, 1.6);
      beam.quaternion.setFromUnitVectors(UP, V2.sub(V1).normalize());
      beam.material.opacity = l.blocked ? 0.55 : 0.92;
    });
    // Core / chips / extract / hints / torches
    dyn.core.visible = !engine.hasCore;
    dyn.core.rotation.y = t * 1.6;
    dyn.core.position.y = 44 + Math.sin(t * 2.4) * 5;
    dyn.chips.forEach((m, i) => {
      m.visible = !engine.chipsCollected[i];
      m.rotation.y = t * 2 + i;
      m.position.y = 26 + Math.sin(t * 3 + i * 2) * 4;
    });
    dyn.extract.material.emissiveIntensity = engine.hasCore ? 1.5 : 0.45;
    dyn.extract.rotation.z = t * (engine.hasCore ? 0.9 : 0.25);
    dyn.hints.forEach((m) => { m.visible = engine.showHint; });
    torchLights.forEach((l, i) => { l.intensity = 3000 + Math.sin(t * 11 + i * 2.1) * 500; });

    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    get fps() { return Math.round(fps); },
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    dispose() { running = false; cancelAnimationFrame(raf); removeEventListener('resize', resize); renderer.dispose(); },
  };
}
