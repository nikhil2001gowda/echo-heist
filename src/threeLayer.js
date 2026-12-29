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
const facing = (angle) => Math.PI - angle; // world angle -> rotation.y (axes swapped: was 90deg off, cone/body disagreed with detection)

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
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = false; // perf: blob shadows instead (low-end safe)

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 3000);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x334433, 0.95);
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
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
      g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 3;
      g.strokeRect(x * 128 + 9, y * 128 + 9, 110, 110);
      g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2;
      g.strokeRect(x * 128 + 16, y * 128 + 16, 96, 96);
      for (let i = 0; i < 46; i++) {
        const px = x * 128 + 8 + ((i * 53 + x * 31 + y * 17) % 112);
        const py = y * 128 + 8 + ((i * 37 + x * 13 + y * 41) % 112);
        g.fillStyle = i % 3 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
        g.fillRect(px, py, 3, 3);
      }
      g.fillStyle = 'rgba(255,255,255,0.20)';
      [[14,14],[114,14],[14,114],[114,114]].forEach(([cx,cy])=>{g.beginPath();g.arc(x*128+cx,y*128+cy,3.2,0,7);g.fill();});
      // biome accent inlay diamond + centre stud
      g.strokeStyle = biome.accent; g.globalAlpha = 0.20; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x+64,y+22); g.lineTo(x+106,y+64); g.lineTo(x+64,y+106); g.lineTo(x+22,y+64); g.closePath(); g.stroke();
      g.globalAlpha = 0.5; g.fillStyle = biome.accent2;
      g.beginPath(); g.arc(x+64,y+64,4,0,7); g.fill(); g.globalAlpha = 1;
      // worn cracks / moss speckle (deterministic)
      g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x+18+((x+y)%30), y+110); g.lineTo(x+52, y+74); g.lineTo(x+44, y+40); g.stroke();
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

  function wallTexture(biome) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = biome.wallTop; g.fillRect(0,0,256,256);
    for (let row=0; row<4; row++) for (let col=0; col<2; col++) {
      const x=col*128+(row%2? -32:0), y=row*64;
      const grad=g.createLinearGradient(x,y,x,y+64);
      grad.addColorStop(0,'rgba(255,255,255,0.14)'); grad.addColorStop(0.5,'rgba(255,255,255,0)'); grad.addColorStop(1,'rgba(0,0,0,0.20)');
      g.fillStyle=grad; g.fillRect(x+3,y+3,122,58);
      g.strokeStyle='rgba(0,0,0,0.38)'; g.lineWidth=3; g.strokeRect(x+3,y+3,122,58);
      g.strokeStyle='rgba(255,255,255,0.13)'; g.lineWidth=1.5; g.strokeRect(x+8,y+8,112,48);
    }
    g.strokeStyle=biome.accent; g.globalAlpha=0.35; g.lineWidth=3;
    g.beginPath(); g.moveTo(0,196); g.lineTo(256,196); g.stroke(); g.globalAlpha=1;
    for (let i=0;i<260;i++){ g.fillStyle=i%3?'rgba(255,255,255,0.05)':'rgba(0,0,0,0.13)';
      g.fillRect((i*61)%256,(i*97)%256,3,2); }
    const tex=new THREE.CanvasTexture(c);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(2,1);
    tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=4;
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
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(biome), roughness: 0.58, metalness: 0.28 });
    const wallFrontMat = mat(biome.wallFront);
    const accentMat = mat(biome.accent, { emissive: biome.accent, emissiveIntensity: 0.35 });
    const darkMat = mat('#2b3646', { roughness: 0.5, metalness: 0.45 });

    // Floor slab + foundation
    const floor = new THREE.Mesh(GEO.box,
      new THREE.MeshStandardMaterial({ map: floorTexture(biome), roughness: 0.62, metalness: 0.22 }));
    floor.scale.set(WORLD_H, 10, WORLD_W); floor.position.y = -5;
    grp.add(floor);
    const surroundTex = floorTexture(biome); surroundTex.repeat.set(18, 18);
    const surround = new THREE.Mesh(GEO.box, new THREE.MeshStandardMaterial({ map: surroundTex, color: '#5b6b60', roughness: 0.95 }));
    surround.scale.set(2600, 8, 2600); surround.position.y = -46;
    grp.add(surround);
    const base = new THREE.Mesh(GEO.box, mat(biome.bg[0]));
    base.scale.set(WORLD_H + 56, 34, WORLD_W + 56); base.position.y = -27;
    grp.add(base);

    // Glowing floor inlay border inside perimeter (guides the eye, biome accent)
    [[0,-WORLD_W/2+40,WORLD_H-56,5],[0,WORLD_W/2-40,WORLD_H-56,5],[-WORLD_H/2+40,0,5,WORLD_W-56],[WORLD_H/2-40,0,5,WORLD_W-56]].forEach(([x,z,w2,d2])=>{
      const strip=new THREE.Mesh(GEO.box, accentMat);
      strip.scale.set(w2,2.4,d2); strip.position.set(x,1.4,z); grp.add(strip);
    });
    // Walls: paneled body, stone cap, skirting, corner pillars, glowing seam
    const addWall = (r, h) => {
      const cx = toX(r.y + r.h / 2), cz = toZ(r.x + r.w / 2);
      const m = new THREE.Mesh(GEO.box, wallMat);
      m.scale.set(r.h, h, r.w); m.position.set(cx, h / 2, cz); grp.add(m);
      const cap = new THREE.Mesh(GEO.box, mat(biome.wallFront, { emissive: biome.accent, emissiveIntensity: 0.08, roughness: 0.45, metalness: 0.35 }));
      cap.scale.set(r.h + 5, 6, r.w + 5); cap.position.set(cx, h + 3, cz); grp.add(cap);
      const skirt = new THREE.Mesh(GEO.box, darkMat);
      skirt.scale.set(r.h + 4, 8, r.w + 4); skirt.position.set(cx, 4, cz); grp.add(skirt);
      const seam = new THREE.Mesh(GEO.box, accentMat);
      seam.scale.set(Math.max(r.h, 4), 2.2, Math.max(r.w, 4));
      seam.position.set(cx, h * 0.72, cz); grp.add(seam);
      // panel ribs along the long axis
      const horiz = r.h >= r.w, len = horiz ? r.h : r.w;
      const ribs = Math.max(1, Math.floor(len / 64));
      for (let i = 0; i <= ribs; i++) {
        const off = -len / 2 + (len * i) / ribs;
        const rib = new THREE.Mesh(GEO.box, wallFrontMat);
        rib.scale.set(horiz ? 7 : r.h + 6, h * 0.92, horiz ? r.w + 6 : 7);
        rib.position.set(cx + (horiz ? off : 0), h * 0.46, cz + (horiz ? 0 : off));
        grp.add(rib);
        const lamp = new THREE.Mesh(GEO.sphere, accentMat);
        lamp.scale.setScalar(2.6);
        lamp.position.set(rib.position.x, h + 8, rib.position.z);
        grp.add(lamp);
      }
    };
    PERIMETER_WALLS.forEach((r, i) => addWall(r, i === 3 ? 52 : i === 2 ? 18 : 40));
    level.walls.forEach((r) => addWall(r, 40));

    // Spawn pad ring
    const spawnRing = new THREE.Mesh(GEO.torus, mat('#e2e8f0', { emissive: '#94a3b8', emissiveIntensity: 0.4 }));
    spawnRing.rotation.x = Math.PI / 2; spawnRing.scale.setScalar(27);
    spawnRing.position.set(toX(level.spawn.y), 5, toZ(level.spawn.x));
    grp.add(spawnRing);
    const spawnPad = new THREE.Mesh(GEO.cyl, darkMat);
    spawnPad.scale.set(34, 5, 34); spawnPad.position.set(toX(level.spawn.y), 2.5, toZ(level.spawn.x));
    grp.add(spawnPad);
    const spawnInner = new THREE.Mesh(GEO.cyl, accentMat);
    spawnInner.scale.set(24, 6, 24); spawnInner.position.set(toX(level.spawn.y), 3, toZ(level.spawn.x));
    grp.add(spawnInner);

    // Plates
    const plates = level.plates.map((pl) => {
      const g = new THREE.Group();
      const baseP = new THREE.Mesh(GEO.cyl, darkMat);
      baseP.scale.set(pl.r + 7, 5, pl.r + 7); baseP.position.y = 2.5; g.add(baseP);
      const m = new THREE.Mesh(GEO.cyl, mat(pl.color, { emissive: pl.color, emissiveIntensity: 0.12, metalness: 0.55 }));
      m.scale.set(pl.r, 7, pl.r); m.position.y = 4; g.add(m);
      const ringP = new THREE.Mesh(GEO.torus, mat('#f8fafc', { emissive: pl.color, emissiveIntensity: 0.7 }));
      ringP.rotation.x = Math.PI / 2; ringP.scale.setScalar(pl.r * 0.62); ringP.position.y = 8; g.add(ringP);
      const hub = new THREE.Mesh(GEO.cyl, darkMat);
      hub.scale.set(pl.r * 0.34, 9, pl.r * 0.34); hub.position.y = 5; g.add(hub);
      for (let i = 0; i < 4; i++) {
        const bolt = new THREE.Mesh(GEO.sphere, accentMat);
        bolt.scale.setScalar(3);
        bolt.position.set(Math.cos(i * Math.PI / 2 + 0.78) * (pl.r + 2), 6, Math.sin(i * Math.PI / 2 + 0.78) * (pl.r + 2));
        g.add(bolt);
      }
      g.position.set(toX(pl.y), 0, toZ(pl.x));
      g.userData.plateMesh = m;
      grp.add(g); return g;
    });
    // Doors (slide down as they open)
    const doors = level.doors.map((d) => {
      const cx = toX(d.y + d.h / 2), cz = toZ(d.x + d.w / 2);
      const horiz = d.h >= d.w;
      // fixed frame: two posts + lintel + status lights (stays when door opens)
      [-1, 1].forEach((sgn) => {
        const post = new THREE.Mesh(GEO.box, darkMat);
        post.scale.set(horiz ? 10 : d.h + 8, 52, horiz ? d.w + 8 : 10);
        post.position.set(cx + (horiz ? sgn * (d.h / 2 + 3) : 0), 26, cz + (horiz ? 0 : sgn * (d.w / 2 + 3)));
        grp.add(post);
        const light = new THREE.Mesh(GEO.sphere, mat(d.color, { emissive: d.color, emissiveIntensity: 1.2 }));
        light.scale.setScalar(4); light.position.set(post.position.x, 56, post.position.z);
        grp.add(light);
      });
      const lintel = new THREE.Mesh(GEO.box, darkMat);
      lintel.scale.set(horiz ? d.h + 18 : d.h + 10, 9, horiz ? d.w + 10 : d.w + 18);
      lintel.position.set(cx, 52, cz); grp.add(lintel);
      const m = new THREE.Group();
      const panel = new THREE.Mesh(GEO.box, mat(d.color, { emissive: d.color, emissiveIntensity: 0.14, metalness: 0.55, roughness: 0.35 }));
      panel.scale.set(d.h, 46, d.w); panel.position.y = 23; m.add(panel);
      for (let i = -1; i <= 1; i++) {
        const rib = new THREE.Mesh(GEO.box, darkMat);
        rib.scale.set(horiz ? 6 : d.h + 3, 40, horiz ? d.w + 3 : 6);
        rib.position.set(horiz ? i * d.h * 0.3 : 0, 23, horiz ? 0 : i * d.w * 0.3);
        m.add(rib);
      }
      const stripe = new THREE.Mesh(GEO.box, mat('#f8fafc', { emissive: '#f8fafc', emissiveIntensity: 0.35 }));
      stripe.scale.set(horiz ? d.h * 0.9 : d.h + 4, 4, horiz ? d.w + 4 : d.w * 0.9);
      stripe.position.y = 34; m.add(stripe);
      m.position.set(cx, 0, cz);
      grp.add(m); return m;
    });
    // Lasers: emitter pylons + beam cylinder (re-aimed each frame if blocked)
    const lasers = level.lasers.map((l) => {
      const beamMat = new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.9 });
      const beam = new THREE.Mesh(GEO.cyl, beamMat);
      grp.add(beam);
      [ [l.x1, l.y1], [l.x2, l.y2] ].forEach(([x, y]) => {
        const pylon = new THREE.Mesh(GEO.cyl, darkMat);
        pylon.scale.set(10, 36, 10); pylon.position.set(toX(y), 18, toZ(x));
        grp.add(pylon);
        const pBase = new THREE.Mesh(GEO.cyl, mat('#7f1d1d', { metalness: 0.5 }));
        pBase.scale.set(15, 7, 15); pBase.position.set(toX(y), 3.5, toZ(x));
        grp.add(pBase);
        const pRing = new THREE.Mesh(GEO.torus, mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.8 }));
        pRing.rotation.x = Math.PI / 2; pRing.scale.setScalar(11); pRing.position.set(toX(y), 22, toZ(x));
        grp.add(pRing);
        const eye = new THREE.Mesh(GEO.sphere, mat('#ef4444', { emissive: '#ef4444', emissiveIntensity: 1.4 }));
        eye.scale.setScalar(5); eye.position.set(toX(y), 30, toZ(x));
        grp.add(eye);
      });
      return beam;
    });
    // Core pedestal + floating octahedron, chips, extract
    const pedestal = new THREE.Group();
    [[34,7,3.5],[27,9,11],[19,10,20]].forEach(([r,h,y])=>{
      const tier = new THREE.Mesh(GEO.cyl, darkMat);
      tier.scale.set(r,h,r); tier.position.y=y; pedestal.add(tier);
    });
    const pedRing = new THREE.Mesh(GEO.torus, mat('#fbbf24',{emissive:'#f59e0b',emissiveIntensity:0.9}));
    pedRing.rotation.x=Math.PI/2; pedRing.scale.setScalar(28); pedRing.position.y=15; pedestal.add(pedRing);
    for(let i=0;i<4;i++){const fin=new THREE.Mesh(GEO.box,darkMat);fin.scale.set(5,26,12);
      fin.position.set(Math.cos(i*Math.PI/2)*26,16,Math.sin(i*Math.PI/2)*26);fin.rotation.y=-i*Math.PI/2;pedestal.add(fin);}
    pedestal.position.set(toX(level.core.y), 0, toZ(level.core.x));
    grp.add(pedestal);
    const core = new THREE.Mesh(GEO.octa, mat('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.9, metalness: 0.65, roughness: 0.25 }));
    core.scale.set(15, 22, 15); core.position.set(toX(level.core.y), 50, toZ(level.core.x));
    grp.add(core);
    const coreShell = new THREE.Mesh(GEO.octa, new THREE.MeshStandardMaterial({color:'#fde68a',transparent:true,opacity:0.28,emissive:'#f59e0b',emissiveIntensity:0.5,metalness:0.2,roughness:0.15}));
    coreShell.scale.set(21,30,21); coreShell.position.copy(core.position); grp.add(coreShell);
    const coreRing1 = new THREE.Mesh(GEO.torus, mat('#fbbf24',{emissive:'#f59e0b',emissiveIntensity:1}));
    coreRing1.scale.setScalar(27); coreRing1.position.copy(core.position); grp.add(coreRing1);
    const coreRing2 = coreRing1.clone(); coreRing2.scale.setScalar(32); grp.add(coreRing2);
    const chips = level.chips.map((ch) => {
      const m = new THREE.Group();
      const board = new THREE.Mesh(GEO.box, mat('#065f46', { metalness: 0.4, roughness: 0.4 }));
      board.scale.set(20, 4, 15); m.add(board);
      const die = new THREE.Mesh(GEO.box, mat('#111827', { metalness: 0.6 }));
      die.scale.set(10, 5, 10); die.position.y = 4; m.add(die);
      const gem = new THREE.Mesh(GEO.octa, mat('#22d3ee', { emissive: '#0891b2', emissiveIntensity: 1 }));
      gem.scale.set(6, 9, 6); gem.position.y = 13; m.add(gem);
      for (let i = 0; i < 4; i++) {
        const pin = new THREE.Mesh(GEO.box, mat('#fbbf24', { metalness: 0.8, roughness: 0.25 }));
        pin.scale.set(3, 3, 3); pin.position.set(-7.5 + i * 5, 1, 9); m.add(pin);
        const pin2 = pin.clone(); pin2.position.z = -9; m.add(pin2);
      }
      m.position.set(toX(ch.y), 24, toZ(ch.x));
      grp.add(m); return m;
    });
    const extract = new THREE.Mesh(GEO.torus, mat('#10b981', { emissive: '#059669', emissiveIntensity: 0.5 }));
    extract.rotation.x = Math.PI / 2; extract.scale.setScalar(level.extract.r);
    extract.position.set(toX(level.extract.y), 9, toZ(level.extract.x));
    grp.add(extract);
    const extractDisc = new THREE.Mesh(GEO.disc, new THREE.MeshBasicMaterial({ color: '#064e3b', transparent: true, opacity: 0.75 }));
    extractDisc.rotation.x = -Math.PI / 2; extractDisc.scale.setScalar(level.extract.r);
    extractDisc.position.set(toX(level.extract.y), 6, toZ(level.extract.x));
    grp.add(extractDisc);
    const exBase = new THREE.Mesh(GEO.cyl, darkMat);
    exBase.scale.set(level.extract.r + 10, 7, level.extract.r + 10);
    exBase.position.set(toX(level.extract.y), 3.5, toZ(level.extract.x)); grp.add(exBase);
    const exInner = new THREE.Mesh(GEO.cyl, mat('#065f46',{emissive:'#059669',emissiveIntensity:0.25,metalness:0.5}));
    exInner.scale.set(level.extract.r * 0.72, 9, level.extract.r * 0.72);
    exInner.position.set(toX(level.extract.y), 4.5, toZ(level.extract.x)); grp.add(exInner);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const px = toX(level.extract.y) + Math.cos(a) * (level.extract.r + 4);
      const pz = toZ(level.extract.x) + Math.sin(a) * (level.extract.r + 4);
      const post = new THREE.Mesh(GEO.cyl, darkMat);
      post.scale.set(5, 42, 5); post.position.set(px, 21, pz); grp.add(post);
      const orb = new THREE.Mesh(GEO.sphere, mat('#34d399',{emissive:'#10b981',emissiveIntensity:1.3}));
      orb.scale.setScalar(6); orb.position.set(px, 46, pz); grp.add(orb);
    }
    const extractBeam = new THREE.Mesh(GEO.cyl, new THREE.MeshBasicMaterial({color:'#34d399',transparent:true,opacity:0.13,depthWrite:false}));
    extractBeam.scale.set(level.extract.r * 0.55, 130, level.extract.r * 0.55);
    extractBeam.position.set(toX(level.extract.y), 80, toZ(level.extract.x));
    grp.add(extractBeam);

    // Actors
    const mkBlob = (r) => {
      const b = new THREE.Mesh(GEO.disc, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.34 }));
      b.rotation.x = -Math.PI / 2; b.scale.setScalar(r); b.position.y = 1.2;
      return b;
    };
    const player = new THREE.Group();
    const suit = mat(engine.skin.agentColor, { metalness: 0.35, roughness: 0.38 });
    const suitDark = mat('#1e293b', { metalness: 0.5, roughness: 0.4 });
    const torso = new THREE.Mesh(GEO.capsule, suit);
    torso.position.y = 34; torso.scale.set(1.05, 0.92, 0.88);
    const chest = new THREE.Mesh(GEO.box, suit);
    chest.scale.set(17, 15, 7); chest.position.set(0, 40, 9);
    const chestLight = new THREE.Mesh(GEO.octa, mat('#22d3ee', { emissive: '#06b6d4', emissiveIntensity: 1.4 }));
    chestLight.scale.set(4, 6, 3); chestLight.position.set(0, 41, 14);
    const pack = new THREE.Mesh(GEO.box, suitDark);
    pack.scale.set(16, 20, 8); pack.position.set(0, 39, -11);
    const packLight = new THREE.Mesh(GEO.box, mat(engine.skin.agentRing, { emissive: engine.skin.agentRing, emissiveIntensity: 1 }));
    packLight.scale.set(10, 3, 2); packLight.position.set(0, 46, -16);
    const head = new THREE.Mesh(GEO.sphere, suit);
    head.scale.set(11, 12, 11); head.position.y = 60;
    const visor = new THREE.Mesh(GEO.sphere, mat('#0ea5e9', { emissive: '#0284c7', emissiveIntensity: 1 }));
    visor.scale.set(9.5, 5.5, 6); visor.position.set(0, 61, 7);
    const crest = new THREE.Mesh(GEO.box, mat(engine.skin.agentRing, { emissive: engine.skin.agentRing, emissiveIntensity: 0.7 }));
    crest.scale.set(3, 7, 15); crest.position.set(0, 72, -1);
    const antenna = new THREE.Mesh(GEO.cyl, suitDark);
    antenna.scale.set(1.2, 14, 1.2); antenna.position.set(9, 70, -3);
    const antTip = new THREE.Mesh(GEO.sphere, mat('#22d3ee', { emissive: '#06b6d4', emissiveIntensity: 1.4 }));
    antTip.scale.setScalar(2.8); antTip.position.set(9, 78, -3);
    const limbs = [];
    [-1, 1].forEach((sgn) => {
      const shoulder = new THREE.Mesh(GEO.sphere, suitDark);
      shoulder.scale.setScalar(7); shoulder.position.set(sgn * 15, 47, 0);
      const arm = new THREE.Group(); arm.position.set(sgn * 16, 46, 0);
      const armMesh = new THREE.Mesh(GEO.capsule, suit);
      armMesh.scale.set(0.42, 0.62, 0.42); armMesh.position.y = -13; arm.add(armMesh);
      const glove = new THREE.Mesh(GEO.sphere, suitDark);
      glove.scale.setScalar(5); glove.position.y = -27; arm.add(glove);
      const leg = new THREE.Group(); leg.position.set(sgn * 7, 24, 0);
      const legMesh = new THREE.Mesh(GEO.capsule, suitDark);
      legMesh.scale.set(0.5, 0.66, 0.5); legMesh.position.y = -11; leg.add(legMesh);
      const boot = new THREE.Mesh(GEO.box, mat('#0f172a', { metalness: 0.4 }));
      boot.scale.set(9, 5, 15); boot.position.set(0, -23, 3); leg.add(boot);
      limbs.push({ arm, leg, sgn });
      player.add(shoulder, arm, leg);
    });
    const ring = new THREE.Mesh(GEO.torus, mat(engine.skin.agentRing, { emissive: engine.skin.agentRing, emissiveIntensity: 0.6 }));
    ring.rotation.x = Math.PI / 2; ring.scale.setScalar(19); ring.position.y = 2.5;
    player.add(mkBlob(19), torso, chest, chestLight, pack, packLight, head, visor, crest, antenna, antTip, ring);
    player.userData.limbs = limbs;
    grp.add(player);

    const echoPool = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const shell = mat(engine.skin.echoColor, { emissive: engine.skin.echoColor, emissiveIntensity: 0.45, metalness: 0.45, roughness: 0.3, transparent: true, opacity: 0.96 });
      const drone = new THREE.Mesh(GEO.sphere, shell);
      drone.scale.set(15, 10, 15); drone.position.y = 36;
      const dome = new THREE.Mesh(GEO.sphere, mat('#e0f2fe', { emissive: engine.skin.echoColor, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 }));
      dome.scale.set(9, 7, 9); dome.position.y = 43;
      const eye = new THREE.Mesh(GEO.sphere, mat('#f8fafc', { emissive: '#ffffff', emissiveIntensity: 1.2 }));
      eye.scale.set(5, 4, 4); eye.position.set(0, 37, 13);
      const rotors = [];
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        const armE = new THREE.Mesh(GEO.box, mat('#1e293b', { metalness: 0.55 }));
        armE.scale.set(17, 3, 4);
        armE.position.set(Math.cos(a) * 15, 40, Math.sin(a) * 15);
        armE.rotation.y = -a; g.add(armE);
        const guardR = new THREE.Mesh(GEO.torus, shell);
        guardR.rotation.x = Math.PI / 2; guardR.scale.setScalar(9);
        guardR.position.set(Math.cos(a) * 24, 42, Math.sin(a) * 24); g.add(guardR);
        const blade = new THREE.Mesh(GEO.box, mat('#e2e8f0', { transparent: true, opacity: 0.75 }));
        blade.scale.set(16, 1, 3); blade.position.copy(guardR.position); g.add(blade);
        rotors.push(blade);
      }
      const beam = new THREE.Mesh(GEO.cone, new THREE.MeshBasicMaterial({ color: engine.skin.echoColor, transparent: true, opacity: 0.15, depthWrite: false }));
      beam.scale.set(16, 34, 16); beam.position.y = 17; beam.rotation.x = Math.PI;
      const ringE = new THREE.Mesh(GEO.torus, shell);
      ringE.rotation.x = Math.PI / 2; ringE.scale.setScalar(17); ringE.position.y = 3;
      g.add(mkBlob(17), drone, dome, eye, beam, ringE);
      g.userData.rotors = rotors;
      g.visible = false; grp.add(g); echoPool.push(g);
    }
    const guardPool = level.guards.map(() => {
      const g = new THREE.Group();
      const armor = mat('#7f1d1d', { metalness: 0.5, roughness: 0.38 });
      const armorDark = mat('#292524', { metalness: 0.55, roughness: 0.42 });
      const torsoG = new THREE.Mesh(GEO.capsule, armor);
      torsoG.position.y = 36; torsoG.scale.set(1.18, 0.98, 0.95);
      const chestG = new THREE.Mesh(GEO.box, armorDark);
      chestG.scale.set(20, 16, 8); chestG.position.set(0, 42, 10);
      const coreG = new THREE.Mesh(GEO.octa, mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 1.3 }));
      coreG.scale.set(5, 7, 3); coreG.position.set(0, 43, 15);
      const helmet = new THREE.Mesh(GEO.sphere, armorDark);
      helmet.scale.set(12, 13, 12); helmet.position.y = 64;
      const visorG = new THREE.Mesh(GEO.box, mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 1.5 }));
      visorG.scale.set(16, 4.5, 5); visorG.position.set(0, 65, 10);
      const hornL = new THREE.Mesh(GEO.cone, armor);
      hornL.scale.set(4, 13, 4); hornL.position.set(-11, 74, 0); hornL.rotation.z = 0.5;
      const hornR = hornL.clone(); hornR.position.x = 11; hornR.rotation.z = -0.5;
      const limbsG = [];
      [-1, 1].forEach((sgn) => {
        const pad = new THREE.Mesh(GEO.sphere, armor);
        pad.scale.set(9, 7, 9); pad.position.set(sgn * 18, 50, 0);
        const arm = new THREE.Group(); arm.position.set(sgn * 19, 48, 0);
        const armMesh = new THREE.Mesh(GEO.capsule, armorDark);
        armMesh.scale.set(0.48, 0.66, 0.48); armMesh.position.y = -14; arm.add(armMesh);
        const fist = new THREE.Mesh(GEO.sphere, armor);
        fist.scale.setScalar(6); fist.position.y = -29; arm.add(fist);
        const leg = new THREE.Group(); leg.position.set(sgn * 8, 25, 0);
        const legMesh = new THREE.Mesh(GEO.capsule, armorDark);
        legMesh.scale.set(0.56, 0.7, 0.56); legMesh.position.y = -12; leg.add(legMesh);
        const boot = new THREE.Mesh(GEO.box, mat('#0c0a09', { metalness: 0.4 }));
        boot.scale.set(10, 5, 16); boot.position.set(0, -24, 3); leg.add(boot);
        limbsG.push({ arm, leg, sgn });
        g.add(pad, arm, leg);
      });
      const ringG = new THREE.Mesh(GEO.torus, mat('#ef4444', { emissive: '#b91c1c', emissiveIntensity: 0.55 }));
      ringG.rotation.x = Math.PI / 2; ringG.scale.setScalar(21); ringG.position.y = 2.5;
      const alertRing = new THREE.Mesh(GEO.torus, mat('#ef4444', { emissive: '#ef4444', emissiveIntensity: 1.4 }));
      alertRing.rotation.x = Math.PI / 2; alertRing.scale.setScalar(24); alertRing.position.y = 4; alertRing.visible = false;
      g.add(mkBlob(21), torsoG, chestG, coreG, helmet, visorG, hornL, hornR, ringG, alertRing);
      g.userData.limbs = limbsG; g.userData.alertRing = alertRing;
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
    dyn = { biome, plates, doors, lasers, core, coreShell, coreRing1, coreRing2, chips, extract, extractBeam, player, echoPool, guardPool, conePool, trailPool, hints };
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
    const viewH = w < 720 ? 830 : 805; // world units tall: vault fills portrait, controls overlay bottom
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
    const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const cx = clampN(toX(engine.camWorldY ?? WORLD_H / 2), -140, 140);
    const cz = clampN(toZ(engine.camWorldX ?? WORLD_W / 2), -140, 140);
    camera.position.set(cx, 640, cz + 560);
    camera.lookAt(cx, 0, cz + 30); // vault fills frame; touch controls overlay the near edge

    // Player
    const p = engine.player;
    dyn.player.position.set(toX(p.y), Math.abs(Math.sin(p.stride * 3.1)) * (p.speed > 18 ? 3 : 0.8), toZ(p.x));
    dyn.player.rotation.y = facing(p.angle);
    const swing = Math.sin(p.stride * 3.1) * (p.speed > 18 ? 0.75 : 0.08);
    dyn.player.userData.limbs.forEach(({ arm, leg, sgn }) => {
      arm.rotation.x = swing * sgn; leg.rotation.x = -swing * sgn;
    });
    // Echoes + ghost trails
    const echoActors = engine.echoes.map((rec) => rec[Math.min(rec.length - 1, Math.max(0, frameIndex))]);
    dyn.echoPool.forEach((g, i) => {
      const a = echoActors[i];
      g.visible = Boolean(a);
      if (a) {
        g.position.set(toX(a.y), Math.sin(t * 5.2 + i * 1.5) * 3, toZ(a.x));
        g.rotation.y = facing(a.angle || 0);
        g.userData.rotors.forEach((r, k) => { r.rotation.y = t * 28 + k * 1.7; });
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
      const gSwing = g.moving ? Math.sin(g.stride * 3.1) * 0.6 : Math.sin(t * 1.8 + i) * 0.05;
      grp.userData.limbs.forEach(({ arm, leg, sgn }) => {
        arm.rotation.x = gSwing * sgn; leg.rotation.x = -gSwing * sgn;
      });
      const cone = dyn.conePool[i];
      cone.position.set(toX(g.y), 2.2, toZ(g.x));
      cone.rotation.z = Math.PI / 2 - g.angle; // sector +X -> three dir (sin a,-cos a), matches engine detection
      const alert = g.alert || 0;
      cone.material.opacity = 0.13 + alert * 0.22 + (g.distracted ? 0.05 : 0);
      cone.material.color.set(alert > 0.04 ? '#ef4444' : g.distracted ? '#fb923c' : '#facc15');
      if (grp.userData.alertRing) {
        grp.userData.alertRing.visible = alert > 0.03;
        grp.userData.alertRing.scale.setScalar(24 + alert * 10);
      }
    });
    // Plates / doors / lasers
    level.plates.forEach((pl, i) => {
      const on = Boolean(engine.plateStates[pl.id]);
      dyn.plates[i].userData.plateMesh.material.emissiveIntensity = on ? 0.95 : 0.12;
      dyn.plates[i].position.y = on ? -2.2 : 0;
    });
    level.doors.forEach((d, i) => {
      const open = engine.doorStates[i] || 0;
      dyn.doors[i].position.y = -open * 44;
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
    dyn.core.visible = dyn.coreShell.visible = dyn.coreRing1.visible = dyn.coreRing2.visible = !engine.hasCore;
    dyn.core.rotation.y = t * 1.6; dyn.coreShell.rotation.y = -t * 0.9;
    dyn.core.position.y = dyn.coreShell.position.y = dyn.coreRing1.position.y = dyn.coreRing2.position.y = 50 + Math.sin(t * 2.4) * 5;
    dyn.coreRing1.rotation.set(t * 0.9, t * 1.3, 0);
    dyn.coreRing2.rotation.set(Math.PI / 2 + t * 0.7, 0, t * 1.1);
    dyn.chips.forEach((m, i) => {
      m.visible = !engine.chipsCollected[i];
      m.rotation.y = t * 2 + i;
      m.position.y = 24 + Math.sin(t * 3 + i * 2) * 4;
    });
    dyn.extract.material.emissiveIntensity = engine.hasCore ? 1.5 : 0.45;
    dyn.extract.rotation.z = t * (engine.hasCore ? 0.9 : 0.25);
    dyn.extractBeam.material.opacity = engine.hasCore ? 0.26 + Math.sin(t * 5) * 0.06 : 0.10;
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
