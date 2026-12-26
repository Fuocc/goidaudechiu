import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByDay, visible, timeLabel, cardText, initialOf } from './notifList.js';

const now = new Date(2026, 11, 25, 14, 0);
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();

test('nhóm theo ngày: hôm nay không có vạch, rồi "Hôm qua", rồi ngày; giữ thứ tự', () => {
  const list = [{ id: 1, createdAt: at(25, 13) }, { id: 2, createdAt: at(25, 0, 0) }, { id: 3, createdAt: at(24, 23, 59) }, { id: 4, createdAt: at(20, 9) }, { id: 5, createdAt: at(20, 8) }];
  assert.deepEqual(groupByDay(list, now).map(g => [g.label, g.items.map(n => n.id)]), [[null, [1, 2]], ['Hôm qua', [3]], ['20/12/2026', [4, 5]]]);
});

test('không có thông báo hôm nay: ngày cũ vẫn ghi rõ ngày', () => {
  assert.deepEqual(groupByDay([{ id: 3, createdAt: at(24, 9) }], now).map(g => g.label), ['Hôm qua']);
});

test('qua tháng và qua năm vẫn là "Hôm qua"', () => {
  const g = groupByDay([{ id: 1, createdAt: new Date(2026, 11, 31, 23).toISOString() }], new Date(2027, 0, 1, 1));
  assert.equal(g[0].label, 'Hôm qua');
});

test('lọc chưa đọc: ẩn thẻ đã đọc và ngày không còn thẻ nào', () => {
  const list = [{ id: 1, read: true, createdAt: at(25, 9) }, { id: 2, read: false, createdAt: at(24, 9) }];
  assert.deepEqual(visible(list, true).map(n => n.id), [2]);
  assert.deepEqual(groupByDay(visible(list, true), now).map(g => g.label), ['Hôm qua']);
  assert.equal(visible(list, false).length, 2);
});

test('nhãn thời gian', () => {
  const l = (d, h, m) => timeLabel(at(d, h, m), now);
  assert.equal(l(25, 14, 0), 'Vừa xong');
  assert.equal(l(25, 13, 55), '5 phút trước');
  assert.equal(l(25, 13, 0), '1h trước');
  assert.equal(l(25, 11, 1), '2h trước');
  assert.equal(l(25, 11, 0), '11:00 AM');
  assert.equal(l(25, 8, 12), '8:12 AM');
  assert.equal(l(24, 18, 20), '6:20 PM');
  assert.equal(l(24, 0, 5), '12:05 AM');
  assert.equal(timeLabel(at(24, 23, 55), new Date(2026, 11, 25, 0, 5)), '11:55 PM');
  assert.equal(timeLabel(at(25, 14, 3), now), 'Vừa xong'); // đồng hồ máy chủ nhanh hơn
  assert.equal(timeLabel(null, now), '');
});

const base = { customerName: 'Chị Thúy', startTime: '15:15:00', numGuests: 2, branchName: 'Ý Ơi CN 1 - Hoàng Hoa Thám', employeeName: 'Trang', notes: 'Cho mình phòng ban công' };

test('chữ trên thẻ: lịch mới', () => {
  assert.deepEqual(cardText(base), { name: 'Chị Thúy', cancelled: false, body: 'Đặt lịch: 3:15 PM — 2 người — CN 1 (Trang)', note: 'Cho mình phòng ban công' });
  assert.equal(cardText({ ...base, employeeName: '', branchName: '', notes: '  ' }).body, 'Đặt lịch: 3:15 PM — 2 người');
  assert.equal(cardText({ ...base, notes: '  ' }).note, '');
});

test('chữ trên thẻ: hủy thì có chữ hủy riêng (tên dài không cắt mất), không ghi "Đặt lịch:"', () => {
  const t = cardText({ ...base, bookingStatus: 'cancelled' });
  assert.equal(t.cancelled, true);
  assert.equal(t.name, 'Chị Thúy');
  assert.equal(t.body, '3:15 PM — 2 người — CN 1 (Trang)');
});

test('nhóm: một khách hủy mà nhóm vẫn còn người thì không phải lịch hủy', () => {
  assert.equal(cardText({ ...base, bookingStatus: 'cancelled', activeGuests: 1 }).cancelled, false);
  assert.equal(cardText({ ...base, bookingStatus: 'cancelled', activeGuests: 0 }).cancelled, true);
});

test('chữ trên thẻ: giờ hoặc ngày khác lúc đặt là "Đổi lịch"', () => {
  assert.match(cardText({ ...base, bookedTime: '14:00' }).body, /^Đổi lịch: 3:15 PM/);
  assert.match(cardText({ ...base, bookingDate: '2026-12-27', bookedDate: '2026-12-26' }).body, /^Đổi lịch:/);
  assert.match(cardText({ ...base, bookedTime: '15:15', bookingDate: '2026-12-27', bookedDate: '2026-12-27' }).body, /^Đặt lịch:/);
  assert.match(cardText({ ...base, title: 'Đã chỉnh lịch' }).body, /^Chỉnh lịch:/);
});

test('ghi chú của khách có chữ "dời", "sửa" không làm đổi loại thông báo', () => {
  assert.match(cardText({ ...base, notes: 'có thể dời sau, sửa móng' }).body, /^Đặt lịch:/);
});

test('chữ cái trên ảnh: của chính khách, bỏ cách xưng hô', () => {
  assert.equal(initialOf('Chị Thúy'), 'T');
  assert.equal(initialOf('anh ý'), 'Ý');
  assert.equal(initialOf('Anh'), 'A');
  assert.equal(initialOf('Linda'), 'L');
  assert.equal(initialOf(''), 'K');
});
