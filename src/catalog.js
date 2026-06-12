// 家具型錄、地板 / 塗料材質庫、風格定義
// 尺寸單位：公尺。價格單位：新台幣。

export const FURNITURE = [
  // ── 客廳 ──
  { id: 'sofa-3', name: '三人沙發', cat: '客廳', icon: '🛋', w: 2.1, d: 0.9, h: 0.85, price: 32000, builder: 'sofa' },
  { id: 'sofa-2', name: '雙人沙發', cat: '客廳', icon: '🛋', w: 1.6, d: 0.9, h: 0.85, price: 24000, builder: 'sofa' },
  { id: 'sofa-1', name: '單人扶手椅', cat: '客廳', icon: '🪑', w: 0.85, d: 0.85, h: 0.8, price: 12000, builder: 'sofa' },
  { id: 'coffee-table', name: '茶几', cat: '客廳', icon: '🟫', w: 1.1, d: 0.6, h: 0.42, price: 6500, builder: 'table' },
  { id: 'tv-stand', name: '電視櫃', cat: '客廳', icon: '📺', w: 1.8, d: 0.4, h: 0.5, price: 9800, builder: 'cabinet' },
  { id: 'tv', name: '電視 55"', cat: '客廳', icon: '🖥', w: 1.23, d: 0.08, h: 0.71, price: 22000, builder: 'tv' },
  { id: 'rug-l', name: '地毯 (大)', cat: '客廳', icon: '▦', w: 2.0, d: 1.4, h: 0.02, price: 4200, builder: 'rug' },
  { id: 'bookshelf', name: '開放書架', cat: '客廳', icon: '📚', w: 0.8, d: 0.3, h: 1.8, price: 7500, builder: 'shelf' },
  // ── 餐廚 ──
  { id: 'dining-4', name: '四人餐桌', cat: '餐廚', icon: '🍽', w: 1.35, d: 0.8, h: 0.75, price: 15000, builder: 'table' },
  { id: 'dining-chair', name: '餐椅', cat: '餐廚', icon: '🪑', w: 0.45, d: 0.5, h: 0.82, price: 2800, builder: 'chair' },
  { id: 'sideboard', name: '餐邊櫃', cat: '餐廚', icon: '🗄', w: 1.2, d: 0.4, h: 0.85, price: 11000, builder: 'cabinet' },
  { id: 'fridge', name: '冰箱', cat: '餐廚', icon: '🧊', w: 0.7, d: 0.7, h: 1.8, price: 28000, builder: 'box' },
  { id: 'kitchen-counter', name: '廚房檯面 (一字)', cat: '餐廚', icon: '🔪', w: 2.4, d: 0.6, h: 0.9, price: 45000, builder: 'cabinet' },
  // ── 臥室 ──
  { id: 'bed-q', name: '雙人床 (Queen)', cat: '臥室', icon: '🛏', w: 1.58, d: 2.1, h: 0.95, price: 26000, builder: 'bed' },
  { id: 'bed-s', name: '單人床', cat: '臥室', icon: '🛏', w: 1.06, d: 2.0, h: 0.9, price: 15000, builder: 'bed' },
  { id: 'wardrobe', name: '衣櫃', cat: '臥室', icon: '🚪', w: 1.6, d: 0.6, h: 2.2, price: 21000, builder: 'wardrobe' },
  { id: 'nightstand', name: '床頭櫃', cat: '臥室', icon: '🛎', w: 0.45, d: 0.4, h: 0.5, price: 3500, builder: 'cabinet' },
  { id: 'desk', name: '書桌', cat: '臥室', icon: '💻', w: 1.2, d: 0.6, h: 0.74, price: 8800, builder: 'table' },
  { id: 'desk-chair', name: '工作椅', cat: '臥室', icon: '🪑', w: 0.55, d: 0.55, h: 0.9, price: 5600, builder: 'chair' },
  // ── 裝飾 ──
  { id: 'floor-lamp', name: '立燈', cat: '裝飾', icon: '💡', w: 0.35, d: 0.35, h: 1.55, price: 3200, builder: 'floorlamp', emitsLight: true },
  { id: 'plant-l', name: '大型盆栽', cat: '裝飾', icon: '🪴', w: 0.45, d: 0.45, h: 1.4, price: 1800, builder: 'plant' },
  { id: 'rug-round', name: '圓形地毯', cat: '裝飾', icon: '⬤', w: 1.2, d: 1.2, h: 0.02, price: 2600, builder: 'ruground' },
];

export const getFurnitureDef = (catalogId) => FURNITURE.find((f) => f.id === catalogId);

// ── 燈具（天花板，2D 燈具工具放置）──
export const LIGHT_KINDS = [
  { id: 'downlight', name: '崁燈', icon: '◉', price: 450 },
  { id: 'pendant', name: '吊燈', icon: '⏷', price: 4800 },
];

// ── 地板材質 ──
export const FLOORS = [
  { id: 'oak', name: '橡木地板', color: '#c8a06a', pricePerPing: 4500, rough: 0.7 },
  { id: 'walnut', name: '胡桃木地板', color: '#7a5638', pricePerPing: 5200, rough: 0.7 },
  { id: 'ash', name: '淺色梣木', color: '#e0cba8', pricePerPing: 4800, rough: 0.75 },
  { id: 'tile-grey', name: '灰色石紋磚', color: '#9b9b98', pricePerPing: 3800, rough: 0.35 },
  { id: 'tile-white', name: '白色拋光磚', color: '#dcdcd8', pricePerPing: 3600, rough: 0.2 },
  { id: 'concrete', name: '水泥粉光', color: '#8d8d8a', pricePerPing: 3000, rough: 0.85 },
];

// ── 牆面塗料 ──
export const PAINTS = [
  { id: 'warm-white', name: '暖白', color: '#f2ede4', pricePerM2: 180 },
  { id: 'pure-white', name: '純白', color: '#f7f7f5', pricePerM2: 180 },
  { id: 'sage', name: '鼠尾草綠', color: '#b8c4ad', pricePerM2: 220 },
  { id: 'fog-blue', name: '霧霾藍', color: '#a8b8c4', pricePerM2: 220 },
  { id: 'greige', name: '奶茶灰', color: '#d6ccc0', pricePerM2: 200 },
  { id: 'charcoal', name: '炭灰', color: '#5a5d61', pricePerM2: 240 },
];

export const getFloor = (id) => FLOORS.find((f) => f.id === id) || FLOORS[0];
export const getPaint = (id) => PAINTS.find((p) => p.id === id) || PAINTS[0];

// ── AI 風格定義 ──
// furnitureColors: 各 builder 的主色覆寫，營造風格一致性
export const STYLES = [
  {
    id: 'nordic', name: '北歐風',
    desc: '淺木地板、霧感白牆、大量織品與綠植，明亮放鬆。',
    palette: ['#e0cba8', '#f2ede4', '#b8c4ad', '#d97d54'],
    floor: 'ash', wall: 'warm-white',
    furnitureColors: { sofa: '#cfd6cc', bed: '#dde2e6', table: '#d9c49a', cabinet: '#e8e0d2', chair: '#d9c49a', shelf: '#d9c49a', wardrobe: '#eceae4', rug: '#c9b8a3' },
  },
  {
    id: 'industrial', name: '工業風',
    desc: '水泥粉光、深色金屬與皮革，個性強烈的粗獷質感。',
    palette: ['#8d8d8a', '#5a5d61', '#6b4a2f', '#2e2e30'],
    floor: 'concrete', wall: 'charcoal',
    furnitureColors: { sofa: '#6b4a2f', bed: '#4d4f52', table: '#3c3c3e', cabinet: '#454547', chair: '#3c3c3e', shelf: '#454547', wardrobe: '#3a3a3c', rug: '#5d5a55' },
  },
  {
    id: 'muji', name: '日式無印風',
    desc: '原木與米白的低彩度組合，簡約收納、溫潤侘寂。',
    palette: ['#c8a06a', '#f2ede4', '#d6ccc0', '#a39482'],
    floor: 'oak', wall: 'greige',
    furnitureColors: { sofa: '#e3ddd0', bed: '#efe9dd', table: '#c8a06a', cabinet: '#cfb88f', chair: '#c8a06a', shelf: '#cfb88f', wardrobe: '#d8c5a0', rug: '#ddd3c2' },
  },
];

// ── 其他估價參數 ──
export const PRICING = {
  wallPerM2: 1600,        // 隔間牆施作（輕隔間，每平方公尺）
  doorEach: 8500,         // 室內門（含門框五金）
  windowPerM2: 9000,      // 鋁窗（每平方公尺）
  downlight: 450,
  pendant: 4800,
};

export const PING_PER_M2 = 0.3025; // 1 m² = 0.3025 坪
