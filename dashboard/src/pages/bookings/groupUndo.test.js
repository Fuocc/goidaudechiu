import { test } from 'node:test';
import assert from 'node:assert/strict';
import { undoneToast } from './autoSave.js';

const names = new Map([['a', 'Chị Hoa'], ['b', 'Bé Na'], ['c', 'Khách 3 của Chị Hoa']]);

test('hoàn tác hết → "Đã hoàn tác"', () => {
  assert.equal(undoneToast({ skipped: [] }, names), 'Đã hoàn tác');
  assert.equal(undoneToast({}, names), 'Đã hoàn tác');
});

test('khách đã sửa sau đó được giữ nguyên → nói tên, nhiều quá thì nói số khách', () => {
  assert.equal(undoneToast({ skipped: ['b'] }, names), 'Đã hoàn tác, trừ Bé Na vì đã được sửa sau đó');
  assert.equal(undoneToast({ skipped: ['a', 'b'] }, names), 'Đã hoàn tác, trừ Chị Hoa và Bé Na vì đã được sửa sau đó');
  assert.equal(undoneToast({ skipped: ['a', 'b', 'c'] }, names), 'Đã hoàn tác, trừ 3 khách đã được sửa sau đó');
  assert.equal(undoneToast({ skipped: ['x'] }, names), 'Đã hoàn tác, trừ 1 khách đã được sửa sau đó');
});

test('hồ sơ khách đã sửa sau đó', () => {
  assert.equal(undoneToast({ skipped: [], customer_skipped: true }, names), 'Đã hoàn tác, trừ hồ sơ khách vì đã được sửa sau đó');
  assert.equal(undoneToast({ skipped: ['b'], customer_skipped: true }, names), 'Đã hoàn tác, trừ Bé Na và hồ sơ khách vì đã được sửa sau đó');
});

const clash = (o = {}) => ({ employee_name: 'Vy', customer_name: 'Anh Tú', start_time: '15:00', end_time: '16:00', ...o });
test('giờ cũ đã có lịch khác → vẫn hoàn tác, nhưng nói nhân viên nào trùng với ai, lúc nào', () => {
  assert.equal(undoneToast({ skipped: [], clashes: [clash()] }, names), 'Đã hoàn tác, nhưng Vy bị trùng lịch với Anh Tú lúc 3:00 – 4:00 PM');
  assert.equal(undoneToast({ clashes: [clash(), clash({ employee_name: 'Mai', customer_name: 'Chị Lan', start_time: '11:30', end_time: '12:30' })] }, names),
    'Đã hoàn tác, nhưng bị trùng lịch: Vy với Anh Tú lúc 3:00 – 4:00 PM, Mai với Chị Lan lúc 11:30 AM – 12:30 PM');
  assert.equal(undoneToast({ clashes: [clash(), clash({ customer_name: 'B' }), clash({ customer_name: 'C' }), clash({ customer_name: 'D' })] }, names),
    'Đã hoàn tác, nhưng bị trùng lịch: Vy với Anh Tú lúc 3:00 – 4:00 PM, Vy với B lúc 3:00 – 4:00 PM và 2 chỗ khác');
  assert.equal(undoneToast({ skipped: ['b'], clashes: [clash()] }, names),
    'Đã hoàn tác, trừ Bé Na vì đã được sửa sau đó. Vy bị trùng lịch với Anh Tú lúc 3:00 – 4:00 PM');
});
