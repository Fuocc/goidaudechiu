import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaveQueue } from './saveQueue.js';

const tick = () => new Promise(r => setTimeout(r, 5));

test('lần lưu tới trong lúc lần trước còn chạy → xếp hàng, chạy ngay sau đó, không bị bỏ', async () => {
  const q = createSaveQueue();
  const log = [];
  let free;
  const a = q.add(async () => { log.push('a'); await new Promise(r => { free = r; }); log.push('a xong'); });
  const b = q.add(async () => { log.push('b'); return 'b'; });
  await tick();
  assert.deepEqual(log, ['a']);
  free();
  await a;
  assert.equal(await b, 'b');
  assert.deepEqual(log, ['a', 'a xong', 'b']);
});

test('một lần lưu lỗi không chặn lần sau', async () => {
  const q = createSaveQueue();
  const a = q.add(async () => { throw new Error('x'); });
  const b = q.add(async () => 'ok');
  await assert.rejects(a, /x/);
  assert.equal(await b, 'ok');
});

test('lần lưu sau dựa trên phần vừa lưu: cùng lịch, hoặc cả nhóm', async () => {
  const q = createSaveQueue();
  const g1 = { id: 'g1', group_booking_id: 'G', notes: '' }, g2 = { id: 'g2', group_booking_id: 'G', notes: '' };
  const seen = [];
  q.add(async () => { q.saved(g2, { notes: 'riêng' }); });
  q.add(async () => { seen.push(q.latest(g2).notes, q.latest(g1).notes); q.saved(g1, { notes: 'chung' }, 'group'); });
  await q.add(async () => { seen.push(q.latest(g2).notes, q.latest({ id: 's', notes: 'khác' }).notes); });
  assert.deepEqual(seen, ['riêng', '', 'chung', 'khác']);
  await tick();
  assert.equal(q.latest(g2).notes, ''); // hết hàng chờ: dữ liệu trên màn đã mới, không giữ bản chép
});

test('biết có bản mới hơn của đúng ô đó không: tên khách hay ghi chú của lịch khác thì không tính', async () => {
  const q = createSaveQueue();
  const g1 = { id: 'g1', group_booking_id: 'G' }, g2 = { id: 'g2', group_booking_id: 'G' }, solo = { id: 's' };
  let note;
  await q.add(async n => { note = n; }, { kind: 'notes', booking: g1 });
  const newer = (booking, scope) => q.newer(note, { kind: 'notes', booking, scope });
  assert.equal(newer(g1), false);
  await q.add(async () => {}, { kind: 'contact', booking: g1 });
  await q.add(async () => {}, { kind: 'notes', booking: solo });
  await q.add(async () => {}, { kind: 'notes', booking: g2 });
  assert.equal(newer(g1), false);
  assert.equal(newer(g1, 'group'), true, 'lưu lại cho cả nhóm sẽ đè ghi chú mới của g2');
  await q.add(async () => {}, { kind: 'notes', booking: g2, scope: 'group' });
  assert.equal(newer(g1), true, 'cả nhóm có ghi chú mới');
  assert.equal(newer(solo), true);
});
