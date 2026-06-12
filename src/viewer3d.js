// 3D 空間檢視器：牆體（含門窗開口）、自動地板、日照與人造光模擬、效果圖輸出
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { project } from './state.js';
import { getFurnitureDef, getFloor, getPaint } from './catalog.js';
import { detectRooms, wallsBBox, wallLength } from './geometry.js';
import { buildFurniture } from './builders3d.js';

let renderer, scene, camera, controls;
let container;
let active = false;

let sunLight, hemiLight, ambient;
let buildGroup;      // 建築與家具的根節點
let artificialLights = []; // 室內燈 THREE.Light
let state = { hour: 14, north: 0, lightsOn: false };

export function initViewer3D(el) {
  container = el;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#bcd3e8');

  camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(8, 9, 8);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.target.set(0, 0.8, 0);

  hemiLight = new THREE.HemisphereLight('#cfe5ff', '#5f5648', 0.7);
  scene.add(hemiLight);
  ambient = new THREE.AmbientLight('#ffffff', 0.12);
  scene.add(ambient);

  sunLight = new THREE.DirectionalLight('#fff3da', 2.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 80;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 戶外地坪
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 48),
    new THREE.MeshStandardMaterial({ color: '#76805f', roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  scene.add(ground);

  buildGroup = new THREE.Group();
  scene.add(buildGroup);

  new ResizeObserver(resize).observe(container);
  resize();
  animate();
}

function resize() {
  if (!renderer) return;
  const w = container.clientWidth || 1;
  const h = container.clientHeight || 1;
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  if (!active) return;
  controls.update();
  renderer.render(scene, camera);
}

/** 立即同步渲染一幀（切換視圖、重建場景後即時呈現，不等下一個 rAF） */
function renderOnce() {
  if (renderer && scene && camera) renderer.render(scene, camera);
}

export function setActive(on) {
  active = on;
  if (on) { resize(); renderOnce(); }
}

// ── 日照與燈光 ────────────────────────
export function setHour(h) { state.hour = h; updateLighting(); }
export function setNorth(deg) { state.north = deg; updateLighting(); }
export function setLightsOn(on) { state.lightsOn = on; rebuild(); }
export const getLightState = () => ({ ...state });

function updateLighting() {
  const { hour, north } = state;
  // 太陽仰角：6 點日出、18 點日落，正午最高 62°
  const t = (hour - 6) / 12;
  const elev = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * (62 * Math.PI / 180);
  const daylight = hour >= 6 && hour <= 18 && elev > 0.02;

  // 方位角：自北方順時針，正午在正南（180°）
  const azDeg = 180 + (hour - 12) * 15 + north;
  const az = azDeg * Math.PI / 180;
  const R = 30;
  sunLight.position.set(
    Math.sin(az) * Math.cos(elev) * R,
    Math.max(0.5, Math.sin(elev) * R),
    -Math.cos(az) * Math.cos(elev) * R,
  );
  sunLight.target.position.set(0, 0, 0);

  const dayAmount = daylight ? Math.sin(Math.PI * t) : 0;
  sunLight.intensity = daylight ? 1.2 + dayAmount * 1.6 : 0;
  // 黃昏色溫
  const warm = daylight ? Math.pow(1 - dayAmount, 2) : 0;
  sunLight.color.setHSL(0.085 + 0.04 * (1 - warm), warm * 0.85 + 0.12, 0.72);

  hemiLight.intensity = daylight ? 0.35 + dayAmount * 0.5 : 0.06;
  ambient.intensity = daylight ? 0.1 : 0.05;

  // 天空顏色
  const sky = new THREE.Color();
  if (!daylight) sky.set('#10141f');
  else if (dayAmount < 0.25) sky.lerpColors(new THREE.Color('#e8956b'), new THREE.Color('#bcd3e8'), dayAmount / 0.25);
  else sky.set('#bcd3e8');
  scene.background = sky;

  renderer.toneMappingExposure = state.lightsOn && !daylight ? 1.25 : 1.0;
  renderOnce();
}

// ── 場景重建 ──────────────────────────
export function rebuild() {
  if (!buildGroup) return;
  buildGroup.clear();
  for (const l of artificialLights) l.dispose?.();
  artificialLights = [];

  const wallH = 2.8;
  const paint = getPaint(project.finishes.wall);
  const floorDef = getFloor(project.finishes.floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: paint.color, roughness: 0.92 });
  const floorMat = new THREE.MeshStandardMaterial({ color: floorDef.color, roughness: floorDef.rough, metalness: 0.02 });

  // 地板：偵測封閉房間；無封閉迴圈時退回外接矩形
  const rooms = detectRooms(project.walls);
  if (rooms.length) {
    for (const room of rooms) {
      const shape = new THREE.Shape(room.pts.map((p) => new THREE.Vector2(p.x, p.y)));
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(Math.PI / 2); // shape 的 y -> 世界 z
      const mesh = new THREE.Mesh(geo, floorMat);
      mesh.receiveShadow = true;
      mesh.position.y = 0.001;
      buildGroup.add(mesh);
    }
  } else if (project.walls.length) {
    const bb = wallsBBox(project.walls);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(bb.maxX - bb.minX, 0.02, bb.maxY - bb.minY), floorMat);
    mesh.position.set((bb.minX + bb.maxX) / 2, 0.0, (bb.minY + bb.maxY) / 2);
    mesh.receiveShadow = true;
    buildGroup.add(mesh);
  }

  // 牆體（含門窗開口）
  for (const wall of project.walls) {
    buildWall(wall, wallH, wallMat);
  }

  // 樑柱
  for (const c of project.columns) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, wallH, c.d), wallMat);
    m.position.set(c.x, wallH / 2, c.y);
    m.castShadow = m.receiveShadow = true;
    buildGroup.add(m);
  }

  // 家具
  for (const f of project.furniture) {
    const def = getFurnitureDef(f.catalogId);
    if (!def) continue;
    const g = buildFurniture(def, f.color);
    g.position.set(f.x, 0, f.y);
    g.rotation.y = -f.rot; // 2D 平面 y 向下，3D z 向前 → 旋轉取負
    buildGroup.add(g);

    // 立燈光源
    if (def.emitsLight && state.lightsOn) {
      const pl = new THREE.PointLight('#ffd9a0', 12, 6, 2);
      pl.position.set(f.x, def.h - 0.2, f.y);
      buildGroup.add(pl);
      artificialLights.push(pl);
      const shade = g.getObjectByName('lampshade');
      if (shade) shade.material.emissiveIntensity = 0.9;
    }
  }

  // 天花板燈具
  let shadowLightBudget = 2;
  for (const l of project.lights) {
    const fixture = new THREE.Group();
    if (l.kind === 'pendant') {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.6, 8), new THREE.MeshStandardMaterial({ color: '#222' }));
      cord.position.y = wallH - 0.3;
      fixture.add(cord);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.2, 24, 1, true),
        new THREE.MeshStandardMaterial({ color: '#3c3c3e', side: THREE.DoubleSide, emissive: '#ffe2b0', emissiveIntensity: state.lightsOn ? 0.5 : 0 }),
      );
      shade.position.y = wallH - 0.65;
      fixture.add(shade);
    } else {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.02, 20),
        new THREE.MeshStandardMaterial({ color: '#e8e8e8', emissive: '#fff6e0', emissiveIntensity: state.lightsOn ? 1.2 : 0 }),
      );
      ring.position.y = wallH - 0.01;
      fixture.add(ring);
    }
    fixture.position.set(l.x, 0, l.y);
    buildGroup.add(fixture);

    if (state.lightsOn) {
      const isPendant = l.kind === 'pendant';
      const pl = new THREE.PointLight(isPendant ? '#ffdf9e' : '#fff2da', isPendant ? 22 : 14, 9, 2);
      pl.position.set(l.x, isPendant ? wallH - 0.8 : wallH - 0.15, l.y);
      if (shadowLightBudget > 0) {
        pl.castShadow = true;
        pl.shadow.mapSize.set(512, 512);
        shadowLightBudget--;
      }
      buildGroup.add(pl);
      artificialLights.push(pl);
    }
  }

  updateLighting();
  renderOnce();
}

/** 沿牆方向切分實體區段，為門窗留出開口 */
function buildWall(wall, wallH, wallMat) {
  const len = wallLength(wall);
  if (len < 0.01) return;
  const dx = (wall.x2 - wall.x1) / len;
  const dy = (wall.y2 - wall.y1) / len;
  const angle = Math.atan2(dy, dx);
  const t = wall.thickness;
  const h = wall.height || wallH;

  const ops = project.openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => ({
      start: Math.max(0, o.offset - o.width / 2),
      end: Math.min(len, o.offset + o.width / 2),
      o,
    }))
    .sort((a, b) => a.start - b.start);

  const addSeg = (s0, s1, y0, y1) => {
    const segLen = s1 - s0;
    const segH = y1 - y0;
    if (segLen < 0.01 || segH < 0.01) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(segLen, segH, t), wallMat);
    const mid = s0 + segLen / 2;
    m.position.set(wall.x1 + dx * mid, y0 + segH / 2, wall.y1 + dy * mid);
    m.rotation.y = -angle;
    m.castShadow = m.receiveShadow = true;
    buildGroup.add(m);
  };

  let pos = 0;
  for (const { start, end, o } of ops) {
    addSeg(pos, start, 0, h); // 開口前的實牆
    if (o.type === 'door') {
      addSeg(start, end, o.height, h); // 門楣
    } else {
      addSeg(start, end, 0, o.sill);              // 窗台下
      addSeg(start, end, o.sill + o.height, h);   // 窗楣上
      // 玻璃
      const gw = end - start;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(gw, o.height, 0.02),
        new THREE.MeshPhysicalMaterial({ color: '#cfe8f0', transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1 }),
      );
      const mid = start + gw / 2;
      glass.position.set(wall.x1 + dx * mid, o.sill + o.height / 2, wall.y1 + dy * mid);
      glass.rotation.y = -angle;
      buildGroup.add(glass);
      // 窗框
      const frameMat = new THREE.MeshStandardMaterial({ color: '#5a5d61', roughness: 0.5, metalness: 0.4 });
      for (const fy of [o.sill + 0.02, o.sill + o.height - 0.02]) {
        const fr = new THREE.Mesh(new THREE.BoxGeometry(gw, 0.04, t * 0.5), frameMat);
        fr.position.set(wall.x1 + dx * mid, fy, wall.y1 + dy * mid);
        fr.rotation.y = -angle;
        buildGroup.add(fr);
      }
    }
    pos = end;
  }
  addSeg(pos, len, 0, h); // 最後一段實牆
}

/** 將相機對準場景 */
export function frameScene() {
  const bb = wallsBBox(project.walls);
  if (!bb) return;
  const cx = (bb.minX + bb.maxX) / 2;
  const cz = (bb.minY + bb.maxY) / 2;
  const span = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY, 4);
  controls.target.set(cx, 0.8, cz);
  camera.position.set(cx + span * 0.8, span * 0.75, cz + span * 1.05);
  controls.update();
  renderOnce();
}

/** 輸出高解析度效果圖（PNG 下載） */
export function capturePhoto() {
  const w = container.clientWidth, h = container.clientHeight;
  const SCALE = 2;
  renderer.setSize(w * SCALE, h * SCALE, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.setSize(w, h);
  const a = document.createElement('a');
  a.href = url;
  a.download = `homelab-render-${Date.now()}.png`;
  a.click();
}
