// AI 風格佈置：一鍵套用風格材質 + 依格局自動生成家具配置
import { project, pushUndo, emit, uid } from './state.js';
import { STYLES, getFurnitureDef } from './catalog.js';
import { detectRooms, polygonCentroid, pointInPolygon } from './geometry.js';

/** 從點 p 沿方向 dir 射線打到多邊形邊界的距離 */
function raycastPolygon(p, dir, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    // 克拉瑪公式解聯立：p + t*dir = a + s*(b-a)
    const denom = dir.x * ey - dir.y * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / denom;
    const s = Math.abs(ey) > Math.abs(ex)
      ? ((p.y + t * dir.y) - a.y) / ey
      : ((p.x + t * dir.x) - a.x) / ex;
    if (t > 0.01 && s >= -0.001 && s <= 1.001) best = Math.min(best, t);
  }
  return best;
}

// 家具面向方向 dir（單位向量）時的旋轉角（2D 慣例：local +y 為正面）
const faceRot = (nx, ny) => Math.atan2(-nx, ny);

export function applyStyle(styleId) {
  const style = STYLES.find((s) => s.id === styleId);
  if (!style) return false;
  if (!project.walls.length) return { ok: false, msg: '請先繪製格局（至少一個封閉房間）。' };

  pushUndo();

  // 1. 套用整體材質
  project.finishes.floor = style.floor;
  project.finishes.wall = style.wall;

  // 2. 自動家具配置（取最大房間作為客廳）
  const rooms = detectRooms(project.walls);
  if (!rooms.length) {
    emit();
    return { ok: true, msg: '已套用風格材質。格局未封閉，無法自動配置家具。' };
  }

  const room = rooms[0];
  const pts = room.pts;
  const centroid = polygonCentroid(pts);
  const colorOf = (catalogId) => {
    const def = getFurnitureDef(catalogId);
    return style.furnitureColors[def.builder];
  };

  const furniture = [];
  const lights = [];
  const place = (catalogId, x, y, rot) => {
    furniture.push({ id: uid(), catalogId, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, rot, color: colorOf(catalogId) });
  };

  // 找最長邊作為沙發牆
  let bestEdge = null, bestLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) { bestLen = len; bestEdge = [a, b]; }
  }
  const [A, B] = bestEdge;
  const e = { x: (B.x - A.x) / bestLen, y: (B.y - A.y) / bestLen }; // 沿牆方向
  let n = { x: -e.y, y: e.x }; // 內法線
  const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  if (!pointInPolygon(mid.x + n.x * 0.4, mid.y + n.y * 0.4, pts)) n = { x: e.y, y: -e.x };

  const sofaDef = getFurnitureDef(bestLen >= 2.6 ? 'sofa-3' : 'sofa-2');
  const wallGap = 0.15; // 牆中心線到家具背面
  const sofa = {
    x: mid.x + n.x * (wallGap + sofaDef.d / 2),
    y: mid.y + n.y * (wallGap + sofaDef.d / 2),
  };
  place(sofaDef.id, sofa.x, sofa.y, faceRot(n.x, n.y));

  // 沙發前的深度（到對面牆）
  const depth = raycastPolygon(sofa, n, pts);

  // 地毯與茶几
  if (depth > 2.2) {
    place('rug-l', sofa.x + n.x * 1.35, sofa.y + n.y * 1.35, faceRot(n.x, n.y));
    place('coffee-table', sofa.x + n.x * 1.15, sofa.y + n.y * 1.15, faceRot(n.x, n.y));
  }

  // 電視牆（沙發對面）
  if (depth > 2.8 && depth < 100) {
    const tvX = sofa.x + n.x * (depth - 0.35);
    const tvY = sofa.y + n.y * (depth - 0.35);
    place('tv-stand', tvX, tvY, faceRot(-n.x, -n.y));
    place('tv', tvX, tvY, faceRot(-n.x, -n.y));
  }

  // 立燈（沙發側邊）與盆栽（沙發另一側）
  const sideOffset = sofaDef.w / 2 + 0.4;
  const lampPos = { x: sofa.x + e.x * sideOffset, y: sofa.y + e.y * sideOffset };
  if (pointInPolygon(lampPos.x, lampPos.y, pts)) place('floor-lamp', lampPos.x, lampPos.y, 0);
  const plantPos = { x: sofa.x - e.x * sideOffset, y: sofa.y - e.y * sideOffset };
  if (pointInPolygon(plantPos.x, plantPos.y, pts)) place('plant-l', plantPos.x, plantPos.y, 0);

  // 書架（靠沙發牆遠端）
  const shelfPos = { x: mid.x + e.x * (bestLen / 2 - 0.6) + n.x * 0.35, y: mid.y + e.y * (bestLen / 2 - 0.6) + n.y * 0.35 };
  if (room.area > 14 && pointInPolygon(shelfPos.x, shelfPos.y, pts)) {
    place('bookshelf', shelfPos.x, shelfPos.y, faceRot(n.x, n.y));
  }

  // 大空間加入餐桌組（移向房間長軸的另一半）
  if (room.area >= 18) {
    const spanAlongE = raycastPolygon(centroid, e, pts) + raycastPolygon(centroid, { x: -e.x, y: -e.y }, pts);
    const dpos = {
      x: centroid.x + e.x * Math.min(spanAlongE / 4, 1.8),
      y: centroid.y + e.y * Math.min(spanAlongE / 4, 1.8),
    };
    const dt = getFurnitureDef('dining-4');
    if (pointInPolygon(dpos.x, dpos.y, pts)) {
      place('dining-4', dpos.x, dpos.y, faceRot(n.x, n.y));
      // 四張餐椅
      const chairGap = dt.d / 2 + 0.35;
      for (const [ox, oy, fx, fy] of [
        [e.x * dt.w / 4, e.y * dt.w / 4, -n.x, -n.y],
        [-e.x * dt.w / 4, -e.y * dt.w / 4, -n.x, -n.y],
      ]) {
        place('dining-chair', dpos.x + ox + n.x * chairGap, dpos.y + oy + n.y * chairGap, faceRot(fx, fy));
        place('dining-chair', dpos.x + ox - n.x * chairGap, dpos.y + oy - n.y * chairGap, faceRot(-fx, -fy));
      }
    }
  }

  // 3. 燈光配置：客廳中心吊燈 + 周邊崁燈網格
  lights.push({ id: uid(), kind: 'pendant', x: Math.round(centroid.x * 100) / 100, y: Math.round(centroid.y * 100) / 100 });
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const nx = Math.max(2, Math.round((maxX - minX) / 1.8));
  const ny = Math.max(2, Math.round((maxY - minY) / 1.8));
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const lx = minX + ((i + 0.5) * (maxX - minX)) / nx;
      const ly = minY + ((j + 0.5) * (maxY - minY)) / ny;
      if (!pointInPolygon(lx, ly, pts)) continue;
      if (Math.hypot(lx - centroid.x, ly - centroid.y) < 0.9) continue; // 避開吊燈
      lights.push({ id: uid(), kind: 'downlight', x: Math.round(lx * 100) / 100, y: Math.round(ly * 100) / 100 });
    }
  }

  // 其他房間：簡單臥室配置（次大房間放床與衣櫃）
  if (rooms.length > 1 && rooms[1].area >= 6) {
    layoutBedroom(rooms[1], place, lights);
  }

  project.furniture = furniture;
  project.lights = lights;
  emit();
  return { ok: true, msg: `已套用「${style.name}」：材質配色 + ${furniture.length} 件家具 + ${lights.length} 盞燈。` };
}

function layoutBedroom(room, place, lights) {
  const pts = room.pts;
  const centroid = polygonCentroid(pts);
  // 床靠最長邊
  let bestEdge = null, bestLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) { bestLen = len; bestEdge = [a, b]; }
  }
  const [A, B] = bestEdge;
  const e = { x: (B.x - A.x) / bestLen, y: (B.y - A.y) / bestLen };
  let n = { x: -e.y, y: e.x };
  const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  if (!pointInPolygon(mid.x + n.x * 0.4, mid.y + n.y * 0.4, pts)) n = { x: e.y, y: -e.x };

  const bedDef = getFurnitureDef(room.area >= 9 ? 'bed-q' : 'bed-s');
  const bed = { x: mid.x + n.x * (0.15 + bedDef.d / 2), y: mid.y + n.y * (0.15 + bedDef.d / 2) };
  place(bedDef.id, bed.x, bed.y, faceRot(n.x, n.y));

  // 床頭櫃
  const nsOff = bedDef.w / 2 + 0.35;
  const ns1 = { x: bed.x + e.x * nsOff - n.x * (bedDef.d / 2 - 0.25), y: bed.y + e.y * nsOff - n.y * (bedDef.d / 2 - 0.25) };
  if (pointInPolygon(ns1.x, ns1.y, pts)) place('nightstand', ns1.x, ns1.y, faceRot(n.x, n.y));

  // 衣櫃（對面牆）
  const depth = raycastPolygon(bed, n, pts);
  if (depth > bedDef.d + 1.2 && depth < 100) {
    const wd = getFurnitureDef('wardrobe');
    place('wardrobe', bed.x + n.x * (depth - 0.35), bed.y + n.y * (depth - 0.35), faceRot(-n.x, -n.y));
  }

  lights.push({ id: uid(), kind: 'downlight', x: Math.round(centroid.x * 100) / 100, y: Math.round(centroid.y * 100) / 100 });
}
