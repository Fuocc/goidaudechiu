import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullHeight, guessKeyboard, isKeyboardOpen, scrollDelta, typingBox } from './keyboardView.js';

test('bàn phím mở: đang gõ và màn thấp đi hẳn', () => {
  assert.equal(isKeyboardOpen({ typing: true, full: 640, view: 360 }), true);
  assert.equal(isKeyboardOpen({ typing: true, full: 844, view: 508 }), true);
});

test('thanh địa chỉ thu / hiện không phải bàn phím, kể cả khi đang gõ', () => {
  assert.equal(isKeyboardOpen({ typing: true, full: 640, view: 584 }), false);
  assert.equal(isKeyboardOpen({ typing: true, full: 844, view: 744 }), false);
});

test('không gõ thì không tính là bàn phím (chia đôi màn hình); đóng bàn phím mà ô vẫn được chọn cũng vậy', () => {
  assert.equal(isKeyboardOpen({ typing: false, full: 640, view: 320 }), false);
  assert.equal(isKeyboardOpen({ typing: true, full: 640, view: 640 }), false);
});

test('chiều cao đủ của màn: giữ số trước khi bàn phím mở, tính lại khi xoay máy hoặc khi thôi gõ', () => {
  const a = fullHeight(null, { width: 360, view: 640, typing: false });
  assert.deepEqual(a, { width: 360, full: 640 });
  assert.equal(fullHeight(a, { width: 360, view: 360, typing: true }).full, 640);
  assert.equal(fullHeight(a, { width: 360, view: 696, typing: true }).full, 696);
  assert.equal(fullHeight(a, { width: 360, view: 584, typing: false }).full, 584);
  assert.equal(fullHeight(a, { width: 640, view: 360, typing: true }).full, 360);
});

test('vừa rời ô, bàn phím chưa kịp đóng: chưa coi màn thấp đó là chiều cao đủ', () => {
  const a = { width: 360, full: 640 };
  assert.equal(fullHeight(a, { width: 360, view: 360, typing: false }).full, 640);
});

test('ô nằm trọn trong chỗ trống → không cuộn', () => {
  assert.equal(scrollDelta({ top: 200, bottom: 277, viewTop: 78, viewBottom: 360 }), 0);
});

test('ô bị bàn phím che → cuộn vừa đủ, chừa 16px', () => {
  assert.equal(scrollDelta({ top: 500, bottom: 577, viewTop: 78, viewBottom: 360 }), 233);
});

test('ô nằm trên mép → cuộn ngược lại', () => {
  assert.equal(scrollDelta({ top: 20, bottom: 97, viewTop: 78, viewBottom: 360 }), -74);
});

test('ô cao hơn chỗ trống (Ghi chú khi màn nằm ngang) → thấy mép trên', () => {
  assert.equal(scrollDelta({ top: 300, bottom: 460, viewTop: 78, viewBottom: 200 }), 206);
});

test('đoán bàn phím trước khi nó mở (iPhone): lần trước, không thì 45% màn', () => {
  assert.equal(guessKeyboard({ last: 291, full: 844 }), 291);
  assert.equal(guessKeyboard({ last: 0, full: 844 }), 380);
});

// Ô "Ghi chú" của Chỉnh lịch tự cao lên theo chữ: khi cao hơn chỗ trống thì phải thấy dòng đang gõ, không phải đầu ô
test('ô vừa chỗ trống → tính cả ô', () => {
  assert.deepEqual(typingBox({ top: 100, bottom: 170, room: 282, text: { top: 124, bottom: 146, line: 22, at: 1 } }), { top: 100, bottom: 170 });
});

test('ô cao hơn chỗ trống → chỉ quanh dòng đang gõ: cuối, đầu, giữa', () => {
  const tall = { top: 100, bottom: 588, room: 282 };
  const text = { top: 124, bottom: 564, line: 22 }; // 20 dòng
  assert.deepEqual(typingBox({ ...tall, text: { ...text, at: 1 } }), { top: 520, bottom: 564 });
  assert.deepEqual(typingBox({ ...tall, text: { ...text, at: 0 } }), { top: 124, bottom: 168 });
  const mid = typingBox({ ...tall, text: { ...text, at: 0.5 } });
  assert.ok(mid.top < 344 && mid.bottom > 344 && mid.bottom - mid.top <= 88);
});

test('ô cao hơn chỗ trống nhưng không phải nhiều dòng → tính cả ô như trước', () => {
  assert.deepEqual(typingBox({ top: 100, bottom: 500, room: 200, text: null }), { top: 100, bottom: 500 });
});

test('màn mới mở khi bàn phím của màn trước còn mở: vẫn giữ chiều cao đủ đã biết', () => {
  const known = { width: 360, full: 640 };
  assert.equal(fullHeight(known, { width: 360, view: 360, typing: true }).full, 640);
  assert.equal(fullHeight(known, { width: 360, view: 360, typing: false }).full, 640);
});

test('đã thôi gõ một lúc mà màn vẫn thấp (chia đôi màn hình) → nhận chiều cao mới', () => {
  assert.equal(fullHeight({ width: 360, full: 640 }, { width: 360, view: 360, typing: false, settled: true }).full, 360);
  assert.equal(fullHeight({ width: 360, full: 640 }, { width: 360, view: 360, typing: true, settled: true }).full, 640);
});
