// 應用程式進入點：UI 接線
import {
  project, onChange, emit, pushUndo, undo, findObject, removeObject,
  addWall, addOpening, saveToLocal, loadFromLocal, exportJSON, importJSON,
} from './state.js';
import {
  initEditor2D, setTool, startPlacingFurniture, startCalibrate,
  setSelected, getSelected, redraw, zoomToFit,
} from './editor2d.js';
import * as viewer from './viewer3d.js';
import { FURNITURE, FLOORS, PAINTS, STYLES, LIGHT_KINDS, getFurnitureDef } from './catalog.js';
import { renderBOMHtml } from './bom.js';
import { applyStyle } from './ai.js';
import { wallLength, wallDir } from './geometry.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let is3D = false;
let viewer3dReady = false;

// ── 初始化 ────────────────────────────
function boot() {
  if (!loadFromLocal()) seedDemo();

  initEditor2D({
    canvas: $('#canvas2d'),
    onSelect: renderProps,
    onHint: setHint,
    onToolChange: (t) => {
      $$('#toolbar .tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    },
  });

  wireTopbar();
  wireToolbar();
  wireSidebar();
  wireCatalog();
  wireFinishes();
  wireBackground();
  wireDialogs();
  wireSunPanel();

  // 自動存檔
  let saveTimer = null;
  onChange(() => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveToLocal, 800);
    if (is3D && viewer3dReady) viewer.rebuild();
    renderProps(getSelected());
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    }
  });

  zoomToFit();
  setHint('歡迎使用居研所！左側選擇工具開始繪製，或按「✦ AI 風格佈置」體驗一鍵設計。');
}

function setHint(text) {
  $('#hint-bar').textContent = text || '';
}

// ── 示範格局：兩房一廳 ─────────────────
function seedDemo() {
  // 客廳 4.8×3.6 + 臥室 3.2×3.6（牆在交點處分段，以利房間偵測）
  const W = [
    [0, 0, 4.8, 0], [4.8, 0, 8, 0],
    [8, 0, 8, 3.6],
    [8, 3.6, 4.8, 3.6], [4.8, 3.6, 0, 3.6],
    [0, 3.6, 0, 0],
    [4.8, 0, 4.8, 3.6],
  ];
  for (const [x1, y1, x2, y2] of W) addWall({ x1, y1, x2, y2 });
  const south1 = project.walls[0], south2 = project.walls[1];
  const west = project.walls[5], inner = project.walls[6];
  addOpening({ wallId: south1.id, type: 'window', offset: 2.6, width: 1.8 });
  addOpening({ wallId: south2.id, type: 'window', offset: 1.6, width: 1.4 });
  addOpening({ wallId: west.id, type: 'door', offset: 0.8 });
  addOpening({ wallId: inner.id, type: 'door', offset: 3.0 });
  applyStyle('nordic');
}

// ── 頂部列 ────────────────────────────
function wireTopbar() {
  $('#btn-view-2d').addEventListener('click', () => switchView(false));
  $('#btn-view-3d').addEventListener('click', () => switchView(true));
  $('#btn-undo').addEventListener('click', () => undo());
  $('#btn-save').addEventListener('click', () => { saveToLocal(); setHint('已儲存到瀏覽器。'); });
  $('#btn-export').addEventListener('click', exportJSON);
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importJSON(await file.text());
    zoomToFit();
    setHint('已匯入專案。');
    e.target.value = '';
  });
  $('#btn-snapshot').addEventListener('click', () => {
    viewer.capturePhoto();
    setHint('效果圖已下載。');
  });
  $('#btn-snapshot').classList.add('hidden');
  $('#btn-bom').addEventListener('click', () => {
    $('#bom-content').innerHTML = renderBOMHtml();
    $('#bom-dialog').showModal();
  });
  $('#btn-ai').addEventListener('click', () => $('#ai-dialog').showModal());
}

function switchView(to3D) {
  is3D = to3D;
  $('#btn-view-2d').classList.toggle('active', !to3D);
  $('#btn-view-3d').classList.toggle('active', to3D);
  $('#canvas2d').classList.toggle('hidden', to3D);
  $('#viewer3d-container').classList.toggle('hidden', !to3D);
  $('#toolbar').classList.toggle('hidden', to3D);
  $('#sun-panel').classList.toggle('hidden', !to3D);
  $('#btn-snapshot').classList.toggle('hidden', !to3D);

  if (to3D) {
    if (!viewer3dReady) {
      viewer.initViewer3D($('#viewer3d-container'));
      viewer3dReady = true;
    }
    viewer.rebuild();
    viewer.frameScene();
    viewer.setActive(true);
    setHint('滑鼠左鍵旋轉、右鍵平移、滾輪縮放。調整右上角時刻感受日夜光影。');
  } else {
    viewer.setActive(false);
    redraw();
    setHint('');
  }
}

// ── 工具列 ────────────────────────────
function wireToolbar() {
  $$('#toolbar .tool').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });
}

// ── 右側分頁 ──────────────────────────
function wireSidebar() {
  $$('.tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.tabs button').forEach((b) => b.classList.toggle('active', b === btn));
      $$('.tab-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${btn.dataset.tab}`));
    });
  });
}

// ── 家具庫 ────────────────────────────
function wireCatalog() {
  const render = (filter = '') => {
    const list = $('#catalog-list');
    list.innerHTML = '';
    let lastCat = null;
    for (const def of FURNITURE) {
      if (filter && !def.name.includes(filter) && !def.cat.includes(filter)) continue;
      if (def.cat !== lastCat) {
        lastCat = def.cat;
        const h = document.createElement('div');
        h.className = 'catalog-cat';
        h.textContent = def.cat;
        list.appendChild(h);
      }
      const el = document.createElement('div');
      el.className = 'catalog-item';
      el.innerHTML = `
        <div class="thumb">${def.icon}</div>
        <div class="info">
          <div class="name">${def.name}</div>
          <div class="dims">${Math.round(def.w * 100)}×${Math.round(def.d * 100)}×H${Math.round(def.h * 100)} cm</div>
        </div>
        <div class="price">NT$${def.price.toLocaleString()}</div>`;
      el.addEventListener('click', () => {
        if (is3D) switchView(false);
        startPlacingFurniture(def.id);
      });
      list.appendChild(el);
    }
  };
  render();
  $('#catalog-search').addEventListener('input', (e) => render(e.target.value.trim()));
}

// ── 材質 ──────────────────────────────
function wireFinishes() {
  const renderSwatches = () => {
    const floorList = $('#floor-list');
    floorList.innerHTML = '';
    for (const f of FLOORS) {
      const el = document.createElement('div');
      el.className = 'swatch' + (project.finishes.floor === f.id ? ' active' : '');
      el.innerHTML = `<div class="chip" style="background:${f.color}"></div><div class="lbl">${f.name}<br/>${f.pricePerPing.toLocaleString()}/坪</div>`;
      el.addEventListener('click', () => {
        pushUndo();
        project.finishes.floor = f.id;
        emit();
        renderSwatches();
      });
      floorList.appendChild(el);
    }
    const paintList = $('#paint-list');
    paintList.innerHTML = '';
    for (const p of PAINTS) {
      const el = document.createElement('div');
      el.className = 'swatch' + (project.finishes.wall === p.id ? ' active' : '');
      el.innerHTML = `<div class="chip" style="background:${p.color}"></div><div class="lbl">${p.name}<br/>${p.pricePerM2}/m²</div>`;
      el.addEventListener('click', () => {
        pushUndo();
        project.finishes.wall = p.id;
        emit();
        renderSwatches();
      });
      paintList.appendChild(el);
    }
  };
  renderSwatches();
  onChange(renderSwatches);
}

// ── 底圖 ──────────────────────────────
function wireBackground() {
  $('#bg-upload').addEventListener('click', () => $('#bg-file').click());
  $('#bg-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        pushUndo();
        // 預設讓圖片寬度對應 10 公尺
        project.background = {
          dataUrl: reader.result,
          scale: 10 / img.naturalWidth,
          x: 0, y: 0,
          opacity: ($('#bg-opacity').value | 0) / 100,
        };
        emit();
        setHint('底圖已載入。請用「比例校正」點出一段已知長度（如牆面），輸入實際距離。');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });
  $('#bg-calibrate').addEventListener('click', startCalibrate);
  $('#bg-opacity').addEventListener('input', (e) => {
    if (project.background) {
      project.background.opacity = e.target.value / 100;
      redraw();
    }
  });
  $('#bg-remove').addEventListener('click', () => {
    if (!project.background) return;
    pushUndo();
    project.background = null;
    emit();
  });
}

// ── 對話框 ────────────────────────────
function wireDialogs() {
  $('#bom-close').addEventListener('click', () => $('#bom-dialog').close());
  $('#ai-close').addEventListener('click', () => $('#ai-dialog').close());

  const grid = $('#ai-styles');
  for (const s of STYLES) {
    const card = document.createElement('div');
    card.className = 'style-card';
    card.innerHTML = `
      <div class="palette">${s.palette.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="sname">${s.name}</div>
      <div class="sdesc">${s.desc}</div>`;
    card.addEventListener('click', () => {
      const result = applyStyle(s.id);
      $('#ai-dialog').close();
      setHint(result.msg || '');
      if (result.ok) {
        if (!is3D) switchView(true); // 直接展示 3D 成果
        else { viewer.rebuild(); viewer.frameScene(); }
      }
    });
    grid.appendChild(card);
  }
}

// ── 日照面板 ──────────────────────────
function wireSunPanel() {
  const hourLabel = $('#sun-hour-label');
  $('#sun-hour').addEventListener('input', (e) => {
    const h = parseFloat(e.target.value);
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    hourLabel.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    viewer.setHour(h);
  });
  $('#north-angle').addEventListener('input', (e) => {
    $('#north-label').textContent = `${e.target.value}°`;
    viewer.setNorth(parseFloat(e.target.value));
  });
  $('#lights-on').addEventListener('change', (e) => viewer.setLightsOn(e.target.checked));
}

// ── 屬性面板 ──────────────────────────
function renderProps(id) {
  const form = $('#props-form');
  const empty = $('#props-empty');
  form.innerHTML = '';
  const found = id ? findObject(id) : null;
  empty.classList.toggle('hidden', !!found);
  if (!found) return;

  const { kind, obj } = found;
  const row = (label, inputHtml) => `<div class="prop-row"><label>${label}</label>${inputHtml}</div>`;
  const numInput = (key, value, step = 1) =>
    `<input type="number" data-key="${key}" value="${value}" step="${step}"/>`;

  let title = '';
  let html = '';

  if (kind === 'walls') {
    title = '牆面';
    html += row('長度 (cm)', numInput('len', Math.round(wallLength(obj) * 100)));
    html += row('厚度 (cm)', numInput('thickness', Math.round(obj.thickness * 100)));
    html += row('高度 (cm)', numInput('height', Math.round((obj.height || 2.8) * 100)));
  } else if (kind === 'openings') {
    title = obj.type === 'door' ? '門' : '窗';
    html += row('寬度 (cm)', numInput('width', Math.round(obj.width * 100)));
    html += row('高度 (cm)', numInput('height', Math.round(obj.height * 100)));
    if (obj.type === 'window') html += row('窗台高 (cm)', numInput('sill', Math.round(obj.sill * 100)));
    html += row('距牆端 (cm)', numInput('offset', Math.round(obj.offset * 100)));
  } else if (kind === 'columns') {
    title = '樑柱';
    html += row('寬 (cm)', numInput('w', Math.round(obj.w * 100)));
    html += row('深 (cm)', numInput('d', Math.round(obj.d * 100)));
  } else if (kind === 'furniture') {
    const def = getFurnitureDef(obj.catalogId);
    title = def ? def.name : '家具';
    if (def) {
      html += `<div class="prop-row"><label>尺寸</label><span class="muted">${Math.round(def.w * 100)}×${Math.round(def.d * 100)}×H${Math.round(def.h * 100)} cm</span></div>`;
      html += `<div class="prop-row"><label>價格</label><span class="muted">NT$${def.price.toLocaleString()}</span></div>`;
    }
    html += row('旋轉 (°)', numInput('rotDeg', Math.round((obj.rot * 180) / Math.PI), 15));
    html += row('顏色', `<input type="color" data-key="color" value="${obj.color || '#b9b3a8'}"/>`);
  } else if (kind === 'lights') {
    title = '燈具';
    const opts = LIGHT_KINDS.map((k) => `<option value="${k.id}" ${obj.kind === k.id ? 'selected' : ''}>${k.name}（NT$${k.price}）</option>`).join('');
    html += row('類型', `<select data-key="kind">${opts}</select>`);
  }

  form.innerHTML = `<div class="obj-title">${title}</div>${html}<button class="danger" id="prop-delete">🗑 刪除此物件</button>`;

  form.querySelectorAll('input[data-key], select[data-key]').forEach((input) => {
    input.addEventListener('change', () => {
      pushUndo();
      const key = input.dataset.key;
      const v = input.type === 'number' ? parseFloat(input.value) : input.value;
      if (kind === 'walls') {
        if (key === 'len' && v > 1) {
          const d = wallDir(obj);
          obj.x2 = obj.x1 + d.x * (v / 100);
          obj.y2 = obj.y1 + d.y * (v / 100);
        } else if (key === 'thickness') obj.thickness = Math.max(0.05, v / 100);
        else if (key === 'height') obj.height = Math.max(1, v / 100);
      } else if (kind === 'openings') {
        const wall = project.walls.find((w) => w.id === obj.wallId);
        const len = wall ? wallLength(wall) : Infinity;
        if (key === 'width') obj.width = Math.max(0.3, Math.min(len, v / 100));
        else if (key === 'height') obj.height = Math.max(0.3, v / 100);
        else if (key === 'sill') obj.sill = Math.max(0, v / 100);
        else if (key === 'offset') obj.offset = Math.max(obj.width / 2, Math.min(len - obj.width / 2, v / 100));
      } else if (kind === 'columns') {
        if (key === 'w') obj.w = Math.max(0.1, v / 100);
        else if (key === 'd') obj.d = Math.max(0.1, v / 100);
      } else if (kind === 'furniture') {
        if (key === 'rotDeg') obj.rot = (v * Math.PI) / 180;
        else if (key === 'color') obj.color = v;
      } else if (kind === 'lights') {
        if (key === 'kind') obj.kind = v;
      }
      emit();
    });
  });

  form.querySelector('#prop-delete').addEventListener('click', () => {
    removeObject(id);
    setSelected(null);
  });
}

boot();
