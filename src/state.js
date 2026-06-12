// 專案狀態管理：資料模型、事件、復原(undo)、存檔
// 內部單位一律為「公尺」，UI 顯示為公分。

let nextId = 1;
export const uid = () => `o${nextId++}`;

export function createEmptyProject() {
  return {
    version: 1,
    walls: [],      // {id, x1,y1,x2,y2, thickness, height}
    openings: [],   // {id, wallId, type:'door'|'window', offset, width, height, sill}
    columns: [],    // {id, x, y, w, d}  樑柱（落地柱）
    furniture: [],  // {id, catalogId, x, y, rot, color?}
    lights: [],     // {id, kind:'downlight'|'pendant', x, y}
    finishes: { floor: 'oak', wall: 'warm-white' },
    background: null, // {dataUrl, scale(m/px), x, y, opacity}
  };
}

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); }
export function emit() { listeners.forEach((fn) => fn(project)); }

export let project = createEmptyProject();

// ── 復原 ──────────────────────────────
const undoStack = [];
const UNDO_LIMIT = 50;

export function pushUndo() {
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
}

export function undo() {
  if (!undoStack.length) return;
  project = JSON.parse(undoStack.pop());
  emit();
}

// ── 物件操作 ──────────────────────────
export function addWall(w) {
  pushUndo();
  const wall = { id: uid(), thickness: 0.12, height: 2.8, ...w };
  project.walls.push(wall);
  emit();
  return wall;
}

export function addOpening(o) {
  pushUndo();
  const def = o.type === 'door'
    ? { width: 0.9, height: 2.1, sill: 0 }
    : { width: 1.5, height: 1.4, sill: 0.9 };
  const op = { id: uid(), ...def, ...o };
  project.openings.push(op);
  emit();
  return op;
}

export function addColumn(c) {
  pushUndo();
  const col = { id: uid(), w: 0.4, d: 0.4, ...c };
  project.columns.push(col);
  emit();
  return col;
}

export function addFurniture(f) {
  pushUndo();
  const item = { id: uid(), rot: 0, ...f };
  project.furniture.push(item);
  emit();
  return item;
}

export function addLight(l) {
  pushUndo();
  const item = { id: uid(), kind: 'downlight', ...l };
  project.lights.push(item);
  emit();
  return item;
}

export function removeObject(id) {
  pushUndo();
  project.walls = project.walls.filter((w) => w.id !== id);
  // 牆被刪除時，附屬的門窗一併移除
  const wallIds = new Set(project.walls.map((w) => w.id));
  project.openings = project.openings.filter((o) => o.id !== id && wallIds.has(o.wallId));
  project.columns = project.columns.filter((c) => c.id !== id);
  project.furniture = project.furniture.filter((f) => f.id !== id);
  project.lights = project.lights.filter((l) => l.id !== id);
  emit();
}

export function findObject(id) {
  for (const key of ['walls', 'openings', 'columns', 'furniture', 'lights']) {
    const hit = project[key].find((o) => o.id === id);
    if (hit) return { kind: key, obj: hit };
  }
  return null;
}

// ── 存檔 / 讀檔 ───────────────────────
const STORAGE_KEY = 'homelab-project';

export function saveToLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
}

export function loadFromLocal() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  try {
    project = { ...createEmptyProject(), ...JSON.parse(raw) };
    syncNextId();
    emit();
    return true;
  } catch {
    return false;
  }
}

export function exportJSON() {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'homelab-project.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function importJSON(text) {
  pushUndo();
  project = { ...createEmptyProject(), ...JSON.parse(text) };
  syncNextId();
  emit();
}

function syncNextId() {
  // 確保新物件 id 不與既有資料衝突
  let max = 0;
  for (const key of ['walls', 'openings', 'columns', 'furniture', 'lights']) {
    for (const o of project[key]) {
      const n = parseInt(String(o.id).replace(/\D/g, ''), 10);
      if (!Number.isNaN(n) && n > max) max = n;
    }
  }
  nextId = max + 1;
}
