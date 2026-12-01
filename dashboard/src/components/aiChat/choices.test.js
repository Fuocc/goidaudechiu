import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownChoices, choiceSend } from './choices.js';

const ai = (id, choices, o = {}) => ({ id, sender: 'ai', text: 'Thêm cho khách nào?', choices, ...o });
const user = (id) => ({ id, sender: 'user', text: 'x' });
const guest = { label: 'Chị Vy · Hân · 14:00', command: 'Chỉ khách Chị Vy (Hân, 14:00)', reply_to_booking_ids: ['b1'] };
const all = { label: 'Cả nhóm', command: 'Cả nhóm', reply_to_booking_ids: ['b1'] };

test('chỉ tin AI mới nhất có lựa chọn mới hiện nút', () => {
  const msgs = [ai('1', [guest]), user('2'), ai('3', [guest, all])];
  assert.equal(shownChoices(msgs, '1').length, 0, 'tin cũ không hiện');
  assert.deepEqual(shownChoices(msgs, '3').map(c => c.label), ['Chị Vy · Hân · 14:00', 'Cả nhóm']);
});

test('người dùng đã trả lời / đang gửi → ẩn nút; tin AI không có lựa chọn → không hiện', () => {
  assert.equal(shownChoices([ai('1', [guest]), user('2')], '1').length, 0);
  assert.equal(shownChoices([ai('1', [guest])], '1', { sending: true }).length, 0);
  assert.equal(shownChoices([ai('1', undefined)], '1').length, 0);
  assert.equal(shownChoices([ai('1', [guest], { undone: true })], '1').length, 0);
});

test('bấm lựa chọn → gửi đúng câu lệnh + lịch gắn kèm; lựa chọn lỗi bị bỏ', () => {
  assert.deepEqual(choiceSend(guest), { command: 'Chỉ khách Chị Vy (Hân, 14:00)', replyIds: ['b1'] });
  assert.deepEqual(choiceSend({ label: 'Ý vội vàng', command: 'Ý vội vàng' }), { command: 'Ý vội vàng', replyIds: undefined });
  assert.equal(choiceSend({ label: 'x' }), null);
  assert.equal(shownChoices([ai('1', [{ label: '' }, null, guest])], '1').length, 1);
});
