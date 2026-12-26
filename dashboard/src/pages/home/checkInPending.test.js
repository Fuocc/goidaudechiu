import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPending } from './checkInPending.js';

const A = { id: 'a' }, B = { id: 'b' };

test('rời Home rồi quay lại khi chưa có trả lời: lịch đang check-in vẫn còn trong danh sách chờ', () => {
  const p = createPending();
  p.start([A, B]);
  assert.deepEqual(p.rows(), { a: A, b: B });
  assert.equal(p.has('a'), true);
  assert.equal(p.has('c'), false);
});

test('có trả lời: báo cho Home đang mở, không báo cho Home đã rời', () => {
  const p = createPending(), old = [], now = [];
  const leave = p.listen((ids, arrival) => old.push([ids, arrival]));
  p.start([A, B]);
  leave();
  p.listen((ids, arrival) => now.push([ids, arrival]));
  p.finish(['a', 'b'], { id: 'a' });
  assert.deepEqual(old, []);
  assert.deepEqual(now, [[['a', 'b'], { id: 'a' }]]);
  assert.deepEqual(p.rows(), {});
});

test('lỗi: báo để trả dòng về như cũ; lịch khác đang chờ thì giữ nguyên', () => {
  const p = createPending(), got = [];
  p.listen((ids, arrival) => got.push([ids, arrival]));
  p.start([A]);
  p.start([B]);
  p.finish(['a'], null);
  assert.deepEqual(got, [[['a'], null]]);
  assert.deepEqual(p.rows(), { b: B });
});

test('trả lời tới lúc không ở Home: quay lại trong 2 phút thì nhận, đúng một lần', () => {
  let now = 0;
  const p = createPending(() => now), got = [];
  p.start([A]);
  p.finish(['a'], { id: 'a' });
  now = 119000;
  p.listen((ids, arrival) => got.push(arrival.id))();
  p.listen((ids, arrival) => got.push(arrival.id));
  assert.deepEqual(got, ['a']);
});

test('quay lại muộn hơn 2 phút, hoặc lần đó không thành: không báo gì', () => {
  let now = 0;
  const p = createPending(() => now), got = [];
  p.start([A, B]);
  p.finish(['a'], { id: 'a' });
  p.finish(['b'], null);
  now = 121000;
  p.listen((ids, arrival) => got.push(arrival));
  assert.deepEqual(got, []);
});
