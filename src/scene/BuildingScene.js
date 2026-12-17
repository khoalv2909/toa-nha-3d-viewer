// Bản rút gọn của src/scene/BuildingScene.js (dự án chỉnh sửa ARCHI VIEW), chỉ để XEM:
// giữ nguyên cách dựng sàn, tường, cửa và nội thất; bỏ chỉnh sửa, đo đạc, đi bộ, nhãn.
// Thêm: căn mô hình vừa màn hình, chỉ vẽ lại khi góc nhìn thay đổi (đỡ tốn pin điện thoại).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BUILDING } from './modelData.js';

const COLORS = {
  concrete: 0xe1e5eb, edge: 0xa9b3c0, outside: 0xf6f7f7, interior: 0xf4f1ed,
  floor: 0xe7d7c7, wood: 0xae754f, deskWood: 0xc89666, seatBlue: 0x4c6ef5,
  ceramic: 0xf8fafc, metal: 0xa6b0b9, glass: 0x6fbbd7, stair: 0xb3bdc9,
  railing: 0x667588, column: 0xcfd6df,
  classroom: 0xeec3a4, veranda: 0xdacba3, toilet: 0xa8cfcb, other: 0xb6c7ef
};
const BG = 0xf1f5f9;

export function getDefaultHeight(item) {
  if (!item) return 2.94;
  if (item.type === 'wall') return item.railing ? 1.12 : 2.94;
  const defaults = {
    'glass-wall': 2.94, door: 2.18, window: 1.24, column: 3.05,
    stairs: 3.1, 'fire-stairs': 3.1, elevator: 2.83, dumbwaiter: 2.25,
    'board-set': 2.25, 'locker-cabinet': 1.85, 'serving-counter': 1.35,
    'wash-station': 1.2, 'tray-return': 1.45, 'reception-desk': 1.12
  };
  return defaults[item.type] ?? 2.94;
}

const material = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.79, metalness: 0.02, ...opts });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dimensions = (item) => ({ w: Math.max(0.12, item.w), d: Math.max(0.08, item.d) });

export class BuildingScene {
  constructor(container, layout) {
    this.container = container;
    this.layout = layout;

    // Trạng thái hiển thị giống trang chỉnh sửa ở chế độ "Toàn bộ công trình"
    this.floorFilter = 'all';
    this.showWalls = true;
    this.showFacade = false;
    this.walkMode = false;
    this.needsRender = true;
    this.fitted = false;
    this.entityGroups = new Map();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG);
    this.scene.fog = new THREE.Fog(BG, 80, 170);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1500);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Chỉ xoay và thu phóng: tắt di chuyển ngang để mô hình luôn ở giữa màn hình
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.9;
    this.controls.zoomSpeed = 0.9;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => { this.needsRender = true; });

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xc3c4cf, 2.25));
    const sun = new THREE.DirectionalLight(0xffefd8, 2.2);
    sun.position.set(-22, 43, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -35;
    sun.shadow.camera.right = 35;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.camera.near = 0.1;
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0002;
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), material(0xe9edf3, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.39;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const grid = new THREE.GridHelper(100, 50, 0xbac5d1, 0xd2dae4);
    grid.position.y = -0.38;
    grid.material.transparent = true;
    grid.material.opacity = 0.32;
    this.scene.add(grid);

    const canvas = this.renderer.domElement;
    canvas.style.touchAction = 'none';
    this.modelRoot = null;
  }

  // ------------------------------------------------------------------ vòng vẽ & khung nhìn
  start() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      const moved = this.controls.update();
      if (moved || this.needsRender) {
        this.needsRender = false;
        this.updateFog();
        this.renderer.render(this.scene, this.camera);
        this.onRender?.();
      }
    };
    loop();
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Màn hình dọc hẹp: mở rộng góc nhìn để toà nhà dài 40 m không bị quá nhỏ
    this.camera.fov = aspect < 0.8 ? 54 : aspect < 1.2 ? 46 : 40;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    // Chỉ căn lại khi xoay ngang/dọc hoặc đổi cỡ đáng kể (thanh địa chỉ ẩn/hiện thì bỏ qua)
    const portrait = aspect < 1;
    const widthChanged = this.lastWidth && Math.abs(width - this.lastWidth) / this.lastWidth > 0.15;
    if (!this.fitted || portrait !== this.lastPortrait || widthChanged) {
      // Lần đầu: nhìn từ góc Đông–Bắc. Màn hình dọc nhìn chính diện hơn để toà nhà dài 40 m to hơn
      const dir = this.fitted
        ? this.camera.position.clone().sub(this.controls.target)
        : portrait ? new THREE.Vector3(0.55, 0.5, -1) : new THREE.Vector3(0.85, 0.5, -1);
      this.fitView(dir);
      this.fitted = true;
    }
    this.lastPortrait = portrait;
    this.lastWidth = width;
    this.needsRender = true;
  }

  // Đặt camera theo hướng `dir` sao cho cả công trình nằm gọn trong khung hình
  fitView(dir) {
    if (!this.modelRoot) return;
    // Dừng quán tính xoay còn lại (vd. vừa vuốt xong thì xoay ngang máy), tránh lệch khung sau khi căn
    this.controls._sphericalDelta?.set(0, 0, 0);
    if (typeof this.controls._scale === 'number') this.controls._scale = 1;
    const box = new THREE.Box3().setFromObject(this.modelRoot);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    // Góc của từng khối (sát hình thật hơn góc của cả hộp bao) để toà nhà to vừa khung
    const corners = [];
    const meshBox = new THREE.Box3();
    this.modelRoot.updateMatrixWorld(true);
    this.modelRoot.traverse(obj => {
      if (!obj.isMesh || !obj.geometry) return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      if (meshBox.isEmpty()) return;
      for (const x of [meshBox.min.x, meshBox.max.x]) for (const y of [meshBox.min.y, meshBox.max.y]) for (const z of [meshBox.min.z, meshBox.max.z]) corners.push(new THREE.Vector3(x, y, z));
    });
    const d = dir.clone().normalize();
    const margin = 0.9;
    const fits = (dist) => {
      this.camera.position.copy(center).addScaledVector(d, dist);
      this.camera.lookAt(center);
      this.camera.updateMatrixWorld(true);
      return corners.every(c => {
        const p = c.clone().project(this.camera);
        return p.z < 1 && Math.abs(p.x) <= margin && Math.abs(p.y) <= margin;
      });
    };
    let lo = 1;
    let hi = 2000;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid; else lo = mid;
    }
    this.camera.position.copy(center).addScaledVector(d, hi);
    this.controls.target.copy(center);
    this.controls.minDistance = Math.max(4, hi * 0.12);
    this.controls.maxDistance = hi * 2.2;
    this.controls.update();
    this.needsRender = true;
  }

  // Sương mù đi theo khoảng cách camera để toà nhà không bị mờ khi lùi xa
  updateFog() {
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.scene.fog.near = dist + 30;
    this.scene.fog.far = dist + 220;
  }

  // ------------------------------------------------------------------ dựng mô hình
  clearModel() {
    if (!this.modelRoot) return;
    this.scene.remove(this.modelRoot);
    this.modelRoot.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        for (const mat of (Array.isArray(obj.material) ? obj.material : [obj.material])) {
          if (mat.map) mat.map.dispose();
          mat.dispose();
        }
      }
    });
    this.entityGroups.clear();
  }

  mesh(group, geometry, mat, x = 0, y = 0, z = 0) {
    const obj = new THREE.Mesh(geometry, mat);
    obj.position.set(x, y, z);
    obj.receiveShadow = true;
    obj.castShadow = false;
    group.add(obj);
    return obj;
  }

  box(group, w, h, d, color, x = 0, y = 0, z = 0, _selectable = true, matOpts = {}) {
    return this.mesh(group, new THREE.BoxGeometry(w, h, d), material(color, matOpts), x, y, z);
  }

  cylinder(group, radius, height, color, x, y, z) {
    return this.mesh(group, new THREE.CylinderGeometry(radius, radius, height, 12), material(color, { metalness: 0.25 }), x, y, z);
  }

  buildSlab(floor, group) {
    const slab = this.box(group, BUILDING.width + 0.32, 0.23, BUILDING.depth + 0.32, floor.id === 5 ? 0xd5d1c9 : COLORS.concrete, 0, -0.135, 0, false);
    slab.receiveShadow = true;
    const surface = this.box(group, BUILDING.width, 0.035, BUILDING.depth, floor.id === 5 ? 0xc8c6bd : COLORS.floor, 0, 0.012, 0, false);
    surface.receiveShadow = true;
  }

  getWallOpenings(wallItem, floorItems) {
    if (!floorItems || wallItem.railing) return [];
    const { w, d } = dimensions(wallItem);
    const rad = THREE.MathUtils.degToRad(wallItem.rotation || 0);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rawHoles = [];

    for (const op of floorItems) {
      if (op.type !== 'door' && op.type !== 'window') continue;
      const dx = op.x - wallItem.x;
      const dz = op.z - wallItem.z;
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      const maxPerpDist = Math.max(0.28, (d + (op.d || 0.18)) / 2 + 0.14);
      if (Math.abs(localZ) > maxPerpDist) continue;

      const relRad = THREE.MathUtils.degToRad((op.rotation || 0) - (wallItem.rotation || 0));
      const span = Math.max(0.4, Math.abs(op.w * Math.cos(relRad)) + Math.abs((op.d || 0.18) * Math.sin(relRad)));
      const left = clamp(localX - span / 2, -w / 2, w / 2);
      const right = clamp(localX + span / 2, -w / 2, w / 2);
      if (right - left <= 0.04) continue;

      const y0 = op.type === 'window' ? 0.91 : 0;
      const y1 = op.type === 'window'
        ? 0.91 + clamp(op.h || 1.24, 0.5, 2.2)
        : clamp(op.h || 2.18, 1.2, 3.2) + 0.085;
      rawHoles.push({ left, right, y0, y1 });
    }

    rawHoles.sort((a, b) => a.left - b.left);
    const merged = [];
    for (const hole of rawHoles) {
      const last = merged[merged.length - 1];
      if (last && hole.left <= last.right + 0.03) {
        last.right = Math.max(last.right, hole.right);
        last.y0 = Math.min(last.y0, hole.y0);
        last.y1 = Math.max(last.y1, hole.y1);
      } else {
        merged.push({ ...hole });
      }
    }
    return merged;
  }

  buildWall(group, item, floorItems = []) {
    if (!this.showWalls || (item.facade && !this.showFacade && !this.walkMode)) return;
    const { w, d } = dimensions(item);
    const h = clamp(item.h || getDefaultHeight(item), 0.4, 4.5);
    const shadows = this.renderer.shadowMap.enabled;
    if (item.railing) {
      this.box(group, w, 0.065, 0.065, COLORS.railing, 0, h - 0.06, 0);
      this.box(group, w, 0.04, 0.04, COLORS.railing, 0, h * 0.48, 0);
      for (let i = -w / 2; i <= w / 2 + 0.01; i += 1.35) this.box(group, 0.045, h - 0.04, 0.045, COLORS.railing, Math.min(i, w / 2), (h - 0.04) / 2, 0);
      return;
    }

    const wallColor = item.outer ? COLORS.outside : COLORS.interior;
    const holes = this.getWallOpenings(item, floorItems);

    const addSolidSegment = (xStart, xEnd) => {
      const segW = xEnd - xStart;
      if (segW <= 0.03) return;
      const midX = (xStart + xEnd) / 2;
      const seg = this.box(group, segW, h, d, wallColor, midX, h / 2, 0);
      seg.castShadow = shadows;
      this.box(group, segW, 0.06, d + 0.035, 0xd3ccc4, midX, 0.03, 0);
      this.box(group, segW, 0.045, d + 0.02, COLORS.edge, midX, h - 0.022, 0);
    };

    let cursor = -w / 2;
    for (const hole of holes) {
      if (hole.left > cursor + 0.03) addSolidSegment(cursor, hole.left);
      const holeW = hole.right - hole.left;
      const holeMid = (hole.left + hole.right) / 2;
      if (hole.y0 > 0.05) {
        const sillH = Math.min(h, hole.y0);
        const sill = this.box(group, holeW, sillH, d, wallColor, holeMid, sillH / 2, 0);
        sill.castShadow = shadows;
        this.box(group, holeW, 0.06, d + 0.035, 0xd3ccc4, holeMid, 0.03, 0);
      }
      if (h > hole.y1 + 0.04) {
        const lintelH = h - hole.y1;
        const lintel = this.box(group, holeW, lintelH, d, wallColor, holeMid, hole.y1 + lintelH / 2, 0);
        lintel.castShadow = shadows;
        this.box(group, holeW, 0.045, d + 0.02, COLORS.edge, holeMid, h - 0.022, 0);
      }
      cursor = Math.max(cursor, hole.right);
    }
    if (cursor < w / 2 - 0.03) addSolidSegment(cursor, w / 2);
  }

  isOnHiddenFacade(item) {
    if (this.showFacade || this.walkMode) return false;
    if (item.facade) return true;
    const normRot = ((Math.round(item.rotation || 0) % 180) + 180) % 180;
    return item.x > 4.65 && normRot === 90;
  }

  buildDoor(group, item) {
    if (!this.showWalls || this.isOnHiddenFacade(item)) return;
    const w = Math.max(0.45, item.w);
    const h = clamp(item.h || 2.18, 1.2, 3.2);
    const post = 0.085;
    this.box(group, post, h, 0.21, COLORS.wood, -w / 2 + post / 2, h / 2, 0);
    this.box(group, post, h, 0.21, COLORS.wood, w / 2 - post / 2, h / 2, 0);
    this.box(group, w, post, 0.23, COLORS.wood, 0, h + post / 2, 0);

    const pivot = new THREE.Group();
    pivot.position.x = -w / 2 + post;
    pivot.rotation.y = item.open ? -Math.PI * 0.47 : -0.18;
    group.add(pivot);

    const leafW = w - post * 2 - 0.045;
    this.box(pivot, leafW, h - 0.11, 0.07, COLORS.wood, leafW / 2, (h - 0.11) / 2, 0);
    this.box(pivot, leafW - 0.23, h - 0.36, 0.006, 0x895f43, leafW / 2, (h - 0.11) / 2, -0.038);
    this.box(pivot, 0.075, 0.075, 0.14, 0xe5bd71, leafW - 0.15, Math.min(1.04, h * 0.48), 0);
  }

  buildWindow(group, item) {
    if (!this.showWalls || this.isOnHiddenFacade(item)) return;
    const w = Math.max(0.5, item.w);
    const bottom = 0.91;
    const glassH = clamp(item.h || 1.24, 0.5, 2.2);
    this.box(group, w, glassH, 0.045, COLORS.glass, 0, bottom + glassH / 2, 0, true, {
      transparent: true, opacity: 0.56, metalness: 0.25, roughness: 0.21, side: THREE.DoubleSide, depthWrite: false
    });
    this.box(group, w + 0.04, 0.07, 0.19, COLORS.railing, 0, bottom, 0);
    this.box(group, w + 0.04, 0.07, 0.19, COLORS.railing, 0, bottom + glassH, 0);
    this.box(group, 0.065, glassH, 0.19, COLORS.railing, -w / 2 + 0.02, bottom + glassH / 2, 0);
    this.box(group, 0.065, glassH, 0.19, COLORS.railing, w / 2 - 0.02, bottom + glassH / 2, 0);
    const cols = Math.max(1, Math.round(w / 0.82));
    for (let i = 1; i < cols; i++) {
      this.box(group, 0.038, glassH, 0.12, COLORS.railing, -w / 2 + i * w / cols, bottom + glassH / 2, 0);
    }
  }

  buildColumn(group, item) {
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 3.05, 0.5, 4.5);
    const col = this.box(group, w, h, d, COLORS.column, 0, h / 2, 0);
    col.castShadow = this.renderer.shadowMap.enabled;
    this.box(group, w + 0.08, 0.1, d + 0.08, COLORS.edge, 0, 0.05, 0);
    this.box(group, w + 0.06, 0.08, d + 0.06, COLORS.edge, 0, h - 0.04, 0);
  }

  flatPatch(group, w, d, color, opacity, y) {
    const patch = this.mesh(
      group,
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
      0, y, 0
    );
    patch.rotation.x = -Math.PI / 2;
    return patch;
  }

  buildDeskSet(group, item) {
    const { w, d } = dimensions(item);
    this.flatPatch(group, w, d, 0x3b82f6, 0.08, 0.032);
    const hasTeacher = d >= 2.6;
    const startZ = hasTeacher ? -d / 2 + 1.35 : -d / 2 + 0.55;
    if (hasTeacher) {
      const tx = Math.min(w * 0.28, 1.2);
      this.box(group, Math.min(1.3, w * 0.45), 0.76, 0.65, COLORS.wood, -tx, 0.38, -d / 2 + 0.55);
      this.box(group, 0.45, 0.46, 0.45, COLORS.seatBlue, -tx, 0.23, -d / 2 + 0.12);
    }
    const cols = Math.max(1, Math.floor((w + 0.25) / 1.35));
    const rows = Math.max(1, Math.floor((d - (hasTeacher ? 1.4 : 0.3)) / 1.15));
    const deskW = Math.min(1.05, (w - (cols - 1) * 0.35) / cols);
    const deskD = 0.52;
    for (let r = 0; r < rows; r++) {
      const rz = startZ + r * 1.12;
      if (rz + 0.45 > d / 2) break;
      for (let c = 0; c < cols; c++) {
        const cx = cols === 1 ? 0 : -w / 2 + deskW / 2 + 0.12 + c * ((w - deskW - 0.24) / Math.max(1, cols - 1));
        this.box(group, deskW, 0.05, deskD, COLORS.deskWood, cx, 0.72, rz);
        this.box(group, deskW - 0.08, 0.68, 0.05, COLORS.metal, cx, 0.35, rz - deskD * 0.35);
        const seats = deskW >= 0.85 ? [-deskW * 0.26, deskW * 0.26] : [0];
        for (const sx of seats) {
          this.box(group, 0.36, 0.05, 0.36, COLORS.seatBlue, cx + sx, 0.44, rz + 0.42);
          this.box(group, 0.32, 0.42, 0.05, COLORS.metal, cx + sx, 0.22, rz + 0.42);
          this.box(group, 0.36, 0.34, 0.05, COLORS.seatBlue, cx + sx, 0.62, rz + 0.58);
        }
      }
    }
  }

  buildDiningTable(group, item) {
    const { w, d } = dimensions(item);
    this.flatPatch(group, w, d, 0xd97706, 0.08, 0.032);
    const tableCount = Math.max(1, Math.floor((d + 0.3) / 1.65));
    const tableW = Math.max(0.8, w - 0.4);
    const tableD = 0.76;
    for (let t = 0; t < tableCount; t++) {
      const tz = tableCount === 1 ? 0 : -d / 2 + 0.75 + t * ((d - 1.5) / Math.max(1, tableCount - 1));
      this.box(group, tableW, 0.06, tableD, 0xf3f4f6, 0, 0.75, tz);
      this.box(group, tableW * 0.82, 0.72, 0.08, COLORS.metal, 0, 0.36, tz);
      const stools = Math.max(1, Math.floor(tableW / 0.65));
      for (let s = 0; s < stools; s++) {
        const sx = stools === 1 ? 0 : -tableW / 2 + 0.35 + s * ((tableW - 0.7) / Math.max(1, stools - 1));
        this.cylinder(group, 0.16, 0.46, COLORS.seatBlue, sx, 0.23, tz - 0.56);
        this.cylinder(group, 0.16, 0.46, COLORS.seatBlue, sx, 0.23, tz + 0.56);
      }
    }
  }

  buildSanitary(group, item) {
    const { w, d } = dimensions(item);
    this.flatPatch(group, w, d, 0x0d9488, 0.1, 0.032);
    const count = Math.max(1, Math.floor((d + 0.15) / 1.05));
    for (let i = 0; i < count; i++) {
      const cz = count === 1 ? 0 : -d / 2 + 0.5 + i * ((d - 1.0) / Math.max(1, count - 1));
      this.box(group, 0.22, 0.78, 0.42, COLORS.ceramic, w / 2 - 0.2, 0.39, cz);
      this.box(group, 0.46, 0.42, 0.38, COLORS.ceramic, w / 2 - 0.42, 0.21, cz);
      if (w >= 0.95) {
        this.box(group, 0.38, 0.16, 0.46, COLORS.ceramic, -w / 2 + 0.24, 0.78, cz);
        this.cylinder(group, 0.08, 0.72, COLORS.ceramic, -w / 2 + 0.22, 0.36, cz);
      }
      if (i < count - 1 && d >= 1.6) {
        const midZ = cz + ((d - 1.0) / Math.max(1, count - 1)) / 2;
        this.box(group, Math.min(w * 0.65, 0.9), 1.75, 0.04, 0xcbd5e1, w / 2 - Math.min(w * 0.32, 0.45), 0.95, midZ);
      }
    }
  }

  buildBoardSet(group, item) {
    const { w, d } = dimensions(item);
    const topH = clamp(item.h || 2.25, 1.5, 3.1);
    const boardH = clamp(topH - 0.85, 0.7, 1.6);
    const boardY = topH - boardH / 2;
    const boardW = Math.max(0.8, w - 0.25);
    this.box(group, w, 0.14, d, COLORS.deskWood, 0, 0.07, 0);
    this.box(group, boardW + 0.08, boardH + 0.08, 0.05, COLORS.metal, 0, boardY, -d / 2 + 0.04);
    this.box(group, boardW, boardH, 0.06, 0x1e5631, 0, boardY, -d / 2 + 0.045);
    this.box(group, boardW * 0.85, 0.04, 0.12, COLORS.metal, 0, topH - boardH - 0.02, -d / 2 + 0.09);
    if (w >= 1.4 && d >= 0.55) {
      const px = w / 2 - 0.42;
      const pz = d / 6;
      this.box(group, 0.56, 0.96, 0.46, COLORS.wood, px, 0.14 + 0.48, pz);
      this.box(group, 0.62, 0.08, 0.52, COLORS.deskWood, px, 0.14 + 0.98, pz);
    }
  }

  buildLockerCabinet(group, item) {
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 1.85, 0.7, 3.0);
    this.box(group, w, h, d, 0xdbe2ea, 0, h / 2, 0);
    const cols = Math.max(1, Math.round(w / 0.42));
    const tiers = Math.max(1, Math.round(h / 0.58));
    const cellW = (w - 0.06) / cols;
    const cellH = (h - 0.08) / tiers;
    for (let c = 0; c < cols; c++) {
      const cx = -w / 2 + 0.03 + (c + 0.5) * cellW;
      for (let t = 0; t < tiers; t++) {
        const cy = 0.05 + (t + 0.5) * cellH;
        const doorColor = (c + t) % 2 === 0 ? 0x93c5fd : 0xe2e8f0;
        this.box(group, cellW - 0.03, cellH - 0.03, 0.025, doorColor, cx, cy, d / 2 + 0.01);
        this.box(group, 0.025, 0.09, 0.04, 0x334155, cx + cellW * 0.32, cy, d / 2 + 0.025);
      }
    }
  }

  buildGlassWall(group, item) {
    if (!this.showWalls) return;
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 2.94, 0.8, 4.2);
    const frameThick = Math.max(0.06, d);
    this.box(group, w, 0.07, frameThick, COLORS.railing, 0, 0.035, 0);
    this.box(group, w, 0.07, frameThick, COLORS.railing, 0, h - 0.035, 0);
    this.box(group, 0.06, h, frameThick, COLORS.railing, -w / 2 + 0.03, h / 2, 0);
    this.box(group, 0.06, h, frameThick, COLORS.railing, w / 2 - 0.03, h / 2, 0);
    this.box(group, Math.max(0.1, w - 0.1), h - 0.14, 0.03, COLORS.glass, 0, h / 2, 0, true, {
      transparent: true, opacity: 0.4, metalness: 0.2, roughness: 0.15, side: THREE.DoubleSide, depthWrite: false
    });
    const panels = Math.max(1, Math.round(w / 1.1));
    for (let i = 1; i < panels; i++) {
      this.box(group, 0.045, h - 0.1, frameThick * 0.9, COLORS.railing, -w / 2 + (i * w) / panels, h / 2, 0);
    }
  }

  buildServingCounter(group, item) {
    const { w, d } = dimensions(item);
    const totalH = clamp(item.h || 1.35, 0.85, 2.1);
    const baseH = 0.85;
    this.box(group, w, baseH, d, 0xd1d5db, 0, baseH / 2, 0, true, { metalness: 0.35, roughness: 0.45 });
    this.box(group, w + 0.04, 0.05, d + 0.04, COLORS.metal, 0, baseH + 0.025, 0, true, { metalness: 0.45, roughness: 0.35 });
    this.box(group, w, 0.035, 0.22, COLORS.metal, 0, baseH - 0.08, d / 2 + 0.12);
    const pans = Math.max(2, Math.floor(w / 0.52));
    const panW = (w - 0.25) / pans;
    for (let i = 0; i < pans; i++) {
      const px = -w / 2 + 0.125 + (i + 0.5) * panW;
      this.box(group, panW - 0.06, 0.04, d * 0.58, 0x64748b, px, baseH + 0.06, -0.04);
      const foodColor = i % 3 === 0 ? 0xf59e0b : i % 3 === 1 ? 0x10b981 : 0xfef08a;
      this.box(group, panW - 0.12, 0.025, d * 0.48, foodColor, px, baseH + 0.08, -0.04);
    }
    if (totalH > baseH + 0.15) {
      const glassH = totalH - baseH;
      this.box(group, 0.04, glassH, 0.04, COLORS.metal, -w / 2 + 0.06, baseH + glassH / 2, d / 2 - 0.06);
      this.box(group, 0.04, glassH, 0.04, COLORS.metal, w / 2 - 0.06, baseH + glassH / 2, d / 2 - 0.06);
      this.box(group, w - 0.08, 0.035, d * 0.65, COLORS.metal, 0, totalH, 0);
      this.box(group, w - 0.12, glassH - 0.06, 0.02, COLORS.glass, 0, baseH + glassH / 2, d / 2 - 0.06, false, {
        transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false
      });
    }
  }

  buildWashStation(group, item) {
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 1.2, 0.8, 1.9);
    const basinY = 0.72;
    this.box(group, w, h, 0.06, 0xcbd5e1, 0, h / 2, -d / 2 + 0.03);
    if (h >= 1.05) {
      this.box(group, w - 0.16, Math.min(0.55, h - 0.85), 0.02, COLORS.glass, 0, basinY + 0.34, -d / 2 + 0.07);
    }
    this.box(group, w, 0.22, d - 0.06, COLORS.ceramic, 0, basinY, 0.03);
    this.box(group, w - 0.14, 0.06, d - 0.2, 0x94a3b8, 0, basinY + 0.09, 0.04);
    this.box(group, 0.06, basinY - 0.1, d * 0.7, COLORS.metal, -w / 2 + 0.1, (basinY - 0.1) / 2, 0);
    this.box(group, 0.06, basinY - 0.1, d * 0.7, COLORS.metal, w / 2 - 0.1, (basinY - 0.1) / 2, 0);
    const taps = Math.max(1, Math.floor(w / 0.52));
    for (let i = 0; i < taps; i++) {
      const tx = taps === 1 ? 0 : -w / 2 + 0.28 + i * ((w - 0.56) / Math.max(1, taps - 1));
      this.cylinder(group, 0.022, 0.16, COLORS.metal, tx, basinY + 0.18, -d / 2 + 0.12);
      this.box(group, 0.035, 0.03, 0.14, COLORS.metal, tx, basinY + 0.25, -d / 2 + 0.18);
    }
  }

  buildTrayReturn(group, item) {
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 1.45, 0.9, 2.2);
    const rackW = w * 0.58;
    const rackX = -w / 2 + rackW / 2;
    for (const x of [rackX - rackW / 2 + 0.04, rackX + rackW / 2 - 0.04]) {
      for (const z of [-d / 2 + 0.04, d / 2 - 0.04]) {
        this.box(group, 0.04, h, 0.04, COLORS.metal, x, h / 2, z);
      }
    }
    const shelves = Math.max(2, Math.floor(h / 0.34));
    for (let s = 1; s <= shelves; s++) {
      const sy = (s * h) / (shelves + 0.3);
      this.box(group, rackW, 0.03, d - 0.04, COLORS.metal, rackX, sy, 0);
      this.box(group, rackW * 0.75, 0.04, d * 0.68, 0x93c5fd, rackX, sy + 0.035, 0);
    }
    const binAreaW = w - rackW - 0.08;
    if (binAreaW >= 0.32) {
      const binX = w / 2 - binAreaW / 2;
      const binH = Math.min(0.78, h * 0.6);
      this.box(group, binAreaW * 0.88, binH, d * 0.78, 0x16a34a, binX, binH / 2, 0);
      this.box(group, binAreaW * 0.94, 0.06, d * 0.84, 0x15803d, binX, binH + 0.03, 0);
    }
  }

  buildReceptionDesk(group, item) {
    const { w, d } = dimensions(item);
    const h = clamp(item.h || 1.12, 0.8, 1.45);
    const deskH = 0.75;
    this.box(group, w, deskH, d * 0.65, COLORS.deskWood, 0, deskH / 2, d * 0.12);
    this.box(group, w, h, 0.28, COLORS.ceramic, 0, h / 2, d / 2 - 0.14);
    this.box(group, 0.26, h, d * 0.75, COLORS.ceramic, -w / 2 + 0.13, h / 2, d * 0.12);
    this.box(group, 0.48, 0.32, 0.04, 0x1e293b, 0, deskH + 0.22, d * 0.08);
    this.box(group, 0.08, 0.12, 0.08, COLORS.metal, 0, deskH + 0.06, d * 0.08);
    if (d >= 0.85) {
      this.cylinder(group, 0.22, 0.48, COLORS.seatBlue, 0, 0.24, -d / 2 + 0.25);
      this.box(group, 0.42, 0.46, 0.07, COLORS.seatBlue, 0, 0.65, -d / 2 + 0.08);
    }
  }

  buildWaitingBench(group, item) {
    const { w, d } = dimensions(item);
    this.box(group, w - 0.12, 0.06, 0.12, COLORS.metal, 0, 0.36, 0);
    for (const x of [-w / 2 + 0.22, w / 2 - 0.22]) {
      this.box(group, 0.07, 0.36, 0.07, COLORS.metal, x, 0.18, 0);
      this.box(group, 0.1, 0.04, d * 0.82, COLORS.metal, x, 0.02, 0);
    }
    const seats = Math.max(1, Math.round(w / 0.56));
    const seatW = (w - 0.1) / seats;
    for (let i = 0; i < seats; i++) {
      const sx = -w / 2 + 0.05 + (i + 0.5) * seatW;
      this.box(group, seatW - 0.06, 0.08, d * 0.72, COLORS.seatBlue, sx, 0.43, 0.04);
      this.box(group, seatW - 0.06, 0.38, 0.08, COLORS.seatBlue, sx, 0.65, -d / 2 + 0.1);
    }
  }

  buildParkingBay(group, item) {
    const { w, d } = dimensions(item);
    this.flatPatch(group, w, d, 0x334155, 0.22, 0.035);
    this.box(group, w - 0.2, 0.08, 0.1, 0xfacc15, 0, 0.04, -d / 2 + 0.28);
    this.box(group, w - 0.16, 0.05, 0.06, COLORS.metal, 0, 0.32, -d / 2 + 0.12);
    const slots = Math.max(2, Math.floor(w / 0.75));
    const slotW = w / slots;
    for (let i = 0; i <= slots; i++) {
      const lx = -w / 2 + i * slotW;
      this.box(group, 0.04, 0.01, d - 0.15, 0xffffff, lx, 0.042, 0.05, false);
      if (i < slots) this.box(group, 0.18, 0.42, 0.32, COLORS.metal, lx + slotW / 2, 0.21, -d / 2 + 0.22);
    }
  }

  buildRoom(group, item) {
    const { w, d } = dimensions(item);
    const colors = { classroom: COLORS.classroom, veranda: COLORS.veranda, toilet: COLORS.toilet, other: COLORS.other };
    const fillColor = colors[item.category] ?? COLORS.other;
    this.flatPatch(group, w, d, fillColor, 0.18, 0.041);
    const borderMat = material(fillColor, { transparent: true, opacity: 0.55 });
    for (const z of [-d / 2, d / 2]) this.mesh(group, new THREE.BoxGeometry(w, 0.008, 0.027), borderMat.clone(), 0, 0.051, z);
    for (const x of [-w / 2, w / 2]) this.mesh(group, new THREE.BoxGeometry(0.027, 0.008, d), borderMat.clone(), x, 0.051, 0);
  }

  buildStairs(group, item, fire = false) {
    const { w, d } = dimensions(item);
    const totalH = clamp(item.h || 3.1, 0.8, 4.5);
    const midH = totalH * 0.5;
    const landing = fire ? 0xa1acb8 : 0xc0ad97;
    const stairColor = fire ? 0x939fab : 0xc1b4a4;

    this.box(group, w, 0.075, d, fire ? 0xb4bdc5 : 0xd8d0c3, 0, 0.04, 0);
    if (fire && this.showWalls) {
      this.box(group, 0.13, totalH, d, 0xdde3e7, -w / 2 + 0.065, totalH / 2, 0);
      this.box(group, w, totalH, 0.13, 0xdde3e7, 0, totalH / 2, -d / 2 + 0.065);
      const jamb = Math.max(0.15, (w - 0.92) / 2);
      this.box(group, jamb, totalH, 0.13, 0xdde3e7, -(w - jamb) / 2, totalH / 2, d / 2 - 0.065);
      this.box(group, jamb, totalH, 0.13, 0xdde3e7, (w - jamb) / 2, totalH / 2, d / 2 - 0.065);
      if (totalH > 2.2) this.box(group, 0.92, totalH - 2.15, 0.13, 0xdde3e7, 0, 2.15 + (totalH - 2.15) / 2, d / 2 - 0.065);
      if (this.showFacade || this.walkMode) this.box(group, 0.13, totalH, d, 0xdde3e7, w / 2 - 0.065, totalH / 2, 0);
    }

    const runW = Math.max(0.45, w * 0.41);
    const runD = d * 0.66;
    const count = 9;
    const stepH = midH / (count + 1);
    const cx1 = -w * 0.235;
    for (let i = 0; i < count; i++) {
      const posZ = -runD / 2 + (i + 0.5) * (runD / count);
      this.box(group, runW, 0.085, runD / count + 0.015, stairColor, cx1, (i + 1) * stepH, posZ);
    }
    this.box(group, w * 0.95, 0.12, d * 0.22, landing, 0, midH, d * 0.38);
    const cx2 = w * 0.235;
    for (let i = 0; i < count; i++) {
      const posZ = runD / 2 - (i + 0.5) * (runD / count);
      this.box(group, runW, 0.085, runD / count + 0.015, stairColor, cx2, midH + (i + 1) * stepH, posZ);
    }
    this.box(group, runW, 0.12, d * 0.16, landing, cx2, totalH, -d * 0.41);
    this.box(group, 0.045, totalH * 0.88, d * 0.78, COLORS.railing, 0, totalH * 0.48, 0);
    this.box(group, 0.055, 0.9, d * 0.78, COLORS.railing, -w / 2 + 0.11, midH * 0.55 + 0.35, 0);
    this.box(group, 0.055, 0.9, d * 0.78, COLORS.railing, w / 2 - 0.11, midH + midH * 0.45 + 0.25, 0);
  }

  buildElevator(group, item, small = false) {
    const { w, d } = dimensions(item);
    const height = clamp(item.h || (small ? 2.25 : 2.83), 1.0, 4.5);
    this.box(group, w, 0.10, d, COLORS.edge, 0, 0.07, 0);
    this.box(group, w, height, 0.11, 0xc1c8d0, 0, height / 2, -d / 2);
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) this.box(group, 0.12, height, d, 0xd9dee3, x, height / 2, 0);
    this.box(group, w, 0.13, d, 0xe1e6e9, 0, height, 0);
    this.box(group, w * 0.47, height - 0.33, 0.06, small ? 0xaab1b9 : 0x9aa7b1, -w * 0.235, (height - 0.33) / 2 + 0.08, d / 2);
    this.box(group, w * 0.47, height - 0.33, 0.06, small ? 0x9fa8b3 : 0x8b9ba8, w * 0.235, (height - 0.33) / 2 + 0.08, d / 2);
    this.box(group, 0.043, height - 0.28, 0.07, 0x667484, 0, height / 2, d / 2 + 0.035);
    this.box(group, 0.08, 0.28, 0.07, 0x394856, w / 2 + 0.04, Math.min(1.12, height * 0.45), d / 2 + 0.01);
  }

  buildEntity(floorId, item, floorRoot, floorItems = []) {
    const group = new THREE.Group();
    group.position.set(item.x, 0, item.z);
    group.rotation.y = THREE.MathUtils.degToRad(item.rotation || 0);
    floorRoot.add(group);
    this.entityGroups.set(`${floorId}:${item.id}`, group);
    switch (item.type) {
      case 'room': this.buildRoom(group, item); break;
      case 'wall': this.buildWall(group, item, floorItems); break;
      case 'glass-wall': this.buildGlassWall(group, item); break;
      case 'door': this.buildDoor(group, item); break;
      case 'window': this.buildWindow(group, item); break;
      case 'column': this.buildColumn(group, item); break;
      case 'desk-set': this.buildDeskSet(group, item); break;
      case 'board-set': this.buildBoardSet(group, item); break;
      case 'locker-cabinet': this.buildLockerCabinet(group, item); break;
      case 'dining-table': this.buildDiningTable(group, item); break;
      case 'serving-counter': this.buildServingCounter(group, item); break;
      case 'wash-station': this.buildWashStation(group, item); break;
      case 'tray-return': this.buildTrayReturn(group, item); break;
      case 'sanitary': this.buildSanitary(group, item); break;
      case 'reception-desk': this.buildReceptionDesk(group, item); break;
      case 'waiting-bench': this.buildWaitingBench(group, item); break;
      case 'parking-bay': this.buildParkingBay(group, item); break;
      case 'stairs': this.buildStairs(group, item); break;
      case 'fire-stairs': this.buildStairs(group, item, true); break;
      case 'elevator': this.buildElevator(group, item); break;
      case 'dumbwaiter': this.buildElevator(group, item, true); break;
      default: break;
    }
  }

  rebuild() {
    this.clearModel();
    this.modelRoot = new THREE.Group();
    this.scene.add(this.modelRoot);
    for (const floor of this.layout.floors) {
      const root = new THREE.Group();
      root.position.y = (floor.id - 1) * BUILDING.floorHeight;
      this.modelRoot.add(root);
      this.buildSlab(floor, root);
      for (const item of floor.items.filter(it => it.type === 'room')) this.buildEntity(floor.id, item, root, floor.items);
      for (const item of floor.items.filter(it => it.type !== 'room')) this.buildEntity(floor.id, item, root, floor.items);
    }
    this.needsRender = true;
  }
}
