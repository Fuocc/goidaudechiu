// Kéo đổi thứ tự (nhân viên trên Home, dịch vụ): chạy đúng hook thật, với màn hình và React giả — không phải trình duyệt thật
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { useRowDrag } from './useRowDrag.js';

const inside = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const wait = ms => new Promise(go => setTimeout(go, ms));
const target = () => { const on = new Map(); return {
  addEventListener: (t, f) => on.set(t, [...(on.get(t) || []), f]), removeEventListener: (t, f) => on.set(t, (on.get(t) || []).filter(g => g !== f)),
  fire: (t, e = {}) => (on.get(t) || []).forEach(f => f(e)) }; };

function screen({ page = true } = {}) {
  const log = { drops: [], taps: [], lifts: 0, ends: 0 };
  const saved = Object.fromEntries(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame'].map(k => [k, globalThis[k]]));
  const scroller = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 800 }), closest: () => null, contains: () => true };
  const document = { ...target(), scrollingElement: scroller, contains: () => true, documentElement: { classList: { toggle() {} } } };
  Object.assign(globalThis, { document, window: { ...target(), getSelection: () => null }, requestAnimationFrame: f => setTimeout(f, 5), cancelAnimationFrame: clearTimeout });
  const rows = ['A', 'B', 'C'].map(id => ({ dataset: { id }, style: {}, offsetHeight: 46, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ top: 0 }), animate() {}, closest: () => scroller }));
  const slots = []; let i = 0, hook, clean;
  const slot = make => (slots[i++] ??= make());
  const draw = () => {
    i = 0; const before = inside.H;
    inside.H = { useState: v => { const s = slot(() => { const x = [v, n => { x[0] = n; draw(); }]; return x; }); return [...s]; }, useRef: v => slot(() => ({ current: v })), useEffect: f => slot(() => { queueMicrotask(() => { clean = f(); }); return {}; }) };
    hook = useRowDrag({ ids: ['A', 'B', 'C'], page: page ? { edges: () => ({ top: 0, bottom: 800 }) } : null, onDrop: next => log.drops.push(next.join('')), onTap: id => log.taps.push(id), onLift: () => { log.lifts++; }, onEnd: () => { log.ends++; } });
    inside.H = before;
    hook.list.ref.current = { children: rows, setPointerCapture() {} };
  };
  draw();
  const ev = (y, o) => ({ button: 0, pointerId: 1, clientX: 100, clientY: y, cancelable: true, preventDefault() {}, stopPropagation() {}, ...o });
  return Object.assign(log, { rows, document, lifted: () => hook.liftId,
    touch: ({ cancelable = true } = {}) => { hook.down({ ...ev(400), currentTarget: rows[0] }, 'A'); document.fire('touchstart', { cancelable }); },
    move: (y, o) => { hook.list.onPointerMove(ev(y)); document.fire('touchmove', ev(y, o)); },
    up: y => hook.list.onPointerUp(ev(y)), cancel: () => hook.list.onPointerCancel(ev(0, { type: 'pointercancel' })),
    glide: (t = document) => document.fire('scroll', { target: t }),
    end: async () => { await wait(230); clean?.(); Object.assign(globalThis, saved); } });
}
const at = async (o, f) => { const s = screen(o); await wait(1); try { await f(s); } finally { await s.end(); } };

for (const page of [true, false]) {
  const name = page ? 'nhân viên' : 'dịch vụ';
  test(`${name}: giữ rồi kéo xuống một chỗ, buông → đổi`, () => at({ page }, async (s) => {
    s.touch(); await wait(430); s.move(450); s.up(450);
    assert.deepEqual([s.drops, s.lifts, s.ends], [['BAC'], 1, 1]);
  }));
  test(`${name}: đang kéo mà trình duyệt giành lại ngón tay → về chỗ cũ, không lưu; giữ lại thì kéo được`, () => at({ page }, async (s) => {
    s.touch(); await wait(430); s.move(450); s.cancel(); s.up(450);
    assert.deepEqual([s.drops, s.taps, s.ends], [[], [], 1]);
    assert.ok(s.rows.every(r => !r.style.transform));
    await wait(230); assert.equal(s.lifted(), null);
    s.touch(); await wait(430); s.move(500); s.up(500);
    assert.deepEqual(s.drops, ['BCA']);
  }));
  test(`${name}: hủy chạm ở ngoài danh sách (mất pointer capture) cũng không lưu`, () => at({ page }, async (s) => {
    s.touch(); await wait(430); s.move(450); window.fire('pointercancel', { type: 'pointercancel', stopPropagation() {} }); await wait(10);
    assert.deepEqual([s.drops, s.ends], [[], 1]);
  }));
  test(`${name}: chạm không chặn cuộn được, hoặc trang còn đang trôi → không nhấc; lần giữ sau thì nhấc`, () => at({ page }, async (s) => {
    s.touch({ cancelable: false }); await wait(430); s.move(450); s.up(450);
    assert.deepEqual([s.lifts, s.drops, s.taps], [0, [], []]);
    s.glide(); s.touch(); await wait(430); s.move(450); s.up(450);
    assert.deepEqual([s.lifts, s.drops, s.taps], [0, [], []]);
    s.touch(); s.glide(); await wait(430); s.move(450); s.up(450); // trang vẫn chạy trong lúc đang giữ
    assert.deepEqual([s.lifts, s.drops], [0, []]);
    await wait(210); s.touch(); await wait(430); s.move(450); s.up(450);
    assert.deepEqual([s.lifts, s.drops], [1, ['BAC']]);
  }));
}
test('đang kéo mà trang đã cuộn theo ngón tay (touchmove không chặn được) → về chỗ cũ, không lưu', () => at({}, async (s) => {
  s.touch(); await wait(430); s.move(450, { cancelable: false }); s.up(450);
  assert.deepEqual([s.drops, s.ends], [[], 1]);
}));
test('chỗ khác cuộn thì vẫn nhấc được', () => at({}, async (s) => {
  s.glide({ contains: () => false }); s.touch(); await wait(430); s.move(450); s.up(450);
  assert.deepEqual(s.drops, ['BAC']);
}));
