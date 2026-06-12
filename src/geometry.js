// 幾何運算工具：距離、投影、房間（封閉迴圈）偵測

export const wallLength = (w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1);

export const wallDir = (w) => {
  const len = wallLength(w) || 1;
  return { x: (w.x2 - w.x1) / len, y: (w.y2 - w.y1) / len };
};

// 點到線段的距離，並回傳投影參數 t (0~1)
export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t, cx, cy };
}

export function polygonArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export function polygonCentroid(pts) {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const cross = p.x * q.y - q.x * p.y;
    a += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  a /= 2;
  if (Math.abs(a) < 1e-9) return pts[0] || { x: 0, y: 0 };
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * 由牆段偵測封閉房間（平面圖 face traversal）。
 * 回傳房間多邊形陣列，每個房間為 {pts:[{x,y}...], area}（牆中心線圍出的面積）。
 * 若無封閉迴圈則回傳 []。
 */
export function detectRooms(walls) {
  const TOL = 0.08;
  const nodes = [];
  const nodeIdx = (x, y) => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < TOL) return i;
    }
    nodes.push({ x, y });
    return nodes.length - 1;
  };

  const adj = new Map(); // node -> [{to, angle}]
  const seen = new Set();
  for (const w of walls) {
    const a = nodeIdx(w.x1, w.y1);
    const b = nodeIdx(w.x2, w.y2);
    if (a === b) continue;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const [u, v] of [[a, b], [b, a]]) {
      if (!adj.has(u)) adj.set(u, []);
      adj.get(u).push({ to: v, angle: Math.atan2(nodes[v].y - nodes[u].y, nodes[v].x - nodes[u].x) });
    }
  }
  for (const list of adj.values()) list.sort((p, q) => p.angle - q.angle);

  const visited = new Set(); // 有向邊 "u>v"
  const rooms = [];
  for (const [u0, list] of adj) {
    for (const e0 of list) {
      if (visited.has(`${u0}>${e0.to}`)) continue;
      // 沿「順時針下一條邊」規則繞行一個 face（內部面為正向）
      const poly = [];
      let u = u0, v = e0.to;
      let guard = 0;
      while (guard++ < 1000) {
        visited.add(`${u}>${v}`);
        poly.push(nodes[u]);
        const back = Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x);
        const out = adj.get(v);
        if (!out || !out.length) break;
        // 找角度嚴格小於 back 的最大者；無則環繞取最大
        let next = null;
        for (let i = out.length - 1; i >= 0; i--) {
          if (out[i].angle < back - 1e-9) { next = out[i]; break; }
        }
        if (!next) next = out[out.length - 1];
        u = v;
        v = next.to;
        if (u === u0 && v === e0.to) break; // 回到起點
      }
      const area = polygonArea(poly);
      if (area > 0.5) rooms.push({ pts: poly.map((p) => ({ ...p })), area });
    }
  }
  rooms.sort((a, b) => b.area - a.area);
  return rooms;
}

/** 所有牆端點的外接矩形（無封閉房間時的退路） */
export function wallsBBox(walls) {
  if (!walls.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of walls) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }
  return { minX, minY, maxX, maxY };
}
