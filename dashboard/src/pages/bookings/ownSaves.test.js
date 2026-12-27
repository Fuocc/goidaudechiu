import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOwnSaves } from './ownSaves.js';
import { resendState, seenFrom, seenOf, seenValues, undoSeen } from './resend.js';

const a = { id: 'a', notes: 'cũ', start_time: '15:00' }, b = { id: 'b', notes: '' };

test('tải lại bắt đầu trước khi ghi chú lưu xong → không đưa ghi chú cũ trở lại; bắt đầu sau thì theo máy chủ', () => {
  const own = createOwnSaves();
  const early = own.mark();
  own.landed([a], { notes: 'mới' });
  const late = own.mark();
  assert.deepEqual(own.apply([{ ...a, start_time: '18:00' }, b], early), [{ ...a, start_time: '18:00', notes: 'mới' }, b]);
  assert.deepEqual(own.apply([{ ...a, notes: 'máy khác' }], late), [{ ...a, notes: 'máy khác' }]);
});

test('hoàn tác cả nhóm: mỗi khách về giá trị riêng, tính là của máy này', () => {
  const own = createOwnSaves();
  const early = own.mark();
  own.landed([a, b], { notes: 'chung' });
  own.landed([a, b], x => ({ notes: x.notes }));
  assert.deepEqual(own.apply([{ ...a, notes: 'chung' }, { ...b, notes: 'chung' }], early).map(x => x.notes), ['cũ', '']);
  assert.equal(own.has('notes', { ...a, notes: 'chung' }), true);
  assert.equal(own.has('notes', { ...a, notes: 'dị ứng' }), false);
  assert.equal(own.has('notes', { ...b, notes: 'cũ' }), false, 'của khách khác');
  assert.equal(own.has('contact', a), false);
});

test('gõ ngay sau khi tự hoàn tác, máy chủ đã về bản cũ → là của mình, gửi tiếp; máy khác sửa thì không', () => {
  const own = createOwnSaves();
  own.sent([a], { notes: 'cũ' });
  const state = notes => resendState({ kind: 'notes', seen: seenValues([{ ...a, notes: 'vừa lưu' }], 'notes'), rows: [{ ...a, notes }], payload: { notes: 'gõ' }, own });
  assert.equal(state('cũ'), 'send');
  assert.equal(state('dị ứng'), 'changed');
});

test('giá trị gửi kèm là lúc bắt đầu gõ, không phải bản vừa tải về giữa chừng; bản của chính mình thì theo bản mới', () => {
  const own = createOwnSaves();
  const start = seenValues([a, b], 'notes');
  assert.deepEqual(seenOf(seenFrom(start, [{ ...a, notes: 'dị ứng' }, b], 'notes', own), 'notes'), [{ id: 'a', notes: 'cũ' }, { id: 'b', notes: '' }]);
  own.landed([a], { notes: 'tôi lưu' });
  assert.deepEqual(seenOf(seenFrom(start, [{ ...a, notes: 'tôi lưu' }, b], 'notes', own), 'notes')[0], { id: 'a', notes: 'tôi lưu' });
  assert.deepEqual([...seenFrom(null, [a], 'notes', own)], [['a', ['cũ']]]);
  // khách vừa vào nhóm giữa lúc gõ: không tự nhận là đã thấy
  assert.equal(seenFrom(start, [a, b, { id: 'c', notes: 'có thai' }], 'notes', own).has('c'), false);
});

test('tên khách: tính cả hồ sơ và tên riêng', () => {
  const own = createOwnSaves();
  own.landed([a], { customer_id: 'c', temporary_name: null, customers: { id: 'c', name: 'Hoa Mai' } });
  assert.equal(own.has('contact', { id: 'a', customer_id: 'c', customers: { id: 'c', name: 'Hoa Mai' } }), true);
  assert.equal(own.has('contact', { id: 'a', customer_id: 'c', customers: { id: 'c', name: 'Lan' } }), false);
  assert.equal(own.has('notes', a), false);
});

test('hoàn tác ghi chú sau khi danh sách đã tải về bản mới hơn của máy khác → vẫn so với bản mình đã lưu, để máy chủ từ chối', () => {
  const own = createOwnSaves();
  const after = { ...a, notes: 'của tôi' };
  own.landed([a], { notes: 'của tôi' });
  assert.deepEqual(undoSeen(after, { ...a, notes: 'dị ứng' }, 'notes', own), [{ id: 'a', notes: 'của tôi' }]);
  assert.deepEqual(undoSeen(after, after, 'notes', own), [{ id: 'a', notes: 'của tôi' }]);
  // chính mình lưu tiếp sau đó: theo bản mới nhất của mình, hoàn tác như trước nay
  own.landed([a], { notes: 'của tôi 2' });
  assert.deepEqual(undoSeen(after, { ...a, notes: 'của tôi 2' }, 'notes', own), [{ id: 'a', notes: 'của tôi 2' }]);
});
