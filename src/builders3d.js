// 程序化 3D 家具模型：以基本幾何組合出各類家具
// 慣例:回傳的 Group 以原點為平面中心、y=0 為地面、+Z 為家具正面。
import * as THREE from 'three';

const WOOD = '#a07c4f';
const FABRIC = '#b9b3a8';
const METAL = '#4a4d52';
const DARK = '#3a3a3c';

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, ...opts });
}

function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(rTop, rBot, h, color, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 24), mat(color, opts));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ── 各類家具 ─────────────────────────
const BUILDERS = {
  sofa(def, color) {
    const g = new THREE.Group();
    const c = color || FABRIC;
    const { w, d, h } = def;
    const baseH = h * 0.4, backH = h, armW = Math.min(0.18, w * 0.12);
    const base = box(w, baseH, d, c);
    base.position.y = baseH / 2;
    g.add(base);
    const back = box(w, backH, d * 0.25, c);
    back.position.set(0, backH / 2, -d / 2 + d * 0.125);
    g.add(back);
    for (const s of [-1, 1]) {
      const arm = box(armW, h * 0.72, d, c);
      arm.position.set(s * (w / 2 - armW / 2), h * 0.36, 0);
      g.add(arm);
    }
    // 坐墊
    const seatW = w - armW * 2;
    const n = Math.max(1, Math.round(seatW / 0.65));
    for (let i = 0; i < n; i++) {
      const cu = box(seatW / n - 0.03, 0.12, d * 0.6, c);
      cu.position.set(-seatW / 2 + seatW / n * (i + 0.5), baseH + 0.06, d * 0.1);
      g.add(cu);
    }
    return g;
  },

  bed(def, color) {
    const g = new THREE.Group();
    const c = color || '#dde2e6';
    const { w, d, h } = def;
    const frame = box(w, 0.25, d, WOOD);
    frame.position.y = 0.18;
    g.add(frame);
    const mattress = box(w - 0.06, 0.22, d - 0.12, c);
    mattress.position.set(0, 0.41, 0.02);
    g.add(mattress);
    const head = box(w, h, 0.08, WOOD);
    head.position.set(0, h / 2, -d / 2 + 0.04);
    g.add(head);
    // 枕頭
    const pn = w > 1.3 ? 2 : 1;
    for (let i = 0; i < pn; i++) {
      const p = box(w / (pn + 0.4) - 0.08, 0.12, 0.4, '#f5f3ee');
      p.position.set(pn === 1 ? 0 : (i === 0 ? -w / 4 : w / 4), 0.58, -d / 2 + 0.35);
      g.add(p);
    }
    return g;
  },

  table(def, color) {
    const g = new THREE.Group();
    const c = color || WOOD;
    const { w, d, h } = def;
    const top = box(w, 0.04, d, c);
    top.position.y = h - 0.02;
    g.add(top);
    const legR = 0.025;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = cyl(legR, legR, h - 0.04, c);
        leg.position.set(sx * (w / 2 - 0.06), (h - 0.04) / 2, sz * (d / 2 - 0.06));
        g.add(leg);
      }
    }
    return g;
  },

  chair(def, color) {
    const g = new THREE.Group();
    const c = color || WOOD;
    const { w, d, h } = def;
    const seatH = h * 0.55;
    const seat = box(w, 0.05, d, c);
    seat.position.y = seatH;
    g.add(seat);
    const back = box(w, h - seatH, 0.04, c);
    back.position.set(0, seatH + (h - seatH) / 2, -d / 2 + 0.02);
    g.add(back);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = cyl(0.018, 0.018, seatH, c);
        leg.position.set(sx * (w / 2 - 0.04), seatH / 2, sz * (d / 2 - 0.04));
        g.add(leg);
      }
    }
    return g;
  },

  cabinet(def, color) {
    const g = new THREE.Group();
    const c = color || WOOD;
    const { w, d, h } = def;
    const body = box(w, h - 0.08, d, c);
    body.position.y = (h - 0.08) / 2 + 0.08;
    g.add(body);
    for (const sx of [-1, 1]) {
      const leg = cyl(0.02, 0.015, 0.08, METAL);
      leg.position.set(sx * (w / 2 - 0.08), 0.04, 0);
      g.add(leg);
    }
    // 門縫線
    const nDoors = Math.max(2, Math.round(w / 0.5));
    for (let i = 1; i < nDoors; i++) {
      const line = box(0.006, h - 0.14, 0.01, DARK);
      line.position.set(-w / 2 + (w / nDoors) * i, (h - 0.08) / 2 + 0.08, d / 2 + 0.002);
      g.add(line);
    }
    return g;
  },

  wardrobe(def, color) {
    const g = BUILDERS.cabinet(def, color);
    // 把手
    const { w, h, d } = def;
    for (const sx of [-0.05, 0.05]) {
      const handle = cyl(0.008, 0.008, 0.25, METAL);
      handle.position.set(sx * w, h * 0.5, d / 2 + 0.02);
      g.add(handle);
    }
    return g;
  },

  shelf(def, color) {
    const g = new THREE.Group();
    const c = color || WOOD;
    const { w, d, h } = def;
    for (const sx of [-1, 1]) {
      const side = box(0.025, h, d, c);
      side.position.set(sx * (w / 2 - 0.0125), h / 2, 0);
      g.add(side);
    }
    const nShelves = Math.max(3, Math.round(h / 0.38));
    for (let i = 0; i <= nShelves; i++) {
      const s = box(w - 0.05, 0.025, d, c);
      s.position.y = (h / nShelves) * i + 0.0125;
      if (i === nShelves) s.position.y = h - 0.0125;
      g.add(s);
      // 書本裝飾
      if (i < nShelves && Math.random() > 0.3) {
        const bw = (w - 0.1) * (0.3 + Math.random() * 0.5);
        const bk = box(bw, 0.22, d * 0.7, ['#9c6b54', '#5f7470', '#b08f6a', '#6b7a8f'][i % 4]);
        bk.position.set((Math.random() - 0.5) * (w - bw - 0.1), (h / nShelves) * i + 0.14, 0);
        g.add(bk);
      }
    }
    return g;
  },

  tv(def) {
    const g = new THREE.Group();
    const { w, d, h } = def;
    const screen = box(w, h * 0.82, 0.04, '#111114', { roughness: 0.25, metalness: 0.4 });
    screen.position.y = h * 0.59;
    g.add(screen);
    const stand = box(w * 0.4, 0.03, d, DARK);
    stand.position.y = 0.015;
    g.add(stand);
    const pole = box(0.06, h * 0.18, 0.04, DARK);
    pole.position.y = h * 0.12;
    g.add(pole);
    return g;
  },

  rug(def, color) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(def.w, 0.015, def.d),
      mat(color || '#c9b8a3', { roughness: 0.95 }),
    );
    m.position.y = 0.0075;
    m.receiveShadow = true;
    g.add(m);
    return g;
  },

  ruground(def, color) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(def.w / 2, def.w / 2, 0.015, 36),
      mat(color || '#c9b8a3', { roughness: 0.95 }),
    );
    m.position.y = 0.0075;
    m.receiveShadow = true;
    g.add(m);
    return g;
  },

  floorlamp(def, color) {
    const g = new THREE.Group();
    const { h } = def;
    const base = cyl(0.14, 0.16, 0.03, METAL);
    base.position.y = 0.015;
    g.add(base);
    const pole = cyl(0.015, 0.015, h - 0.35, METAL);
    pole.position.y = (h - 0.35) / 2;
    g.add(pole);
    const shade = cyl(0.12, 0.17, 0.3, color || '#e8dcc8', { emissive: '#fff3d6', emissiveIntensity: 0.0 });
    shade.position.y = h - 0.2;
    shade.name = 'lampshade';
    g.add(shade);
    return g;
  },

  plant(def) {
    const g = new THREE.Group();
    const { w, h } = def;
    const pot = cyl(w * 0.3, w * 0.24, h * 0.25, '#8d7060');
    pot.position.y = h * 0.125;
    g.add(pot);
    const trunk = cyl(0.02, 0.03, h * 0.3, '#6b5138');
    trunk.position.y = h * 0.38;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(w * (0.5 - i * 0.08), 12, 10),
        mat('#5a7a4f', { roughness: 0.9 }),
      );
      leaf.scale.y = 0.8;
      leaf.position.y = h * (0.55 + i * 0.16);
      leaf.castShadow = true;
      g.add(leaf);
    }
    return g;
  },

  box(def, color) {
    const g = new THREE.Group();
    const b = box(def.w, def.h, def.d, color || '#c8c9cb', { roughness: 0.4, metalness: 0.3 });
    b.position.y = def.h / 2;
    g.add(b);
    return g;
  },
};

/** 建立家具 3D 模型。def 為型錄定義，color 為風格覆寫色 */
export function buildFurniture(def, color) {
  const builder = BUILDERS[def.builder] || BUILDERS.box;
  const g = builder(def, color);
  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return g;
}
