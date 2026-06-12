// 2D 平面圖編輯器：繪牆、門窗、樑柱、家具擺放、量測、底圖描繪
import {
  project, addWall, addOpening, addColumn, addFurniture, addLight,
  removeObject, findObject, pushUndo, emit, onChange,
} from './state.js';
import { getFurnitureDef } from './catalog.js';
import { distToSegment, wallLength, wallDir } from './geometry.js';

let canvas, ctx, dpr = 1;
let onSelectCb = () => {}, onHintCb = () => {}, onToolCb = () => {};

// 視口：world(m) -> screen(px)
const view = { ox: 0, oy: 0, scale: 70 };
const w2sX = (x) => view.ox + x * view.scale;
const w2sY = (y) => view.oy + y * view.scale;
const s2wX = (sx) => (sx - view.ox) / view.scale;
const s2wY = (sy) => (sy - view.oy) / view.scale;

let tool = 'select';
let selectedId = null;

// 各工具暫存狀態
let wallChainStart = null;    // {x,y} 繪牆起點
let cursor = { x: 0, y: 0, sx: 0, sy: 0, snapped: false };
let hoverWall = null;         // 門窗工具：游標附近的牆
let pendingFurniture = null;  // {catalogId, rot} 待放置家具
let measurePts = [];          // 量測工具的點
let calibratePts = [];        // 比例校正的點
let calibrating = false;
let bgImage = null;           // 已解碼的 Image 物件

// 拖曳狀態
let drag = null; // {mode, id, startWX, startWY, orig..., moved}
let panning = null;

const HINTS = {
  select: '點選物件編輯屬性；拖曳移動。選取牆後可拖曳端點調整。Delete 刪除、R 旋轉家具。',
  wall: '點擊放置牆的起點與轉折點，會自動吸附端點與正交方向（按住 Shift 可自由角度）。雙擊、Esc 或右鍵結束。',
  door: '將游標移到牆上，點擊放置門。放置後可在屬性面板調整寬度與位置。',
  window: '將游標移到牆上，點擊放置窗。放置後可在屬性面板調整寬度、高度與窗台高。',
  column: '點擊放置樑柱，於屬性面板調整尺寸。',
  light: '點擊放置天花板燈具（崁燈），可在屬性面板改為吊燈。',
  measure: '點擊兩點量測實際距離。再點一下重新開始。',
  bgmove: '拖曳以移動底圖位置。',
  place: '移動滑鼠決定位置，R 旋轉、點擊放置、Esc 取消。',
  calibrate: '比例校正：請在底圖上點擊「已知實際距離」的兩端（例如某面牆的兩端）。',
};

export function initEditor2D(options) {
  canvas = options.canvas;
  ctx = canvas.getContext('2d');
  onSelectCb = options.onSelect || (() => {});
  onHintCb = options.onHint || (() => {});
  onToolCb = options.onToolChange || (() => {});

  const resize = () => {
    dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, r.width * dpr);
    canvas.height = Math.max(1, r.height * dpr);
    redraw();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  view.ox = canvas.getBoundingClientRect().width / 2 - 150;
  view.oy = canvas.getBoundingClientRect().height / 2 - 150;

  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDblClick);
  canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); cancelAction(); });
  window.addEventListener('keydown', onKeyDown);

  onChange(() => { refreshBgImage(); redraw(); });
  refreshBgImage();
  setTool('select');
}

// ── 工具切換 ──────────────────────────
export function setTool(name) {
  tool = name;
  wallChainStart = null;
  measurePts = [];
  calibrating = false;
  calibratePts = [];
  if (name !== 'place') pendingFurniture = null;
  if (name !== 'select') setSelected(null);
  onHintCb(HINTS[name] || '');
  onToolCb(name);
  redraw();
}
export const getTool = () => tool;

export function startPlacingFurniture(catalogId) {
  pendingFurniture = { catalogId, rot: 0 };
  setTool('place');
}

export function startCalibrate() {
  if (!project.background) { onHintCb('請先上傳底圖。'); return; }
  calibrating = true;
  calibratePts = [];
  tool = 'calibrate';
  onHintCb(HINTS.calibrate);
  onToolCb('calibrate');
}

export function setSelected(id) {
  selectedId = id;
  onSelectCb(id);
  redraw();
}
export const getSelected = () => selectedId;

export function zoomToFit() {
  const pts = [];
  for (const w of project.walls) pts.push([w.x1, w.y1], [w.x2, w.y2]);
  for (const f of project.furniture) pts.push([f.x, f.y]);
  if (!pts.length) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const r = canvas.getBoundingClientRect();
  const pad = 80;
  view.scale = Math.min(
    (r.width - pad * 2) / Math.max(0.5, maxX - minX),
    (r.height - pad * 2) / Math.max(0.5, maxY - minY),
    140,
  );
  view.ox = r.width / 2 - ((minX + maxX) / 2) * view.scale;
  view.oy = r.height / 2 - ((minY + maxY) / 2) * view.scale;
  redraw();
}

// ── 滑鼠事件 ──────────────────────────
function evtPos(e) {
  const r = canvas.getBoundingClientRect();
  return { sx: e.clientX - r.left, sy: e.clientY - r.top };
}

function snapPoint(wx, wy, useOrtho) {
  // 1. 吸附既有牆端點
  for (const w of project.walls) {
    for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) {
      if (Math.hypot(wx - px, wy - py) * view.scale < 12) {
        return { x: px, y: py, snapped: true };
      }
    }
  }
  // 2. 繪牆時的正交吸附
  if (useOrtho && wallChainStart) {
    const dx = wx - wallChainStart.x, dy = wy - wallChainStart.y;
    if (Math.abs(dx) > Math.abs(dy) * 2) wy = wallChainStart.y;
    else if (Math.abs(dy) > Math.abs(dx) * 2) wx = wallChainStart.x;
  }
  // 3. 5cm 網格
  return { x: Math.round(wx * 20) / 20, y: Math.round(wy * 20) / 20, snapped: false };
}

function nearestWall(wx, wy, maxPx = 14) {
  let best = null;
  for (const w of project.walls) {
    const r = distToSegment(wx, wy, w.x1, w.y1, w.x2, w.y2);
    if (r.dist * view.scale < maxPx && (!best || r.dist < best.r.dist)) best = { wall: w, r };
  }
  return best;
}

function hitTest(wx, wy) {
  const px = 10 / view.scale;
  for (const l of project.lights) {
    if (Math.hypot(wx - l.x, wy - l.y) < Math.max(0.18, px)) return l.id;
  }
  for (let i = project.furniture.length - 1; i >= 0; i--) {
    const f = project.furniture[i];
    const def = getFurnitureDef(f.catalogId);
    if (!def) continue;
    // 轉到家具座標系
    const cos = Math.cos(-f.rot), sin = Math.sin(-f.rot);
    const lx = (wx - f.x) * cos - (wy - f.y) * sin;
    const ly = (wx - f.x) * sin + (wy - f.y) * cos;
    if (Math.abs(lx) <= def.w / 2 && Math.abs(ly) <= def.d / 2) return f.id;
  }
  for (const o of project.openings) {
    const w = project.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    const d = wallDir(w);
    const cx = w.x1 + d.x * o.offset, cy = w.y1 + d.y * o.offset;
    const r = distToSegment(wx, wy, cx - d.x * o.width / 2, cy - d.y * o.width / 2, cx + d.x * o.width / 2, cy + d.y * o.width / 2);
    if (r.dist < Math.max(w.thickness, px)) return o.id;
  }
  for (const c of project.columns) {
    if (Math.abs(wx - c.x) <= c.w / 2 + px / 2 && Math.abs(wy - c.y) <= c.d / 2 + px / 2) return c.id;
  }
  const nw = nearestWall(wx, wy);
  if (nw) return nw.wall.id;
  return null;
}

function onMouseDown(e) {
  const { sx, sy } = evtPos(e);
  const wx = s2wX(sx), wy = s2wY(sy);

  if (e.button === 1 || (e.button === 0 && e.altKey)) {
    panning = { sx, sy, ox: view.ox, oy: view.oy };
    e.preventDefault();
    return;
  }
  if (e.button !== 0) return;

  if (calibrating) {
    calibratePts.push({ x: wx, y: wy });
    if (calibratePts.length === 2) finishCalibrate();
    redraw();
    return;
  }

  switch (tool) {
    case 'wall': {
      const p = snapPoint(wx, wy, !e.shiftKey);
      if (!wallChainStart) {
        wallChainStart = p;
      } else if (Math.hypot(p.x - wallChainStart.x, p.y - wallChainStart.y) > 0.05) {
        addWall({ x1: wallChainStart.x, y1: wallChainStart.y, x2: p.x, y2: p.y });
        wallChainStart = p;
      }
      break;
    }
    case 'door':
    case 'window': {
      const nw = nearestWall(wx, wy, 20);
      if (nw) {
        const len = wallLength(nw.wall);
        const defW = tool === 'door' ? 0.9 : 1.5;
        const offset = Math.max(defW / 2, Math.min(len - defW / 2, nw.r.t * len));
        if (len >= defW + 0.1) {
          const op = addOpening({ wallId: nw.wall.id, type: tool, offset });
          setToolKeep('select');
          setSelected(op.id);
        } else {
          onHintCb('這面牆太短，放不下此門窗。');
        }
      }
      break;
    }
    case 'column': {
      const col = addColumn({ x: Math.round(wx * 20) / 20, y: Math.round(wy * 20) / 20 });
      setToolKeep('select');
      setSelected(col.id);
      break;
    }
    case 'light': {
      const l = addLight({ x: Math.round(wx * 20) / 20, y: Math.round(wy * 20) / 20, kind: 'downlight' });
      setSelected(l.id);
      break;
    }
    case 'measure': {
      if (measurePts.length >= 2) measurePts = [];
      measurePts.push({ x: wx, y: wy });
      redraw();
      break;
    }
    case 'place': {
      if (pendingFurniture) {
        const item = addFurniture({
          catalogId: pendingFurniture.catalogId,
          x: Math.round(wx * 20) / 20,
          y: Math.round(wy * 20) / 20,
          rot: pendingFurniture.rot,
        });
        setToolKeep('select');
        setSelected(item.id);
      }
      break;
    }
    case 'bgmove': {
      if (project.background) {
        drag = { mode: 'bg', startWX: wx, startWY: wy, origX: project.background.x, origY: project.background.y, moved: false };
      }
      break;
    }
    case 'select': {
      // 牆端點手把優先
      if (selectedId) {
        const found = findObject(selectedId);
        if (found && found.kind === 'walls') {
          const w = found.obj;
          for (const end of ['1', '2']) {
            const ex = w[`x${end}`], ey = w[`y${end}`];
            if (Math.hypot(wx - ex, wy - ey) * view.scale < 12) {
              pushUndo();
              drag = {
                mode: 'wallend', id: w.id, end, moved: false,
                siblings: findCoincidentEnds(ex, ey),
              };
              return;
            }
          }
        }
      }
      const hit = hitTest(wx, wy);
      setSelected(hit);
      if (hit) {
        const found = findObject(hit);
        if (found) {
          pushUndo();
          drag = {
            mode: found.kind, id: hit, startWX: wx, startWY: wy, moved: false,
            orig: JSON.parse(JSON.stringify(found.obj)),
            siblings: found.kind === 'walls'
              ? { a: findCoincidentEnds(found.obj.x1, found.obj.y1), b: findCoincidentEnds(found.obj.x2, found.obj.y2) }
              : null,
          };
        }
      }
      break;
    }
  }
}

function findCoincidentEnds(x, y) {
  const list = [];
  for (const w of project.walls) {
    if (Math.hypot(w.x1 - x, w.y1 - y) < 0.01) list.push({ id: w.id, end: '1' });
    if (Math.hypot(w.x2 - x, w.y2 - y) < 0.01) list.push({ id: w.id, end: '2' });
  }
  return list;
}

function onMouseMove(e) {
  const { sx, sy } = evtPos(e);
  const wx = s2wX(sx), sWy = s2wY(sy);
  cursor = { x: wx, y: sWy, sx, sy };

  if (panning) {
    view.ox = panning.ox + (sx - panning.sx);
    view.oy = panning.oy + (sy - panning.sy);
    redraw();
    return;
  }

  if (drag) {
    drag.moved = true;
    applyDrag(wx, sWy);
    redraw();
    return;
  }

  if (tool === 'door' || tool === 'window') {
    const nw = nearestWall(wx, sWy, 20);
    hoverWall = nw ? nw.wall : null;
  }
  redraw();
}

function applyDrag(wx, wy) {
  const found = findObject(drag.id || '');
  switch (drag.mode) {
    case 'bg': {
      project.background.x = drag.origX + (wx - drag.startWX);
      project.background.y = drag.origY + (wy - drag.startWY);
      break;
    }
    case 'wallend': {
      const p = snapPoint(wx, wy, false);
      for (const s of drag.siblings) {
        const w = project.walls.find((x) => x.id === s.id);
        if (w) { w[`x${s.end}`] = p.x; w[`y${s.end}`] = p.y; }
      }
      break;
    }
    case 'walls': {
      if (!found) return;
      const dx = Math.round((wx - drag.startWX) * 20) / 20;
      const dy = Math.round((wy - drag.startWY) * 20) / 20;
      // 平移自身，相連牆的共用端點一併跟隨，維持房間封閉
      const w0 = found.obj;
      w0.x1 = drag.orig.x1 + dx; w0.y1 = drag.orig.y1 + dy;
      w0.x2 = drag.orig.x2 + dx; w0.y2 = drag.orig.y2 + dy;
      for (const s of drag.siblings.a) {
        if (s.id === w0.id) continue;
        const w = project.walls.find((x) => x.id === s.id);
        if (w) { w[`x${s.end}`] = w0.x1; w[`y${s.end}`] = w0.y1; }
      }
      for (const s of drag.siblings.b) {
        if (s.id === w0.id) continue;
        const w = project.walls.find((x) => x.id === s.id);
        if (w) { w[`x${s.end}`] = w0.x2; w[`y${s.end}`] = w0.y2; }
      }
      break;
    }
    case 'openings': {
      if (!found) return;
      const o = found.obj;
      const w = project.walls.find((x) => x.id === o.wallId);
      if (!w) return;
      const r = distToSegment(wx, wy, w.x1, w.y1, w.x2, w.y2);
      const len = wallLength(w);
      o.offset = Math.max(o.width / 2, Math.min(len - o.width / 2, r.t * len));
      break;
    }
    case 'furniture':
    case 'columns':
    case 'lights': {
      if (!found) return;
      found.obj.x = Math.round((drag.orig.x + wx - drag.startWX) * 20) / 20;
      found.obj.y = Math.round((drag.orig.y + wy - drag.startWY) * 20) / 20;
      break;
    }
  }
}

function onMouseUp() {
  if (panning) { panning = null; return; }
  if (drag) {
    const moved = drag.moved;
    drag = null;
    if (moved) emit();
  }
}

function onWheel(e) {
  e.preventDefault();
  const { sx, sy } = evtPos(e);
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  const newScale = Math.max(8, Math.min(400, view.scale * factor));
  view.ox = sx - (sx - view.ox) * (newScale / view.scale);
  view.oy = sy - (sy - view.oy) * (newScale / view.scale);
  view.scale = newScale;
  redraw();
}

function onDblClick() {
  if (tool === 'wall') wallChainStart = null;
  redraw();
}

function cancelAction() {
  if (tool === 'wall') wallChainStart = null;
  else if (tool === 'place') setTool('select');
  else if (calibrating) setTool('select');
  redraw();
}

function onKeyDown(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if (document.getElementById('canvas2d').closest('.hidden')) return; // 3D 模式中不處理

  if (e.key === 'Escape') { cancelAction(); if (tool !== 'wall') setTool('select'); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (selectedId) { removeObject(selectedId); setSelected(null); }
  } else if (e.key === 'r' || e.key === 'R') {
    if (pendingFurniture) { pendingFurniture.rot += Math.PI / 4; redraw(); }
    else if (selectedId) {
      const found = findObject(selectedId);
      if (found && found.kind === 'furniture') {
        pushUndo();
        found.obj.rot = (found.obj.rot + Math.PI / 4) % (Math.PI * 2);
        emit();
      }
    }
  } else if (!e.ctrlKey && !e.metaKey) {
    const map = { v: 'select', w: 'wall', d: 'door', n: 'window', c: 'column', l: 'light', m: 'measure' };
    const t = map[e.key.toLowerCase()];
    if (t) setTool(t);
  }
}

// 工具完成單次操作後回到選取，但不清除選取物
function setToolKeep(name) {
  tool = name;
  onHintCb(HINTS[name] || '');
  onToolCb(name);
}

// ── 比例校正 ──────────────────────────
function finishCalibrate() {
  const [a, b] = calibratePts;
  const measured = Math.hypot(b.x - a.x, b.y - a.y); // 目前世界座標下的距離 (m)
  calibrating = false;
  calibratePts = [];
  const input = prompt('這兩點的實際距離是多少公分？', '300');
  setTool('select');
  if (!input) return;
  const realM = parseFloat(input) / 100;
  if (!realM || realM <= 0 || !project.background) return;
  pushUndo();
  const k = realM / measured; // 底圖需要放大的倍率
  const bg = project.background;
  // 以校正第一點 a 為不動點縮放：圖片左上角 p -> a + k*(p - a)
  bg.x = a.x + k * (bg.x - a.x);
  bg.y = a.y + k * (bg.y - a.y);
  bg.scale *= k;
  emit();
}

// ── 底圖 ──────────────────────────────
function refreshBgImage() {
  const bg = project.background;
  if (!bg) { bgImage = null; return; }
  if (bgImage && bgImage._src === bg.dataUrl) return;
  const img = new Image();
  img.onload = () => redraw();
  img.src = bg.dataUrl;
  img._src = bg.dataUrl;
  bgImage = img;
}

// ── 繪製 ──────────────────────────────
export function redraw() {
  if (!ctx) return;
  const r = canvas.getBoundingClientRect();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  ctx.fillStyle = '#23262c';
  ctx.fillRect(0, 0, r.width, r.height);

  drawGrid(r);
  drawBackground();
  drawColumns();
  drawWalls();
  drawOpenings();
  drawFurniture();
  drawLights();
  drawPreviews();
  drawMeasure();
}

function drawGrid(r) {
  const step = view.scale > 30 ? 0.5 : 1;
  const x0 = Math.floor(s2wX(0) / step) * step;
  const x1 = s2wX(r.width);
  const y0 = Math.floor(s2wY(0) / step) * step;
  const y1 = s2wY(r.height);
  ctx.lineWidth = 1;
  for (let x = x0; x <= x1; x += step) {
    const major = Math.abs(x - Math.round(x)) < 1e-6;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(w2sX(x), 0);
    ctx.lineTo(w2sX(x), r.height);
    ctx.stroke();
  }
  for (let y = y0; y <= y1; y += step) {
    const major = Math.abs(y - Math.round(y)) < 1e-6;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(0, w2sY(y));
    ctx.lineTo(r.width, w2sY(y));
    ctx.stroke();
  }
}

function drawBackground() {
  const bg = project.background;
  if (!bg || !bgImage || !bgImage.complete) return;
  ctx.save();
  ctx.globalAlpha = bg.opacity;
  const w = bgImage.naturalWidth * bg.scale * view.scale;
  const h = bgImage.naturalHeight * bg.scale * view.scale;
  ctx.drawImage(bgImage, w2sX(bg.x), w2sY(bg.y), w, h);
  ctx.restore();
}

function drawWalls() {
  for (const w of project.walls) {
    const sel = w.id === selectedId;
    ctx.strokeStyle = sel ? '#e8a87c' : '#c9ccd2';
    ctx.lineWidth = Math.max(2, w.thickness * view.scale);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(w2sX(w.x1), w2sY(w.y1));
    ctx.lineTo(w2sX(w.x2), w2sY(w.y2));
    ctx.stroke();

    // 尺寸標註
    const len = wallLength(w);
    if (len > 0.3 && view.scale > 25) {
      const d = wallDir(w);
      const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
      const nx = -d.y, ny = d.x;
      const off = (w.thickness / 2 + 0.18);
      ctx.fillStyle = sel ? '#e8a87c' : '#8b93a0';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(len * 100)}`, w2sX(mx + nx * off), w2sY(my + ny * off));
    }

    if (sel) {
      for (const [ex, ey] of [[w.x1, w.y1], [w.x2, w.y2]]) {
        ctx.fillStyle = '#e8a87c';
        ctx.beginPath();
        ctx.arc(w2sX(ex), w2sY(ey), 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawOpenings() {
  for (const o of project.openings) {
    const w = project.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    const d = wallDir(w);
    const cx = w.x1 + d.x * o.offset, cy = w.y1 + d.y * o.offset;
    const hw = o.width / 2;
    const a = { x: cx - d.x * hw, y: cy - d.y * hw };
    const b = { x: cx + d.x * hw, y: cy + d.y * hw };
    const sel = o.id === selectedId;

    // 在牆上挖出缺口（畫一條底色粗線）
    ctx.strokeStyle = '#23262c';
    ctx.lineWidth = w.thickness * view.scale + 2;
    ctx.beginPath();
    ctx.moveTo(w2sX(a.x), w2sY(a.y));
    ctx.lineTo(w2sX(b.x), w2sY(b.y));
    ctx.stroke();

    if (o.type === 'door') {
      // 門扇 + 開門弧線
      ctx.strokeStyle = sel ? '#e8a87c' : '#d9b079';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w2sX(a.x), w2sY(a.y));
      ctx.lineTo(w2sX(a.x - d.y * o.width), w2sY(a.y + d.x * o.width));
      ctx.stroke();
      ctx.beginPath();
      const a0 = Math.atan2(d.y, d.x);
      ctx.arc(w2sX(a.x), w2sY(a.y), o.width * view.scale, a0, a0 + Math.PI / 2);
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // 窗：三線符號
      const t = w.thickness;
      ctx.strokeStyle = sel ? '#e8a87c' : '#7fb6d9';
      ctx.lineWidth = 1.5;
      for (const k of [-t / 2, 0, t / 2]) {
        ctx.beginPath();
        ctx.moveTo(w2sX(a.x - d.y * k), w2sY(a.y + d.x * k));
        ctx.lineTo(w2sX(b.x - d.y * k), w2sY(b.y + d.x * k));
        ctx.stroke();
      }
    }
  }
}

function drawColumns() {
  for (const c of project.columns) {
    const sel = c.id === selectedId;
    ctx.fillStyle = sel ? 'rgba(232,168,124,0.5)' : 'rgba(150,155,165,0.55)';
    ctx.strokeStyle = sel ? '#e8a87c' : '#9aa0ab';
    ctx.lineWidth = 1.5;
    const x = w2sX(c.x - c.w / 2), y = w2sY(c.y - c.d / 2);
    const w = c.w * view.scale, h = c.d * view.scale;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    // 斜線填充記號
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y); ctx.lineTo(x, y + h);
    ctx.stroke();
  }
}

function drawFurnitureRect(f, def, ghost = false) {
  const sel = f.id === selectedId;
  ctx.save();
  ctx.translate(w2sX(f.x), w2sY(f.y));
  ctx.rotate(f.rot);
  const w = def.w * view.scale, h = def.d * view.scale;
  ctx.globalAlpha = ghost ? 0.55 : 1;
  ctx.fillStyle = sel ? 'rgba(232,168,124,0.35)' : 'rgba(111,179,184,0.22)';
  ctx.strokeStyle = sel ? '#e8a87c' : '#6fb3b8';
  ctx.lineWidth = 1.5;
  roundRect(-w / 2, -h / 2, w, h, Math.min(6, w / 6));
  ctx.fill();
  ctx.stroke();
  // 方向記號（家具正面）
  ctx.beginPath();
  ctx.moveTo(-w * 0.15, h / 2);
  ctx.lineTo(0, h / 2 + 6);
  ctx.lineTo(w * 0.15, h / 2);
  ctx.stroke();
  if (view.scale > 30) {
    ctx.fillStyle = sel ? '#e8a87c' : '#9fc6c9';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.rotate(-f.rot);
    ctx.fillText(def.name, 0, 0);
  }
  ctx.restore();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFurniture() {
  for (const f of project.furniture) {
    const def = getFurnitureDef(f.catalogId);
    if (def) drawFurnitureRect(f, def);
  }
}

function drawLights() {
  for (const l of project.lights) {
    const sel = l.id === selectedId;
    const x = w2sX(l.x), y = w2sY(l.y);
    ctx.strokeStyle = sel ? '#e8a87c' : '#e8d27c';
    ctx.fillStyle = 'rgba(232,210,124,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    if (l.kind === 'pendant') {
      ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y);
      ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5);
    } else {
      ctx.arc(x, y, 3, 0, Math.PI * 2);
    }
    ctx.stroke();
  }
}

function drawPreviews() {
  // 繪牆預覽
  if (tool === 'wall' && wallChainStart) {
    const p = snapPoint(cursor.x, cursor.y, true);
    ctx.strokeStyle = 'rgba(232,168,124,0.8)';
    ctx.lineWidth = 0.12 * view.scale;
    ctx.beginPath();
    ctx.moveTo(w2sX(wallChainStart.x), w2sY(wallChainStart.y));
    ctx.lineTo(w2sX(p.x), w2sY(p.y));
    ctx.stroke();
    const len = Math.hypot(p.x - wallChainStart.x, p.y - wallChainStart.y);
    ctx.fillStyle = '#e8a87c';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`${Math.round(len * 100)} cm`, w2sX((wallChainStart.x + p.x) / 2) + 10, w2sY((wallChainStart.y + p.y) / 2) - 10);
  }
  // 門窗目標牆提示
  if ((tool === 'door' || tool === 'window') && hoverWall) {
    ctx.strokeStyle = 'rgba(232,168,124,0.6)';
    ctx.lineWidth = hoverWall.thickness * view.scale + 6;
    ctx.beginPath();
    ctx.moveTo(w2sX(hoverWall.x1), w2sY(hoverWall.y1));
    ctx.lineTo(w2sX(hoverWall.x2), w2sY(hoverWall.y2));
    ctx.stroke();
  }
  // 家具放置預覽
  if (tool === 'place' && pendingFurniture) {
    const def = getFurnitureDef(pendingFurniture.catalogId);
    if (def) drawFurnitureRect({ id: '_ghost', x: cursor.x, y: cursor.y, rot: pendingFurniture.rot }, def, true);
  }
  // 校正點
  for (const p of calibratePts) {
    ctx.fillStyle = '#e07a5f';
    ctx.beginPath();
    ctx.arc(w2sX(p.x), w2sY(p.y), 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMeasure() {
  if (tool !== 'measure' || !measurePts.length) return;
  const a = measurePts[0];
  const b = measurePts[1] || cursor;
  ctx.strokeStyle = '#6fb3b8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(w2sX(a.x), w2sY(a.y));
  ctx.lineTo(w2sX(b.x), w2sY(b.y));
  ctx.stroke();
  ctx.setLineDash([]);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  ctx.fillStyle = '#6fb3b8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`${(len * 100).toFixed(1)} cm`, w2sX((a.x + b.x) / 2) + 10, w2sY((a.y + b.y) / 2) - 10);
}
