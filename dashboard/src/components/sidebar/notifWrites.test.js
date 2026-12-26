import test from 'node:test';
import assert from 'node:assert/strict';
import { createWrites } from './notifWrites.js';

const flush = () => new Promise(r => setImmediate(r));
const make = () => {
  const calls = [], failed = [];
  const send = kind => (id, v) => new Promise((ok, no) => calls.push({ kind, id, v, ok, no }));
  const w = createWrites({ sendRead: send('read'), sendDelete: send('delete'), onReadFail: (id, v) => failed.push(['read', id, v]), onDeleteFail: ids => failed.push(['delete', ids]) });
  return { w, calls, failed };
};

test('đổi đã đọc / chưa đọc liên tiếp: gửi lần lượt, lần cuối thắng', async () => {
  const { w, calls } = make();
  w.setRead(1, true); w.setRead(1, false); w.setRead(1, true); w.setRead(1, false);
  assert.equal(calls.length, 1);
  calls[0].ok(); await flush();
  assert.deepEqual(calls.map(c => c.v), [true, false]);
  calls[1].ok(); await flush();
  assert.equal(calls.length, 2);
});

test('đổi rồi đổi lại khi lần đầu còn đang gửi: không gửi thừa', async () => {
  const { w, calls } = make();
  w.setRead(1, true); w.setRead(1, false); w.setRead(1, true);
  calls[0].ok(); await flush();
  assert.equal(calls.length, 1);
});

test('gửi lỗi: báo để trả thẻ về như máy chủ đang có', async () => {
  const { w, calls, failed } = make();
  w.setRead(1, true); calls[0].no(new Error('x')); await flush();
  assert.deepEqual(failed, [['read', 1, false]]);
});

test('danh sách tải về không đè lên thứ đang gửi hoặc gửi xong sau khi bắt đầu tải', async () => {
  const { w, calls } = make();
  const old = [{ id: 1, read: false }, { id: 2, read: false }, { id: 3, read: false }];
  const mark = w.mark();
  w.setRead(1, true); w.remove([2]);
  assert.deepEqual(w.overlay(old, mark), [{ id: 1, read: true }, { id: 3, read: false }]);
  calls.forEach(c => c.ok()); await flush();
  assert.deepEqual(w.overlay(old, mark), [{ id: 1, read: true }, { id: 3, read: false }]);
  const later = w.mark();
  assert.equal(w.overlay([{ id: 1, read: false }], later)[0].read, false); // người khác đổi lại sau đó
  assert.deepEqual(w.overlay([{ id: 2 }], later), []); // đã xóa thì không quay lại
});

test('xóa nhiều thẻ, một thẻ lỗi: chỉ thẻ đó quay lại', async () => {
  const { w, calls, failed } = make();
  w.remove([1, 2, 3]);
  assert.equal(calls.length, 3);
  calls[0].ok(); calls[1].no(new Error('x')); calls[2].ok(); await flush();
  assert.deepEqual(failed, [['delete', [2]]]);
  assert.deepEqual(w.overlay([{ id: 1 }, { id: 2 }], w.mark()), [{ id: 2 }]);
});

test('xóa đang gửi thì không gửi lại', () => {
  const { w, calls } = make();
  w.remove([1]); w.remove([1]);
  assert.equal(calls.length, 1);
});

test('đánh dấu thẻ mà máy khác đã xóa: báo rõ là đã xóa, danh sách đang tải dở không đưa thẻ về', async () => {
  const calls = []; let got;
  const w = createWrites({ sendRead: () => new Promise((ok, no) => calls.push(no)), sendDelete: async () => {}, onReadFail: (...a) => { got = a; }, onDeleteFail: () => {} });
  w.setRead(1, true); calls[0](Object.assign(new Error('x'), { status: 404 })); await flush();
  assert.equal(got[2].status, 404);
  assert.deepEqual(w.overlay([{ id: 1 }, { id: 2 }], 0), [{ id: 2 }]);
});
