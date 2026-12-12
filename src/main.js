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

async function start() {
  try {
    const layout = checkLayout(structuredClone(model));
    const images = await prepareImages(layout);
    const scene = new FacadeScene($('#stage'), layout, { images });
    scene.start();
    requestAnimationFrame(() => $('#loading').classList.add('fade'));
    setupHint(scene.renderer.domElement);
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
