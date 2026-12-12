// Hằng số và hàm tra cứu dữ liệu mô hình, rút gọn từ src/data/facades.js + layout.js
// của dự án chỉnh sửa (ARCHI VIEW). Chỉ giữ phần cần để dựng hình, không có phần chỉnh sửa.

export const FLOOR_H = 3.32;
export const BUILDING = Object.freeze({ width: 10, depth: 40, floorHeight: FLOOR_H, floors: 5 });
export const SIDES = ['north', 'east', 'south', 'west'];
export const SIDE_LENGTH = { north: 40, south: 40, east: 10, west: 10 };
// Cạnh liền kề bên trái / phải khi đứng ngoài nhìn vào mặt tường
export const ADJACENT = {
  north: { left: 'west', right: 'east' },
  east: { left: 'north', right: 'south' },
  south: { left: 'east', right: 'west' },
  west: { left: 'south', right: 'north' }
};

// Màu lan can mặc định (dữ liệu xuất ra thường đã có layout.facades.railing)
export const RAILING_COLORS = {
  frame: '#2b3138', bars: '#2b3138', cage: '#2b3138',
  pier: '#333789', pierIn: '#ffffff'
};
// Khối nhô / thụt (tum): các mặt không quay ra ngoài sơn màu này
export const VOLUME_SIDE = '#ffffff';

const FRONT = { blue: '#0b4fa3', white: '#ffffff', yellow: '#fde409', red: '#e8261c' };
const LAYER_PATTERNS = ['frame', 'nested'];
const rnd = (v) => Math.round(v * 100) / 100;

function layerDefaults(pattern, size = 0) {
  const { blue, white, yellow, red } = FRONT;
  if (pattern === 'nested') {
    const rest = size > 0 ? Math.max(0.01, size / 2 - 0.23) : 0.37;
    return [{ color: blue, t: 0.05 }, { color: white, t: 0.18 }, { color: yellow, t: rnd((rest * 2) / 3) }, { color: red }];
  }
  return [{ color: blue, t: 0.05 }, { color: white, t: 0.2 }, { color: yellow, t: 0.12 }, { color: red }];
}

// Lớp sơn của phần tử có hoa văn nhiều lớp (frame / nested), null nếu không phải
export function elementLayers(el) {
  if (!el || !LAYER_PATTERNS.includes(el.pattern)) return null;
  if (Array.isArray(el.layers) && el.layers.length >= 2) return el.layers.map(l => ({ ...l }));
  const size = Math.min(Number(el.w) || 0, Number(el.h) || 0);
  const base = layerDefaults(el.pattern, size);
  const main = el.pattern === 'nested' ? 2 : base.length - 1;
  if (el.color) base[main].color = el.color;
  return base;
}

const ZERO_EXT = Object.freeze({ north: 0, south: 0, east: 0, west: 0 });

export function getSlabExt(layout, floorId) {
  return layout?.slabs?.[floorId - 1] ?? ZERO_EXT;
}

export function getSlabBounds(layout, floorId) {
  const e = getSlabExt(layout, floorId);
  return { minX: -5 - e.south, maxX: 5 + e.north, minZ: -20 - e.east, maxZ: 20 + e.west };
}

export function isBalcony(layout, floorId, side) {
  const s = layout?.slabs?.[floorId - 1];
  return Boolean(s?.balcony) && (s?.[side] ?? 0) > 0.01;
}

export function isEdgeElement(el) {
  return typeof el?.edge === 'boolean' ? el.edge : el?.kind === 'band';
}

// Kiểm tra tối thiểu: đúng tệp xuất từ ARCHI VIEW (5 tầng)
export function checkLayout(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.floors) || data.floors.length !== 5) {
    throw new Error('Tệp model.json không đúng cấu trúc mô hình 5 tầng (hãy dùng nút Xuất JSON của trang chỉnh sửa).');
  }
  return data;
}
