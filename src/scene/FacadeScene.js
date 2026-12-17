// Bản rút gọn của src/scene/FacadeScene.js (dự án chỉnh sửa ARCHI VIEW), chỉ để XEM:
// giữ nguyên cách dựng mặt đứng, sàn nhô, ban công, lan can, rào, hoa văn và ảnh;
// bỏ chọn / kéo phần tử, chốt kéo sàn và đi bộ.
import * as THREE from 'three';
import { BuildingScene } from './BuildingScene.js';
import {
  ADJACENT, BUILDING, RAILING_COLORS, VOLUME_SIDE, SIDES, SIDE_LENGTH,
  elementLayers, getSlabBounds, getSlabExt, isBalcony, isEdgeElement
} from './modelData.js';

const H = () => BUILDING.floorHeight;
const SLAB_COVER = 0.25; // bề dày sàn cần che ở mép ban công
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const toColor = (hex) => new THREE.Color(hex);
// Vật liệu sơn có ghi chú tên + mã màu (để chạm vào xem mã màu)
const paintMat = (opts, paint) => {
  const m = new THREE.MeshStandardMaterial(opts);
  m.userData.paint = paint;
  return m;
};

// Hướng của từng cạnh: right = chiều "sang phải" khi đứng ngoài nhìn vào, normal = pháp tuyến ra ngoài
const SIDE_FRAME = {
  north: { rot: Math.PI / 2 },
  east: { rot: Math.PI },
  south: { rot: -Math.PI / 2 },
  west: { rot: 0 }
};

function sideOrigin(side, ext) {
  switch (side) {
    case 'north': return new THREE.Vector3(5 + ext.north, 0, 20);
    case 'east': return new THREE.Vector3(5, 0, -20 - ext.east);
    case 'south': return new THREE.Vector3(-5 - ext.south, 0, -20);
    default: return new THREE.Vector3(-5, 0, 20 + ext.west);
  }
}

function shade(hex, factor) {
  const c = toColor(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

function strHash(str) {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(str.length / 4096));
  for (let i = 0; i < str.length; i += step) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return `${(h >>> 0).toString(36)}-${str.length}`;
}

export class FacadeScene extends BuildingScene {
  // images: Map<src, HTMLImageElement> đã tải sẵn (ảnh chèn trên tường)
  constructor(container, layout, { images } = {}) {
    super(container, layout);
    this.showElevations = true;
    this.showCages = true;
    this.patternCache = new Map();
    this.imageCache = new Map();
    this.textureCache = new Map();
    this.cacheGeneration = 0;
    this.pendingImageRebuild = false;
    for (const [src, img] of images ?? []) this.imageCache.set(src, { img, ready: true, hash: strHash(src) });
    this.rebuild();
  }

  // ------------------------------------------------------------------ dựng mô hình
  rebuild() {
    super.rebuild();
    if (!this.modelRoot || this.patternCache === undefined) return;
    this.cacheGeneration++;
    this.buildRoofSlab();
    this.buildElevations();
    this.pruneTextureCache();
  }

  clearModel() {
    // Giữ lại texture dùng chung (mẫu hoa văn, ảnh) để không phải tạo lại mỗi lần dựng
    if (this.facadeRoot) {
      this.facadeRoot.traverse(obj => {
        const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
        for (const m of mats) if (m.userData?.keepMap) m.map = null;
      });
      this.facadeRoot = null;
    }
    super.clearModel();
  }

  buildSlab(floor, group) {
    const b = getSlabBounds(this.layout, floor.id);
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    // Có mặt đứng: sàn thụt vào trong mép, để mặt tường / dải mép sàn che kín
    const overhang = this.showElevations ? -0.02 : 0.32;
    const slab = this.box(group, w + overhang, 0.23, d + overhang, floor.id === 5 ? 0xd5d1c9 : 0xe1e5eb, cx, -0.135, cz, false);
    slab.receiveShadow = true;
    const inset = this.showElevations ? 0.03 : 0;
    const surface = this.box(group, w - inset, 0.035, d - inset, floor.id === 5 ? 0xc8c6bd : 0xe7d7c7, cx, 0.012, cz, false);
    surface.receiveShadow = true;
    // Phần sàn nhô ra ngoài khung 10 × 40 m: viền nhạt như trang chỉnh sửa
    if (b.minZ < -20.01) this.box(group, w, 0.04, 0.05, 0xf59e0b, cx, 0.035, -20, false, { transparent: true, opacity: 0.55 });
    if (b.maxZ > 20.01) this.box(group, w, 0.04, 0.05, 0xf59e0b, cx, 0.035, 20, false, { transparent: true, opacity: 0.55 });
    if (b.minX < -5.01) this.box(group, 0.05, 0.04, d, 0xf59e0b, -5, 0.035, cz, false, { transparent: true, opacity: 0.55 });
    if (b.maxX > 5.01) this.box(group, 0.05, 0.04, d, 0xf59e0b, 5, 0.035, cz, false, { transparent: true, opacity: 0.55 });
    for (const x of [-4.88, 4.88]) {
      for (const z of [-19.84, -10.2, 0, 10, 19.84]) {
        if (!this.showWalls || (x > 0 && !this.showFacade && !this.walkMode)) continue;
        this.box(group, 0.24, BUILDING.floorHeight - 0.16, 0.24, 0xe0e6e9, x, (BUILDING.floorHeight - 0.16) / 2, z, false);
      }
    }
  }

  buildRoofSlab() {
    if (!this.showElevations) return;
    const b = getSlabBounds(this.layout, 5);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(b.maxX - b.minX - 0.02, 0.2, b.maxZ - b.minZ - 0.02),
      new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 })
    );
    roof.position.set((b.minX + b.maxX) / 2, 5 * H() - 0.1, (b.minZ + b.maxZ) / 2);
    roof.receiveShadow = true;
    roof.castShadow = this.renderer.shadowMap.enabled;
    this.modelRoot.add(roof);
  }

  stripRange(f) {
    return { y0: f === 1 ? -0.38 : (f - 1) * H(), y1: f === BUILDING.floors ? Infinity : f * H() };
  }

  // recess = true: đặt mặt tường lùi về khung 10 × 40 m (tầng có ban công hở)
  stripFrame(side, f, recess = false) {
    const raw = getSlabExt(this.layout, f);
    const ext = recess ? { ...raw, [side]: 0 } : raw;
    return { origin: sideOrigin(side, ext), rot: SIDE_FRAME[side].rot, ext };
  }

  wallVisible(wall) {
    return wall.visible !== false && this.showElevations;
  }

  buildElevations() {
    const walls = this.layout?.facades?.walls;
    if (!walls?.length) return;
    const root = new THREE.Group();
    root.name = 'elevations';
    this.modelRoot.add(root);
    this.facadeRoot = root;
    const floors = [1, 2, 3, 4, 5];

    for (const wall of walls) {
      if (!this.wallVisible(wall)) continue;
      const wallGroup = new THREE.Group();
      root.add(wallGroup);
      for (const f of floors) this.buildWallStrip(wallGroup, wall, f, walls);
      wall.elements.forEach((element, index) => {
        const g = new THREE.Group();
        root.add(g);
        for (const f of floors) this.buildElementPiece(g, wall, element, f, index);
      });
    }
    this.paintTag = null;

    // Mặt dưới phần sàn nhô thêm so với tầng dưới: sơn theo màu dải mép sàn, không lộ màu sàn
    for (const f of floors) {
      if (f < 2) continue;
      for (const wall of walls) {
        if (!this.wallVisible(wall)) continue;
        const cur = getSlabExt(this.layout, f);
        const below = getSlabExt(this.layout, f - 1);
        const extra = cur[wall.side] - (isBalcony(this.layout, f - 1, wall.side) ? cur[wall.side] : below[wall.side]);
        if (extra < 0.01) continue;
        const slabY = (f - 1) * H();
        const band = [...wall.elements].reverse().find(e => isEdgeElement(e) && Math.abs(e.y + e.h - slabY) < 0.06 && e.w >= wall.length * 0.5);
        const g = new THREE.Group();
        g.position.copy(sideOrigin(wall.side, cur));
        g.rotation.y = SIDE_FRAME[wall.side].rot;
        root.add(g);
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(wall.length, extra + 0.02),
          paintMat({ color: toColor(band?.color ?? wall.baseColor), roughness: 0.9 },
            { name: `Mặt dưới sàn nhô – ${wall.name ?? wall.side}`, color: band?.color ?? wall.baseColor })
        );
        plane.rotation.x = Math.PI / 2;
        plane.position.set(wall.offset + wall.length / 2, slabY - SLAB_COVER - 0.003, -extra / 2);
        g.add(plane);
      }
    }

    // Lan can ban công ở mép sàn nhô (tầng có ban công hở)
    for (const f of floors) {
      for (const side of SIDES) if (isBalcony(this.layout, f, side)) this.buildBalconyRailing(root, f, side);
    }
  }

  // Cao độ đỉnh rào an toàn: đáy dải mép sàn tầng trên, nếu không có thì sát đáy sàn tầng trên
  cageTop(f, side, minY) {
    let top = f * H() - SLAB_COVER;
    for (const wall of this.layout?.facades?.walls ?? []) {
      if (wall.side !== side || wall.visible === false) continue;
      for (const el of wall.elements) {
        if (!isEdgeElement(el) || el.w < wall.length * 0.5) continue;
        if (el.y > minY && el.y < top) top = el.y;
      }
    }
    return top;
  }

  buildBalconyRailing(root, f, side) {
    const ext = getSlabExt(this.layout, f);
    const depth = ext[side];
    const adj = ADJACENT[side];
    const g = new THREE.Group();
    g.position.copy(sideOrigin(side, ext));
    g.rotation.y = SIDE_FRAME[side].rot;
    root.add(g);

    const base = (f - 1) * H();
    const lowWall = clamp(Number(ext.lowWall) || 0, 0, 1.5);
    const railH = Math.max(lowWall, Number(ext.railH) || 1.1);
    const hasMetal = railH - lowWall >= 0.1;
    const x0 = -ext[adj.left];
    const x1 = SIDE_LENGTH[side] + ext[adj.right];
    const len = x1 - x0;
    const shadows = this.renderer.shadowMap.enabled;
    const rc = { ...RAILING_COLORS, ...(this.layout?.facades?.railing ?? {}) };
    const metal = paintMat({ color: toColor(rc.frame), roughness: 0.45, metalness: 0.35 }, { name: 'Khung lan can / rào', color: rc.frame });
    const barMat = paintMat({ color: toColor(rc.bars), roughness: 0.45, metalness: 0.3 }, { name: 'Song lan can', color: rc.bars });
    const add = (geo, mat, x, y, z, cast = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast && shadows;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    const instanced = (geo, mat, list) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      const mtx = new THREE.Matrix4();
      list.forEach(([x, y, z], i) => mesh.setMatrixAt(i, mtx.makeTranslation(x, y, z)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = shadows;
      g.add(mesh);
    };
    // Tường biên chặn hông ban công: lan can / rào chỉ chạy trong khoảng giữa hai tường biên
    const pierL = clamp(Number(ext.pierL) || 0, 0, Math.max(0, len - 0.5));
    const pierR = clamp(Number(ext.pierR) || 0, 0, Math.max(0, len - 0.5 - pierL));
    const xs = x0 + pierL;
    const xe = x1 - pierR;
    const lenR = xe - xs;
    const sides = depth >= 0.15
      ? [...(pierL < 0.01 ? [x0 + 0.1] : []), ...(pierR < 0.01 ? [x1 - 0.1] : [])]
      : [];

    // Trần ban công sơn cùng màu mặt tiền
    const faceColor = this.layout?.facades?.walls?.find(w => w.side === side && w.visible !== false)?.baseColor ?? '#0b4fa3';
    const soffit = add(
      new THREE.PlaneGeometry(len, depth + 0.02),
      paintMat({ color: toColor(faceColor), roughness: 0.9 }, { name: 'Trần ban công', color: faceColor }),
      x0 + len / 2, f * H() - SLAB_COVER - 0.003, -depth / 2 - 0.01
    );
    soffit.rotation.x = Math.PI / 2;

    // Tường biên: 20 cm ngoài cùng theo màu viền, phần còn lại theo màu tường trong của tầng
    const buildPier = (pw, atLeft) => {
      if (pw <= 0.01) return;
      const ph = f * H() - SLAB_COVER - base;
      const bw = Math.min(0.2, pw);
      const midY = base + ph / 2;
      const edgeX = atLeft ? x0 : x1;
      const dir = atLeft ? 1 : -1;
      const wall = this.layout?.facades?.walls?.find(w => w.side === side && w.visible !== false);
      const u0 = Math.min(edgeX, edgeX + dir * pw);
      const u1 = Math.max(edgeX, edgeX + dir * pw);
      const inner = wall?.elements.find(e => e.kind === 'panel' && !isEdgeElement(e)
        && wall.offset + e.x <= u0 + 0.02 && wall.offset + e.x + e.w >= u1 - 0.02 && e.y <= midY && e.y + e.h >= midY);
      const borderMat = paintMat({ color: toColor(rc.pier), roughness: 0.85 }, { name: 'Viền tường biên ban công', color: rc.pier });
      add(new THREE.BoxGeometry(bw, ph, depth), borderMat, edgeX + dir * bw / 2, midY, -depth / 2, true);
      if (pw - bw > 0.01) {
        const restMat = paintMat({ color: toColor(inner?.color ?? faceColor), roughness: 0.85 }, { name: 'Tường biên ban công', color: inner?.color ?? faceColor });
        add(new THREE.BoxGeometry(pw - bw, ph, depth), restMat, edgeX + dir * (bw + (pw - bw) / 2), midY, -depth / 2, true);
      }
      const faceMat = paintMat({ color: toColor(rc.pierIn), roughness: 0.9 }, { name: 'Mặt trong tường biên', color: rc.pierIn });
      const face = add(new THREE.PlaneGeometry(depth, ph), faceMat, edgeX + dir * (pw + 0.003), midY, -depth / 2);
      face.rotation.y = dir * Math.PI / 2;
    };
    buildPier(pierL, true);
    buildPier(pierR, false);

    // Tường thấp / tường lan can bê tông
    if (lowWall > 0.01) {
      const color = this.layout?.facades?.walls?.find(w => w.side === side && w.visible !== false)?.baseColor ?? '#0b4fa3';
      const wallMat = paintMat({ color: toColor(color), roughness: 0.85 }, { name: 'Tường lan can', color });
      add(new THREE.BoxGeometry(lenR, lowWall, 0.2), wallMat, xs + lenR / 2, base + lowWall / 2, -0.1, true);
      for (const x of sides) add(new THREE.BoxGeometry(0.2, lowWall, depth), wallMat, x, base + lowWall / 2, -depth / 2, true);
    }

    // Lan can: tay vịn, thanh dưới, song đứng
    const zr = -0.05;
    const railBase = base + lowWall;
    const barH = railH - lowWall - 0.03;
    if (hasMetal) {
      add(new THREE.BoxGeometry(lenR, 0.05, 0.07), metal, xs + lenR / 2, base + railH, zr, true);
      add(new THREE.BoxGeometry(lenR, 0.04, 0.04), metal, xs + lenR / 2, railBase + 0.08, zr);
      const posts = [];
      const spacing = 0.12;
      const n = Math.max(1, Math.floor((lenR - 0.06) / spacing));
      for (let i = 0; i <= n; i++) posts.push([xs + 0.03 + (lenR - 0.06) * (i / n), railBase + barH / 2, zr]);
      for (const x of sides) {
        add(new THREE.BoxGeometry(0.07, 0.05, depth), metal, x, base + railH, -depth / 2, true);
        add(new THREE.BoxGeometry(0.04, 0.04, depth), metal, x, railBase + 0.08, -depth / 2);
        const k = Math.max(1, Math.floor((depth - 0.1) / spacing));
        for (let i = 1; i < k; i++) posts.push([x, railBase + barH / 2, zr - (depth - 0.1) * (i / k)]);
      }
      instanced(new THREE.BoxGeometry(0.022, barH, 0.022), barMat, posts);
    }

    // Rào an toàn che kín: từ đỉnh lan can lên tới dải mép sàn tầng trên
    if (ext.cage && this.showCages) {
      const zc = hasMetal ? zr : -0.1;
      const cBottom = base + railH + (hasMetal ? 0.025 : 0);
      const cTop = this.cageTop(f, side, base + railH);
      const ch = cTop - cBottom;
      if (ch > 0.3) {
        const cageMat = paintMat({ color: toColor(rc.cage), roughness: 0.45, metalness: 0.3 }, { name: 'Song rào an toàn', color: rc.cage });
        const net = new THREE.MeshStandardMaterial({
          color: 0x3a4048, transparent: true, opacity: 0.16, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false
        });
        net.userData.noPick = true; // lưới mờ: chạm xuyên qua tới lớp sơn phía sau
        const cy = cBottom + ch / 2;
        add(new THREE.PlaneGeometry(lenR - 0.04, ch), net, xs + lenR / 2, cy, zc);
        for (const x of sides) {
          const m = add(new THREE.PlaneGeometry(depth - 0.2, ch), net, x, cy, -depth / 2 - 0.08);
          m.rotation.y = Math.PI / 2;
        }
        add(new THREE.BoxGeometry(lenR, 0.05, 0.05), metal, xs + lenR / 2, cTop - 0.025, zc, true);
        add(new THREE.BoxGeometry(lenR, 0.04, 0.05), metal, xs + lenR / 2, cBottom + 0.02, zc);
        const bars = [];
        const pitch = 0.1;
        const m = Math.max(1, Math.floor((lenR - 0.04) / pitch));
        for (let i = 0; i <= m; i++) bars.push([xs + 0.02 + (lenR - 0.04) * (i / m), cy, zc]);
        for (const x of sides) {
          add(new THREE.BoxGeometry(0.05, 0.05, depth), metal, x, cTop - 0.025, -depth / 2);
          const k = Math.max(1, Math.floor((depth - 0.2) / pitch));
          for (let i = 1; i <= k; i++) bars.push([x, cy, zc - (depth - 0.2) * (i / k)]);
        }
        instanced(new THREE.BoxGeometry(0.016, ch, 0.016), cageMat, bars);
        const rows = Math.max(1, Math.round(ch / 0.8));
        for (let r = 1; r < rows; r++) {
          const y = cBottom + (ch * r) / rows;
          add(new THREE.BoxGeometry(lenR, 0.03, 0.03), cageMat, xs + lenR / 2, y, zc);
        }
      }
    }
  }

  addFacadeMesh(parent, geometry, mat, x, y, z) {
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(x, y, z);
    if (this.paintTag) m.userData.paint = this.paintTag;
    m.receiveShadow = true;
    m.castShadow = false;
    parent.add(m);
    return m;
  }

  buildWallStrip(group, wall, f, walls) {
    const r = this.stripRange(f);
    const top = Math.min(f === BUILDING.floors ? wall.height : r.y1, wall.height);
    const y0 = r.y0;
    if (top - y0 < 0.01) return;
    const adj = ADJACENT[wall.side];
    const own = isBalcony(this.layout, f, wall.side);
    const balL = isBalcony(this.layout, f, adj.left);
    const balR = isBalcony(this.layout, f, adj.right);
    const segments = [];
    if (own || balL || balR) {
      const split = Math.min(top, f * H() - SLAB_COVER);
      if (split - y0 > 0.01) segments.push({ a: y0, b: split, recess: own, retL: !balL, retR: !balR });
      if (top - split > 0.01) segments.push({ a: split, b: top, recess: false, retL: true, retR: true });
    } else {
      segments.push({ a: y0, b: top, recess: false, retL: true, retR: true });
    }
    if (f > 1) {
      const cur = getSlabExt(this.layout, f);
      const below = getSlabExt(this.layout, f - 1);
      const grows = (sd) => cur[sd] > below[sd] + 0.01;
      if (grows(wall.side) || grows(adj.left) || grows(adj.right)) {
        segments.push({
          a: (f - 1) * H() - SLAB_COVER, b: (f - 1) * H(), recess: false,
          noMain: !grows(wall.side),
          retL: grows(adj.left), retR: grows(adj.right),
          retFromL: below[adj.left], retFromR: below[adj.right]
        });
      }
    }
    for (const seg of segments) this.buildWallSegment(group, wall, f, walls, seg);
  }

  buildWallSegment(group, wall, f, walls, seg) {
    const frame = this.stripFrame(wall.side, f, seg.recess);
    const strip = new THREE.Group();
    strip.position.copy(frame.origin);
    strip.rotation.y = frame.rot;
    group.add(strip);

    const t = wall.thickness || 0.2;
    const h = seg.b - seg.a;
    const cy = (seg.a + seg.b) / 2;
    const baseMat = new THREE.MeshStandardMaterial({ color: toColor(wall.baseColor), roughness: 0.85 });
    this.paintTag = { name: wall.name ?? 'Mặt tường', color: wall.baseColor };
    if (!seg.noMain) {
      const main = this.addFacadeMesh(strip, new THREE.BoxGeometry(wall.length, h, t), baseMat, wall.offset + wall.length / 2, cy, -t / 2);
      main.castShadow = this.renderer.shadowMap.enabled;
    }

    // Đoạn "ôm góc" khi sàn cạnh bên nhô ra
    const sideLen = SIDE_LENGTH[wall.side];
    const adj = ADJACENT[wall.side];
    const midY = (seg.a + seg.b) / 2;
    const colorOf = (side, cornerAtStart) => {
      const adjWall = walls.find(w => w.side === side && w.visible !== false);
      if (!adjWall) return wall.baseColor;
      const cornerU = cornerAtStart ? 0 : SIDE_LENGTH[side];
      let color = adjWall.baseColor;
      for (const el of adjWall.elements) {
        if (el.kind !== 'panel' && el.kind !== 'tile') continue;
        const u0 = adjWall.offset + el.x;
        const u1 = u0 + el.w;
        if (u0 <= cornerU + 0.05 && u1 >= cornerU - 0.05 && el.y <= midY && el.y + el.h >= midY) color = el.color;
      }
      return color;
    };
    const fromL = seg.retFromL ?? 0;
    const fromR = seg.retFromR ?? 0;
    const leftExt = seg.retL && wall.offset <= 0.001 ? frame.ext[adj.left] - fromL : 0;
    const rightExt = seg.retR && wall.offset + wall.length >= sideLen - 0.001 ? frame.ext[adj.right] - fromR : 0;
    if (leftExt > 0.01) {
      this.paintTag = { name: `Đoạn ôm góc – ${wall.name ?? wall.side}`, color: colorOf(adj.left, false) };
      const mat = new THREE.MeshStandardMaterial({ color: toColor(colorOf(adj.left, false)), roughness: 0.85 });
      this.addFacadeMesh(strip, new THREE.BoxGeometry(leftExt, h, t + 0.01), mat, wall.offset - fromL - leftExt / 2, cy, -t / 2 + 0.005);
    }
    if (rightExt > 0.01) {
      this.paintTag = { name: `Đoạn ôm góc – ${wall.name ?? wall.side}`, color: colorOf(adj.right, true) };
      const mat = new THREE.MeshStandardMaterial({ color: toColor(colorOf(adj.right, true)), roughness: 0.85 });
      this.addFacadeMesh(strip, new THREE.BoxGeometry(rightExt, h, t + 0.01), mat, wall.offset + wall.length + fromR + rightExt / 2, cy, -t / 2 + 0.005);
    }
  }

  buildElementPiece(group, wall, el, f, index) {
    const r = this.stripRange(f);
    let y0 = Math.max(el.y, r.y0);
    let y1 = Math.min(el.y + el.h, r.y1);
    if (el.kind === 'circle') {
      const c = el.y + el.h / 2;
      if (c < r.y0 || c >= r.y1) return;
      y0 = el.y;
      y1 = el.y + el.h;
    }
    if (y1 - y0 < 0.005) return;

    const edge = isEdgeElement(el);
    const balcony = isBalcony(this.layout, f, wall.side);
    const recess = !edge && balcony && (y0 + y1) / 2 < f * H();
    const owner = edge && el.h <= 1.5 ? clamp(Math.round((el.y + el.h) / H()) + 1, 1, BUILDING.floors) : f;
    const frame = this.stripFrame(wall.side, owner, recess);
    const wallExt = balcony ? 0 : getSlabExt(this.layout, f)[wall.side];
    const piece = new THREE.Group();
    piece.position.copy(frame.origin);
    piece.rotation.y = frame.rot;
    group.add(piece);

    const w = Math.max(0.02, el.w);
    const h = y1 - y0;
    const cx = wall.offset + el.x + w / 2;
    const cy = (y0 + y1) / 2;
    const eps = 0.004 + index * 0.0012;
    const v0 = (y0 - el.y) / el.h;
    const v1 = (y1 - el.y) / el.h;
    const name = el.name || 'Phần tử mặt đứng';
    const tag = { name, color: el.color };
    this.paintTag = tag;

    if (el.kind === 'image' || el.kind === 'logo') this.paintTag = null; // ảnh / logo: không phải mảng sơn, chạm xuyên qua
    if (el.kind === 'image') {
      const tex = this.imageTexture(el.src, v0, v1);
      const mat = tex
        ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, transparent: true, side: THREE.FrontSide })
        : new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 });
      if (tex) mat.userData.keepMap = true;
      mat.userData.noPick = true; // ảnh: chạm xuyên qua tới mảng sơn phía sau
      this.addFacadeMesh(piece, new THREE.PlaneGeometry(w, h), mat, cx, cy, Math.max(0.01, el.depth || 0.04) + eps);
      return;
    }
    if (el.kind === 'logo') {
      const tex = this.patternTexture('logo', el.color, w, el.h, v0, v1);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, roughness: 0.7 });
      mat.userData.keepMap = true;
      mat.userData.noPick = true;
      this.addFacadeMesh(piece, new THREE.PlaneGeometry(w, h), mat, cx, cy, Math.max(0.01, el.depth || 0.04) + eps);
      return;
    }
    if (el.kind === 'circle') {
      const depth = Math.max(0.02, el.depth || 0.2);
      const geo = new THREE.CylinderGeometry(w / 2, w / 2, depth, 40);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: toColor(el.color), roughness: 0.35, metalness: 0.15 });
      this.addFacadeMesh(piece, geo, mat, cx, cy, depth / 2 + eps);
      return;
    }
    if (el.kind === 'tile') {
      const depth = Math.max(0.01, el.depth || 0.02);
      const tex = this.tileTexture(el, w, h, y0 - el.y);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.05 });
      mat.userData.keepMap = true;
      const side = new THREE.MeshStandardMaterial({ color: toColor(el.color), roughness: 0.3 });
      this.addFacadeMesh(piece, new THREE.BoxGeometry(w, h, depth), side, cx, cy, depth / 2 + eps);
      this.addFacadeMesh(piece, new THREE.PlaneGeometry(w, h), mat, cx, cy, depth + eps + 0.002);
      return;
    }

    let depth = Number(el.depth) || 0.03;
    let cz;
    if (depth < 0) {
      cz = depth / 2; // khối thụt vào trong (tum thang trên mái)
      depth = Math.abs(depth);
    } else {
      depth = Math.max(0.01, depth);
      cz = depth / 2 + eps;
    }
    // Viền ngoài (phào chỉ): 4 thanh ôm quanh phần tử, dày bằng phần tử nên luôn thấy được
    const whole = y0 <= el.y + 0.001 && y1 >= el.y + el.h - 0.001;
    if (el.trim && whole) {
      const tw = clamp(Number(el.trimW) || 0.1, 0.01, 1);
      const td = Math.max(0.012, depth);
      const tz = td / 2 + (cz - depth / 2); // mặt sau trùng mặt sau phần tử
      const trimMat = new THREE.MeshStandardMaterial({ color: toColor(el.trim), roughness: 0.85 });
      const bar = (bw, bh, bx, by) => this.addFacadeMesh(piece, new THREE.BoxGeometry(bw, bh, td), trimMat, bx, by, tz);
      this.paintTag = { name: `Viền – ${name}`, color: el.trim };
      bar(w + 2 * tw, tw, cx, cy + h / 2 + tw / 2);
      bar(w + 2 * tw, tw, cx, cy - h / 2 - tw / 2);
      bar(tw, h, cx - w / 2 - tw / 2, cy);
      bar(tw, h, cx + w / 2 + tw / 2, cy);
      this.paintTag = tag;
    }

    const glossy = el.kind === 'window';
    const layers = elementLayers(el);
    const boxMat = new THREE.MeshStandardMaterial({ color: toColor(layers ? layers[0].color : el.color), roughness: glossy ? 0.35 : 0.8, metalness: glossy ? 0.12 : 0.02 });
    const sideMat = el.kind === 'volume'
      ? new THREE.MeshStandardMaterial({ color: toColor(el.side ?? VOLUME_SIDE), roughness: 0.85 })
      : null;
    const boxMats = sideMat ? [sideMat, sideMat, sideMat, sideMat, boxMat, sideMat] : boxMat;
    if (layers) tag.color = layers[0].color;
    if (sideMat) tag.side = { index: 4, color: el.side ?? VOLUME_SIDE };
    const box = this.addFacadeMesh(piece, new THREE.BoxGeometry(w, h, depth), boxMats, cx, cy, cz);
    box.castShadow = this.renderer.shadowMap.enabled && (el.depth > 0.1 || el.depth < 0);

    // Dải bám mép sàn của ban công chạm góc nhà: quấn sang mặt hông (như dầm mép sàn)
    if (edge && el.depth > 0 && frame.ext[wall.side] - wallExt > 0.01) {
      const ext = frame.ext[wall.side] - wallExt;
      const sideLen = SIDE_LENGTH[wall.side];
      const ends = [];
      if (wall.offset + el.x <= 0.01) ends.push(wall.offset + el.x - depth / 2);
      if (wall.offset + el.x + el.w >= sideLen - 0.01) ends.push(wall.offset + el.x + el.w + depth / 2);
      for (const ex of ends) {
        this.addFacadeMesh(piece, new THREE.BoxGeometry(depth, h, ext + depth), boxMat, ex, cy, (depth - ext) / 2);
      }
    }

    const pattern = ['slots', 'louver', 'gate', 'frame', 'nested', 'hole', 'outline'].includes(el.pattern) ? el.pattern : ({ window: 'window', door: 'door', vent: 'vent', grid: 'grid' })[el.kind];
    if (pattern) {
      const tex = this.patternTexture(pattern, el.color, w, el.h, v0, v1, layers);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: glossy ? 0.35 : 0.8, metalness: glossy ? 0.12 : 0.02 });
      mat.userData.keepMap = true;
      const front = cz + depth / 2 + 0.002;
      // Mặt trước có hoa văn: màu tại điểm chạm tính theo lớp sơn (nested / frame / outline)
      this.paintTag = { name, color: el.color, pattern, layers, w, elH: el.h, yOff: y0 - el.y, pieceH: h };
      this.addFacadeMesh(piece, new THREE.PlaneGeometry(w, h), mat, cx, cy, front);
      this.paintTag = tag;
    }
  }

  // ------------------------------------------------------------------ chạm để xem mã màu
  // Trả về { name, color, point } của mảng sơn đầu tiên dưới điểm chạm, hoặc null
  pickPaint(clientX, clientY) {
    if (!this.modelRoot) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster ??= new THREE.Raycaster();
    this.raycaster.setFromCamera(ndc, this.camera);
    for (const hit of this.raycaster.intersectObject(this.modelRoot, true)) {
      const obj = hit.object;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (!obj.isMesh || mats.some(m => m?.userData?.noPick)) continue;
      const mat = Array.isArray(obj.material) ? obj.material[hit.face?.materialIndex ?? 0] : obj.material;
      const tag = obj.userData.paint ?? mat?.userData?.paint;
      if (!tag) return null; // chạm vào sàn, mái… không phải mảng sơn mặt đứng
      return { ...this.paintAt(tag, hit), point: hit.point.clone() };
    }
    return null;
  }

  paintAt(tag, hit) {
    if (tag.side && hit.face && hit.face.materialIndex !== tag.side.index) {
      return { name: `${tag.name} (mặt bên)`, color: tag.side.color };
    }
    if (tag.pattern && hit.uv && tag.w) {
      const x = hit.uv.x * tag.w;
      const y = tag.yOff + hit.uv.y * tag.pieceH;
      const d = Math.min(x, tag.w - x, y, tag.elH - y); // khoảng cách tới mép phần tử (m)
      if (tag.layers?.length) {
        let inset = 0;
        let idx = 0;
        tag.layers.forEach((layer, i) => {
          if (d >= inset - 1e-6) idx = i;
          inset += Math.max(0, layer.t ?? 0);
        });
        const n = tag.layers.length;
        const differ = new Set(tag.layers.map(l => String(l.color).toLowerCase())).size > 1;
        const label = idx === 0 ? 'lớp ngoài' : idx === n - 1 ? 'lõi' : `lớp ${idx + 1}`;
        return { name: differ ? `${tag.name} – ${label}` : tag.name, color: tag.layers[idx].color };
      }
      if (tag.pattern === 'outline' && d > 0.035) return { name: `${tag.name} – nền`, color: '#ffffff' };
    }
    return { name: tag.name, color: tag.color };
  }

  // ------------------------------------------------------------------ texture
  touchCache(map, key, create) {
    let entry = map.get(key);
    if (!entry) {
      entry = { value: create(), gen: this.cacheGeneration };
      map.set(key, entry);
    }
    entry.gen = this.cacheGeneration;
    return entry.value;
  }

  pruneTextureCache() {
    for (const map of [this.patternCache, this.textureCache]) {
      for (const [key, entry] of map) {
        if (this.cacheGeneration - entry.gen > 2) {
          entry.value?.dispose?.();
          map.delete(key);
        }
      }
    }
  }

  patternTexture(pattern, color, w, fullH, v0 = 0, v1 = 1, layers = null) {
    const lk = layers ? layers.map(l => `${l.color}:${l.t ?? ''}`).join(',') : '';
    const key = `${pattern}|${color}|${lk}|${w.toFixed(2)}|${fullH.toFixed(2)}|${v0.toFixed(3)}|${v1.toFixed(3)}`;
    return this.touchCache(this.patternCache, key, () => {
      const ppm = clamp(1024 / Math.max(w, fullH), 24, 110);
      const cw = Math.max(8, Math.round(w * ppm));
      const ch = Math.max(8, Math.round(fullH * ppm));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      const m = (v) => v * ppm;
      if (pattern !== 'logo' && pattern !== 'grid') {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, cw, ch);
      }
      if (pattern === 'window') {
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(m(0.08), m(0.08), cw - m(0.16), ch * 0.45);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = m(0.07);
        ctx.strokeRect(m(0.035), m(0.035), cw - m(0.07), ch - m(0.07));
        ctx.lineWidth = m(0.04);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        const cols = Math.max(1, Math.round(w / 0.9));
        for (let i = 1; i < cols; i++) { ctx.beginPath(); ctx.moveTo(i * cw / cols, 0); ctx.lineTo(i * cw / cols, ch); ctx.stroke(); }
        if (fullH > 1) { ctx.beginPath(); ctx.moveTo(0, ch * 0.3); ctx.lineTo(cw, ch * 0.3); ctx.stroke(); }
      } else if (pattern === 'door') {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = m(0.07);
        ctx.strokeRect(m(0.035), m(0.035), cw - m(0.07), ch - m(0.07));
        if (w > 1.05) { ctx.beginPath(); ctx.moveTo(cw / 2, 0); ctx.lineTo(cw / 2, ch); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(148,163,184,0.55)';
        ctx.lineWidth = m(0.03);
        const leaves = w > 1.05 ? 2 : 1;
        for (let i = 0; i < leaves; i++) {
          const lx = i * cw / leaves;
          ctx.strokeRect(lx + m(0.15), m(0.18), cw / leaves - m(0.3), ch * 0.38);
          ctx.strokeRect(lx + m(0.15), ch * 0.52, cw / leaves - m(0.3), ch * 0.4);
        }
        ctx.fillStyle = '#475569';
        const hx = w > 1.05 ? cw / 2 : cw - m(0.18);
        ctx.fillRect(hx - m(0.11), ch * 0.5, m(0.07), m(0.2));
        if (w > 1.05) ctx.fillRect(hx + m(0.04), ch * 0.5, m(0.07), m(0.2));
      } else if (pattern === 'vent') {
        ctx.fillStyle = shade(color, 0.55);
        const step = m(0.2);
        const hole = m(0.11);
        for (let y = m(0.05); y < ch - hole; y += step) {
          for (let x = m(0.05); x < cw - hole; x += step) ctx.fillRect(x, y, hole, hole);
        }
      } else if (pattern === 'grid') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.strokeStyle = color;
        ctx.lineWidth = m(0.06);
        ctx.strokeRect(m(0.03), m(0.03), cw - m(0.06), ch - m(0.06));
        ctx.beginPath();
        ctx.moveTo(cw / 2, 0); ctx.lineTo(cw / 2, ch);
        ctx.moveTo(0, ch / 2); ctx.lineTo(cw, ch / 2);
        ctx.stroke();
      } else if (pattern === 'frame' || pattern === 'nested') {
        const half = Math.min(cw, ch) / 2;
        let inset = 0;
        for (const layer of (layers ?? [])) {
          const d = Math.min(inset, half - 1);
          ctx.fillStyle = layer.color;
          ctx.fillRect(d, d, cw - 2 * d, ch - 2 * d);
          inset += m(Math.max(0, layer.t ?? 0));
          if (inset >= half - 1) break;
        }
      } else if (pattern === 'hole') {
        const hw = m(0.15), hh = m(0.25);
        const rings = [['#e8261c', 0.06], ['#ffffff', 0.04], ['#151b23', 0]];
        for (const [c, pad] of rings) {
          const w2 = hw + 2 * m(pad), h2 = hh + 2 * m(pad);
          ctx.fillStyle = c;
          ctx.fillRect((cw - w2) / 2, (ch - h2) / 2, w2, h2);
        }
      } else if (pattern === 'outline') {
        ctx.fillStyle = '#ffffff';
        const b = Math.max(1, m(0.035));
        ctx.fillRect(b, b, cw - 2 * b, ch - 2 * b);
      } else if (pattern === 'louver') {
        ctx.fillStyle = shade(color, 0.45);
        ctx.fillRect(0, 0, cw, ch);
        const pitch = m(0.16);
        const fin = m(0.1);
        for (let x = m(0.03); x < cw; x += pitch) {
          ctx.fillStyle = color;
          ctx.fillRect(x, 0, fin, ch);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(x, 0, Math.max(1, fin * 0.25), ch);
        }
      } else if (pattern === 'gate') {
        const grd = ctx.createLinearGradient(0, 0, 0, ch);
        grd.addColorStop(0, '#fff3d6');
        grd.addColorStop(1, '#f2d9a6');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, cw, ch);
        ctx.fillStyle = color;
        const bar = m(0.05);
        const pitch = m(0.14);
        for (let x = 0; x < cw; x += pitch) ctx.fillRect(x, 0, bar, ch);
        for (const fy of [0, 0.5, 1]) ctx.fillRect(0, Math.min(ch - m(0.08), fy * ch - (fy ? m(0.08) : 0)), cw, m(0.08));
        ctx.fillRect(0, 0, m(0.08), ch);
        ctx.fillRect(cw - m(0.08), 0, m(0.08), ch);
        if (w > 2) ctx.fillRect(cw / 2 - m(0.05), 0, m(0.1), ch);
      } else if (pattern === 'slots') {
        ctx.fillStyle = '#ffffff';
        const count = Math.max(1, Math.round(w / 0.83));
        const sw = m(0.16);
        const sh = Math.min(ch * 0.4, m(0.32));
        for (let i = 0; i < count; i++) {
          const x = (i + 0.5) * cw / count - sw / 2;
          ctx.fillRect(x, (ch - sh) / 2, sw, sh);
        }
      } else if (pattern === 'logo') {
        const leaf = (x, y, len, wid, angle, fill) => {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
          ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = Math.max(1, cw * 0.006);
          ctx.beginPath();
          ctx.moveTo(len * 0.08, 0);
          ctx.lineTo(len * 0.9, 0);
          ctx.stroke();
          ctx.restore();
        };
        const bx = cw * 0.5;
        const by = ch * 0.78;
        const L = Math.min(cw * 0.46, ch * 0.95);
        leaf(bx, by, L, L * 0.2, Math.PI + 0.32, '#f6d50f');
        leaf(bx, by, L * 0.95, L * 0.2, -0.32, '#ef3434');
        leaf(bx, by, L * 0.92, L * 0.17, -Math.PI / 2 - 0.08, color);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.offset.set(0, v0);
      tex.repeat.set(1, Math.max(0.001, v1 - v0));
      return tex;
    });
  }

  // Tấm gạch men vân đá trắng, lặp theo kích thước tấm, có đường ron
  tileTexture(el, w, h, yOffset) {
    const tileW = el.tileW || 1.8;
    const tileH = el.tileH || 3.2;
    const sheetKey = `tile|${el.color}|${tileW}|${tileH}`;
    const canvas = this.touchCache(this.patternCache, sheetKey, () => {
      const tiles = 3;
      const ppm = Math.min(220, 1800 / Math.max(tileW * tiles, tileH));
      const tw = Math.round(tileW * ppm);
      const th = Math.round(tileH * ppm);
      const cv = document.createElement('canvas');
      cv.width = tw * tiles;
      cv.height = th;
      const ctx = cv.getContext('2d');
      let seed = 37;
      const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let t = 0; t < tiles; t++) {
        const ox = t * tw;
        const g = ctx.createLinearGradient(ox, 0, ox + tw, th);
        g.addColorStop(0, shade(el.color, 1.0));
        g.addColorStop(1, shade(el.color, 0.96));
        ctx.fillStyle = g;
        ctx.fillRect(ox, 0, tw, th);
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, 0, tw, th);
        ctx.clip();
        const veins = 5 + Math.floor(rand() * 4);
        for (let i = 0; i < veins; i++) {
          let x = ox + rand() * tw;
          let y = rand() < 0.5 ? 0 : rand() * th;
          const dx = (rand() * 0.6 + 0.4) * (rand() < 0.5 ? 1 : -1);
          const main = rand() < 0.45;
          ctx.strokeStyle = main ? 'rgba(105,110,118,0.55)' : 'rgba(140,145,150,0.35)';
          ctx.lineWidth = main ? 1.2 + rand() * 1.6 : 0.6 + rand() * 0.7;
          ctx.beginPath();
          ctx.moveTo(x, y);
          const steps = 18 + Math.floor(rand() * 14);
          for (let k = 0; k < steps; k++) {
            x += dx * th * 0.035 + (rand() - 0.5) * th * 0.03;
            y += th * 0.035 + (rand() - 0.5) * th * 0.02;
            ctx.lineTo(x, y);
            if (rand() < 0.08) {
              ctx.moveTo(x, y);
              ctx.lineTo(x + (rand() - 0.5) * th * 0.12, y + rand() * th * 0.08);
              ctx.moveTo(x, y);
            }
          }
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = 'rgba(150,150,150,0.9)';
        ctx.fillRect(ox, 0, Math.max(1, ppm * 0.006), th);
        ctx.fillRect(ox, 0, tw, Math.max(1, ppm * 0.006));
      }
      return cv;
    });
    const key = `tilepiece|${el.color}|${tileW}|${tileH}|${w.toFixed(2)}|${h.toFixed(2)}|${yOffset.toFixed(3)}`;
    return this.touchCache(this.textureCache, key, () => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(w / (tileW * 3), h / tileH);
      tex.offset.set(0, yOffset / tileH);
      return tex;
    });
  }

  imageTexture(src, v0, v1) {
    if (!src) return null;
    let entry = this.imageCache.get(src);
    if (!entry) {
      const img = new Image();
      entry = { img, ready: false, hash: strHash(src) };
      this.imageCache.set(src, entry);
      img.onload = () => {
        entry.ready = true;
        if (!this.pendingImageRebuild) {
          this.pendingImageRebuild = true;
          requestAnimationFrame(() => { this.pendingImageRebuild = false; this.rebuild(); });
        }
      };
      img.onerror = () => { entry.failed = true; };
      img.src = src;
    }
    if (!entry.ready) return null;
    const key = `${entry.hash}|${v0.toFixed(3)}|${v1.toFixed(3)}`;
    return this.touchCache(this.textureCache, key, () => {
      const tex = new THREE.Texture(entry.img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.offset.set(0, v0);
      tex.repeat.set(1, Math.max(0.001, v1 - v0));
      tex.needsUpdate = true;
      return tex;
    });
  }
}
