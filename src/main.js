import * as THREE from 'three';
import model from './data/model.json';
import { FacadeScene } from './scene/FacadeScene.js';
import { checkLayout } from './scene/modelData.js';
import './style.css';

const $ = (s) => document.querySelector(s);

// Tải trước các ảnh chèn trên tường. Ảnh nào không tải được (vd. thiếu logo-ba-la.png
// trong thư mục public) thì vẽ logo ba lá bằng hình vẽ thay thế để không bị ô xám.
function loadImage(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function prepareImages(layout) {
  const images = new Map();
  for (const wall of layout.facades?.walls ?? []) {
    for (const el of wall.elements) {
      if (el.kind !== 'image' || !el.src) continue;
      const img = images.get(el.src) ?? await loadImage(el.src);
      if (img) {
        images.set(el.src, img);
      } else {
        el.kind = 'logo';
        el.color = '#01a44c';
      }
    }
  }
  return images;
}

// ------------------------------------------------------------------ toàn màn hình
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.navigator.standalone === true;
const canFullscreen = () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isIOS = () => /iPhone|iPod|iPad/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;

function setupFullscreen() {
  const btn = $('#fs-btn');
  const tip = $('#ios-tip');
  if (isStandalone() || (!canFullscreen() && !isIOS())) {
    btn.hidden = true;
    return;
  }
  const sync = () => {
    const on = Boolean(fullscreenElement());
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-label', on ? 'Thoát toàn màn hình' : 'Xem toàn màn hình');
  };
  btn.addEventListener('click', async () => {
    if (!canFullscreen()) {
      tip.hidden = false; // iPhone: trình duyệt chưa cho trang web chiếm toàn màn hình
      return;
    }
    try {
      if (fullscreenElement()) {
        await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.());
      } else {
        const root = document.documentElement;
        await (root.requestFullscreen?.({ navigationUI: 'hide' }) ?? root.webkitRequestFullscreen?.());
      }
    } catch {
      if (isIOS()) tip.hidden = false;
    }
  });
  $('#ios-tip-close').addEventListener('click', () => { tip.hidden = true; });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  sync();
}

// ------------------------------------------------------------------ gợi ý thao tác
function setupHint(canvas) {
  const hint = $('#hint');
  let gone = false;
  const hide = () => {
    if (gone) return;
    gone = true;
    hint.classList.add('fade');
  };
  canvas.addEventListener('pointerdown', hide, { once: true });
  setTimeout(hide, 5000);
}

// ------------------------------------------------------------------ chạm để xem mã màu
// Đổi mã màu trong dữ liệu (#rgb, #rrggbb hoặc tên màu CSS) sang 3 dạng HEX / RGB / HSL
function colorCodes(input) {
  let r, g, b;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(input).trim());
  if (m) {
    const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
    [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  } else {
    const c = new THREE.Color(input);
    [r, g, b] = c.getHexString().match(/../g).map(h => parseInt(h, 16));
  }
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return {
    hex,
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${Math.round(h) % 360}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`
  };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

function setupPaintInfo(scene) {
  const canvas = scene.renderer.domElement;
  const card = $('#paint-card');
  const marker = $('#paint-marker');
  const swatch = card.querySelector('.pc-swatch');
  const nameEl = card.querySelector('.pc-name');
  const rows = [...card.querySelectorAll('.pc-row')];
  const tmp = new THREE.Vector3();
  let current = null; // { point, codes }

  const close = () => {
    current = null;
    card.hidden = true;
    marker.hidden = true;
  };

  // Đặt dấu chấm tại điểm chạm và thẻ ngay trên (hoặc dưới) điểm đó, luôn nằm trong màn hình
  const place = () => {
    if (!current) return;
    tmp.copy(current.point).project(scene.camera);
    if (tmp.z > 1 || Math.abs(tmp.x) > 1.2 || Math.abs(tmp.y) > 1.2) {
      marker.hidden = true;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + (tmp.x + 1) / 2 * rect.width;
    const y = rect.top + (1 - tmp.y) / 2 * rect.height;
    marker.hidden = false;
    marker.style.transform = `translate(${x}px, ${y}px)`;
    const vw = window.innerWidth, vh = window.innerHeight;
    // Điện thoại dựng đứng: thẻ nằm sát đáy màn hình, không che tòa nhà
    const docked = vw < 560 && vh > vw;
    card.classList.toggle('docked', docked);
    if (docked) {
      card.style.transform = '';
      return;
    }
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const pad = 12, gap = 22, topPad = 72; // chừa chỗ nút toàn màn hình
    const clampX = (v) => Math.min(Math.max(pad, v), vw - cw - pad);
    const clampY = (v) => Math.min(Math.max(pad, v), vh - ch - pad);
    let left, top;
    if (y - ch - gap >= topPad) {            // phía trên điểm chạm
      left = clampX(x - cw / 2); top = y - ch - gap;
    } else if (y + gap + ch <= vh - pad) {   // phía dưới
      left = clampX(x - cw / 2); top = y + gap;
    } else if (x + gap + cw <= vw - pad) {   // bên phải (màn hình ngang, thấp)
      left = x + gap; top = clampY(y - ch / 2);
    } else {                                 // bên trái
      left = clampX(x - gap - cw); top = clampY(y - ch / 2);
    }
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };

  const open = (hit) => {
    const codes = colorCodes(hit.color);
    current = { point: hit.point, codes };
    swatch.style.background = codes.hex;
    marker.style.background = codes.hex;
    nameEl.textContent = hit.name;
    for (const row of rows) {
      row.classList.remove('copied');
      row.querySelector('.pc-v').textContent = codes[row.dataset.fmt];
      row.querySelector('.pc-copy').textContent = 'Chép';
    }
    card.hidden = false;
    place();
  };

  for (const row of rows) {
    row.addEventListener('click', async () => {
      if (!current) return;
      const ok = await copyText(current.codes[row.dataset.fmt]);
      const label = row.querySelector('.pc-copy');
      row.classList.toggle('copied', ok);
      label.textContent = ok ? 'Đã chép' : 'Lỗi';
      clearTimeout(row._t);
      row._t = setTimeout(() => {
        row.classList.remove('copied');
        label.textContent = 'Chép';
      }, 1500);
    });
  }
  card.querySelector('.pc-close').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  // Phân biệt chạm (tap) với kéo xoay / chụm thu phóng
  const pointers = new Set();
  let tap = null;
  canvas.addEventListener('pointerdown', e => {
    pointers.add(e.pointerId);
    tap = pointers.size === 1 && e.button === 0
      ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }
      : null;
  });
  canvas.addEventListener('pointermove', e => {
    if (!tap || e.pointerId !== tap.id) return;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) {
      tap = null;
      close(); // bắt đầu xoay: ẩn ghi chú
    }
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (e.type !== 'pointerup' || !tap || e.pointerId !== tap.id) return;
    const quick = performance.now() - tap.t < 600;
    tap = null;
    if (!quick) return;
    const hit = scene.pickPaint(e.clientX, e.clientY);
    if (hit) open(hit);
    else close();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', () => requestAnimationFrame(place), { passive: true });

  scene.onRender = place;
  window.addEventListener('resize', () => requestAnimationFrame(place));
}

async function start() {
  try {
    const layout = checkLayout(structuredClone(model));
    const images = await prepareImages(layout);
    const scene = new FacadeScene($('#stage'), layout, { images });
    scene.start();
    requestAnimationFrame(() => $('#loading').classList.add('fade'));
    setupHint(scene.renderer.domElement);
    setupPaintInfo(scene);
  } catch (error) {
    console.error(error);
    $('#loading').textContent = error.message || 'Không mở được mô hình. Thiết bị có thể không hỗ trợ WebGL.';
  }
}

// Chặn thao tác phóng to cả trang trên Safari (chụm hai ngón chỉ thu phóng mô hình)
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

setupFullscreen();
start();
