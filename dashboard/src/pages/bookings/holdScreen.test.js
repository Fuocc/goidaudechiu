import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ignoreTaps } from './holdScreen.js';

const fire = (win, type) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  let reached = false;
  const seen = () => { reached = true; };
  win.addEventListener(type, seen);
  win.dispatchEvent(e);
  win.removeEventListener(type, seen);
  return reached;
};

test('đang trượt: bỏ qua mọi lần chạm; xong thì chạm lại được', () => {
  const win = new EventTarget();
  const stop = ignoreTaps(win);
  assert.equal(fire(win, 'pointerdown'), false);
  assert.equal(fire(win, 'pointerup'), false);
  assert.equal(fire(win, 'click'), false);
  assert.equal(fire(win, 'popstate'), true, 'nút quay lại của Android vẫn chạy');
  stop();
  assert.equal(fire(win, 'pointerdown'), true);
  assert.equal(fire(win, 'click'), true);
});

test('chạm lúc còn trượt, nhấc tay sau khi trượt xong → lần chạm đó vẫn bị bỏ, lần sau thì nhận', () => {
  const win = new EventTarget();
  const stop = ignoreTaps(win);
  fire(win, 'pointerdown');
  stop();
  assert.equal(fire(win, 'pointerup'), false);
  assert.equal(fire(win, 'click'), false);
  assert.equal(fire(win, 'pointerdown'), true);
  assert.equal(fire(win, 'click'), true);
});
