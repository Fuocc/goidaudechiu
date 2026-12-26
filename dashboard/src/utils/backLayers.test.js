import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackLayers, createExitGuard, LEVEL } from './backLayers.js';

// Trình duyệt giả: đếm watcher đang sống; back() = một lần vuốt quay lại, trả false khi không có watcher (trình duyệt tự đi lùi)
function setup() {
  const live = new Set();
  let most = 0;
  let queue = [];
  const flush = () => { const q = queue; queue = []; q.forEach(f => f()); };
  const layers = createBackLayers({
    watch: (onClose) => {
      const w = { onClose, destroy: () => live.delete(w) };
      live.add(w);
      most = Math.max(most, live.size);
      return w;
    },
    defer: f => queue.push(f)
  });
  const back = () => {
    const w = [...live].at(-1);
    if (!w) return false;
    live.delete(w);
    w.onClose();
    flush();
    return true;
  };
  return { layers, back, flush, live, most: () => most };
}
// Lớp tự gỡ khi đóng, như màn thật
function screen(layers, log, name, level) {
  const off = layers.open({ level, close: () => { log.push(name); off(); } });
  return off;
}

test('không có lớp nào mở: không giữ watcher, quay lại như cũ', () => {
  const { back, live } = setup();
  assert.equal(live.size, 0);
  assert.equal(back(), false);
});

test('mỗi lần quay lại đóng đúng một lớp, từ trên xuống', () => {
  const { layers, back, live } = setup();
  const log = [];
  screen(layers, log, 'edit', LEVEL.edit);
  screen(layers, log, 'picker', LEVEL.picker);
  screen(layers, log, 'sheet', LEVEL.sheet);
  back(); assert.deepEqual(log, ['sheet']);
  back(); assert.deepEqual(log, ['sheet', 'picker']);
  back(); assert.deepEqual(log, ['sheet', 'picker', 'edit']);
  assert.equal(live.size, 0);
  assert.equal(back(), false);
});

test('màn chọn mở cùng lúc với Chỉnh lịch, đăng ký trước, vẫn đóng trước', () => {
  const { layers, back } = setup();
  const log = [];
  screen(layers, log, 'picker', LEVEL.picker);
  screen(layers, log, 'edit', LEVEL.edit);
  back(); back();
  assert.deepEqual(log, ['picker', 'edit']);
});

test('cùng mức: lớp mở sau đóng trước', () => {
  const { layers, back } = setup();
  const log = [];
  screen(layers, log, 'modal', LEVEL.modal);
  screen(layers, log, 'service', LEVEL.picker);
  screen(layers, log, 'staff', LEVEL.picker);
  back(); back(); back();
  assert.deepEqual(log, ['staff', 'service', 'modal']);
});

test('chỉ có một watcher dù mở bao nhiêu lớp (Chrome gộp các watcher mở không do chạm)', () => {
  const { layers, back, most } = setup();
  const log = [];
  ['edit', 'picker', 'sheet', 'confirm'].forEach(k => screen(layers, log, k, LEVEL[k]));
  back(); back();
  assert.equal(most(), 1);
});

test('lớp không chịu đóng (đang lưu, hỏi lại) vẫn nghe lần quay lại sau', () => {
  const { layers, back } = setup();
  let busy = true;
  let closed = 0;
  const off = layers.open({ level: LEVEL.edit, close: () => { if (!busy) { closed++; off(); } } });
  assert.equal(back(), true);
  assert.equal(closed, 0);
  busy = false;
  assert.equal(back(), true);
  assert.equal(closed, 1);
});

test('form hỏi "Bỏ lịch này?": hộp hỏi mở ra là lớp trên cùng', () => {
  const { layers, back } = setup();
  const log = [];
  layers.open({ level: LEVEL.modal, close: () => screen(layers, log, 'confirm', LEVEL.confirm) });
  back(); assert.deepEqual(log, []);
  back(); assert.deepEqual(log, ['confirm']);
});

test('lớp đóng bằng nút: gỡ watcher, không để lại lần quay lại chết; gỡ hai lần không sao', () => {
  const { layers, back, live } = setup();
  const off = layers.open({ level: LEVEL.sheet, close() {} });
  off(); off();
  assert.equal(live.size, 0);
  assert.equal(back(), false);
});

// ---- Quay lại lần nữa để thoát (Home) ----
function home({ canLeave = () => true } = {}) {
  const s = setup();
  const toasts = [];
  let timer = null;
  const guard = createExitGuard({
    layers: s.layers, canLeave,
    show: (onGone) => { const t = { shown: true, onGone }; toasts.push(t); return () => { t.shown = false; }; },
    setTimer: (f, ms) => { timer = { f, ms }; return timer; },
    clearTimer: (t) => { if (timer === t) timer = null; }
  });
  const tick = () => { const t = timer; timer = null; t?.f(); };
  return { ...s, guard, toasts, tick, timer: () => timer, showing: () => toasts.filter(t => t.shown).length };
}

test('Home: lần đầu hiện thông báo, lần hai trong lúc còn hiện thì thoát', () => {
  const h = home();
  assert.equal(h.back(), true);
  assert.equal(h.showing(), 1);
  assert.equal(h.back(), false);
});

test('Home: sau 2 giây thông báo tắt, lần quay lại kế tiếp hỏi lại', () => {
  const h = home();
  h.back();
  assert.equal(h.timer().ms, 2000);
  h.tick();
  assert.equal(h.showing(), 0);
  assert.equal(h.back(), true);
  assert.equal(h.toasts.length, 2);
});

test('Home: vuốt bỏ thông báo sớm thì lần sau hỏi lại', () => {
  const h = home();
  h.back();
  h.toasts[0].onGone();
  assert.equal(h.back(), true);
  assert.equal(h.toasts.length, 2);
});

test('Home: thông báo cũ báo tắt trễ không làm tắt thông báo mới', () => {
  const h = home();
  h.back(); h.tick(); h.back();
  h.toasts[0].onGone();
  assert.equal(h.showing(), 1);
  assert.equal(h.back(), false);
});

test('đóng lớp cuối bằng quay lại không hiện thông báo và không tính là lần một', () => {
  const h = home();
  const log = [];
  screen(h.layers, log, 'sheet', LEVEL.sheet);
  h.back();
  assert.deepEqual(log, ['sheet']);
  assert.equal(h.toasts.length, 0);
  assert.equal(h.back(), true);
  assert.equal(h.showing(), 1);
});

test('mở một lớp khi thông báo còn hiện: bỏ lần một, đóng lớp xong phải hỏi lại', () => {
  const h = home();
  h.back();
  const log = [];
  screen(h.layers, log, 'sheet', LEVEL.sheet);
  assert.equal(h.showing(), 0);
  h.back();
  assert.deepEqual(log, ['sheet']);
  assert.equal(h.back(), true);
  assert.equal(h.toasts.length, 2);
});

test('còn trang trước trong app: không hỏi, quay lại về trang đó', () => {
  const h = home({ canLeave: () => false });
  assert.equal(h.live.size, 0);
  assert.equal(h.back(), false);
  assert.equal(h.toasts.length, 0);
});

test('lịch sử đổi khi đang ở Home: refresh() tính lại', () => {
  let leave = true;
  const h = home({ canLeave: () => leave });
  leave = false; h.guard.refresh();
  assert.equal(h.back(), false);
  leave = true; h.guard.refresh();
  assert.equal(h.back(), true);
});

test('rời Home: gỡ hết, tắt thông báo, hẹn giờ không dựng lại watcher', () => {
  const h = home();
  h.back();
  const t = h.timer();
  h.guard.stop();
  t.f();
  assert.equal(h.showing(), 0);
  assert.equal(h.live.size, 0);
});
