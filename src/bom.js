// 材料清單 (BOM) 與預算估算
import { project } from './state.js';
import { getFurnitureDef, getFloor, getPaint, PRICING, PING_PER_M2 } from './catalog.js';
import { detectRooms, wallsBBox, wallLength } from './geometry.js';

const fmt = (n) => 'NT$ ' + Math.round(n).toLocaleString('zh-TW');

export function computeBOM() {
  const floor = getFloor(project.finishes.floor);
  const paint = getPaint(project.finishes.wall);

  // ── 地板 ──
  const rooms = detectRooms(project.walls);
  let floorM2 = 0;
  if (rooms.length) {
    floorM2 = rooms.reduce((s, r) => s + r.area, 0);
  } else {
    const bb = wallsBBox(project.walls);
    if (bb) floorM2 = (bb.maxX - bb.minX) * (bb.maxY - bb.minY);
  }
  const floorPing = floorM2 * PING_PER_M2;
  const floorCost = floorPing * floor.pricePerPing;

  // ── 牆面與塗料 ──
  let wallLenTotal = 0;
  let wallAreaOneSide = 0;
  let openingArea = 0;
  for (const w of project.walls) {
    const len = wallLength(w);
    wallLenTotal += len;
    wallAreaOneSide += len * (w.height || 2.8);
  }
  let doorCount = 0, windowArea = 0, windowCount = 0;
  for (const o of project.openings) {
    openingArea += o.width * o.height;
    if (o.type === 'door') doorCount++;
    else { windowCount++; windowArea += o.width * o.height; }
  }
  const paintM2 = Math.max(0, (wallAreaOneSide - openingArea) * 2); // 兩面上漆
  const paintCost = paintM2 * paint.pricePerM2;
  const wallCost = Math.max(0, wallAreaOneSide - openingArea) * PRICING.wallPerM2;
  const doorCost = doorCount * PRICING.doorEach;
  const windowCost = windowArea * PRICING.windowPerM2;

  // ── 燈具 ──
  let downCount = 0, pendantCount = 0;
  for (const l of project.lights) {
    if (l.kind === 'pendant') pendantCount++;
    else downCount++;
  }
  const lightCost = downCount * PRICING.downlight + pendantCount * PRICING.pendant;

  // ── 家具 ──
  const fGroups = new Map();
  for (const f of project.furniture) {
    const def = getFurnitureDef(f.catalogId);
    if (!def) continue;
    const g = fGroups.get(def.id) || { def, count: 0 };
    g.count++;
    fGroups.set(def.id, g);
  }
  const furnitureItems = [...fGroups.values()].map((g) => ({
    name: g.def.name, count: g.count, unit: g.def.price, subtotal: g.def.price * g.count,
  }));
  const furnitureCost = furnitureItems.reduce((s, i) => s + i.subtotal, 0);

  const total = floorCost + paintCost + wallCost + doorCost + windowCost + lightCost + furnitureCost;

  return {
    floor, paint, floorM2, floorPing, floorCost,
    wallLenTotal, paintM2, paintCost, wallCost,
    doorCount, doorCost, windowCount, windowArea, windowCost,
    downCount, pendantCount, lightCost,
    furnitureItems, furnitureCost, total,
    roomCount: rooms.length,
  };
}

export function renderBOMHtml() {
  const b = computeBOM();
  if (!project.walls.length) {
    return '<p class="muted">尚未繪製任何牆面。請先在 2D 平面圖中畫出格局。</p>';
  }
  const rows = [];

  rows.push(`<h4>空間概況</h4>
  <table>
    <tr><td>偵測房間數</td><td class="num">${b.roomCount || '—（未封閉）'}</td></tr>
    <tr><td>地板面積</td><td class="num">${b.floorM2.toFixed(1)} m²（約 ${b.floorPing.toFixed(2)} 坪）</td></tr>
    <tr><td>牆體總長</td><td class="num">${b.wallLenTotal.toFixed(1)} m</td></tr>
    <tr><td>油漆面積（雙面扣門窗）</td><td class="num">${b.paintM2.toFixed(1)} m²</td></tr>
  </table>`);

  rows.push(`<h4>工程估算</h4>
  <table>
    <tr><th>項目</th><th class="num">數量</th><th class="num">小計</th></tr>
    <tr><td>地板鋪設（${b.floor.name}）</td><td class="num">${b.floorPing.toFixed(2)} 坪</td><td class="num">${fmt(b.floorCost)}</td></tr>
    <tr><td>牆面塗裝（${b.paint.name}）</td><td class="num">${b.paintM2.toFixed(1)} m²</td><td class="num">${fmt(b.paintCost)}</td></tr>
    <tr><td>隔間牆施作</td><td class="num">${b.wallLenTotal.toFixed(1)} m</td><td class="num">${fmt(b.wallCost)}</td></tr>
    <tr><td>室內門</td><td class="num">${b.doorCount} 樘</td><td class="num">${fmt(b.doorCost)}</td></tr>
    <tr><td>鋁窗</td><td class="num">${b.windowCount} 樘 / ${b.windowArea.toFixed(1)} m²</td><td class="num">${fmt(b.windowCost)}</td></tr>
    <tr><td>燈具（崁燈 ${b.downCount}、吊燈 ${b.pendantCount}）</td><td class="num">${b.downCount + b.pendantCount} 件</td><td class="num">${fmt(b.lightCost)}</td></tr>
  </table>`);

  if (b.furnitureItems.length) {
    rows.push(`<h4>家具清單</h4>
    <table>
      <tr><th>品項</th><th class="num">數量</th><th class="num">單價</th><th class="num">小計</th></tr>
      ${b.furnitureItems.map((i) =>
        `<tr><td>${i.name}</td><td class="num">${i.count}</td><td class="num">${fmt(i.unit)}</td><td class="num">${fmt(i.subtotal)}</td></tr>`
      ).join('')}
    </table>`);
  }

  rows.push(`<table><tr class="total-row"><td>預估總計</td><td class="num">${fmt(b.total)}</td></tr></table>
  <p class="muted" style="font-size:11px">※ 以上為概估參考價，實際金額依品牌、工法與市場行情而異。</p>`);

  return rows.join('');
}
