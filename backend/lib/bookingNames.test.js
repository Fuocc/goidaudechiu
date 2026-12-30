const test = require('node:test');
const assert = require('node:assert/strict');
const { findByName, nameMismatch } = require('./bookingNames');

const bk = (id, own, saved) => ({ id, temporary_name: own, customers: saved ? { name: saved } : null });
const renamed = bk('r', 'Bạn chị Hai', 'Chị Huỳnh'), plain = bk('p', null, 'Chị Huỳnh'), walk = bk('w', 'Chị Huỳnh Mai', null);
const ids = (name, rows = [renamed, plain, walk]) => { const f = findByName(rows, name); return [f.rows.map(b => b.id), f.exact]; };

test('Chat tìm lịch theo cả tên riêng của lịch lẫn tên hồ sơ; nhiều lịch khớp thì trả hết để hỏi (30/12)', () => {
  assert.deepEqual(ids('Bạn chị Hai'), [['r'], true]);
  assert.deepEqual(ids('chị huỳnh'), [['r', 'p'], true]);
  assert.deepEqual(ids('Huỳnh', [renamed]), [['r'], true]);
  assert.deepEqual(ids('Mai'), [['w'], false]);
  assert.deepEqual(ids('Hai'), [['r'], false]);
  assert.deepEqual(ids('Trang'), [[], false]);
  assert.deepEqual(ids('Huỳnh', [bk('x', null, null), plain]), [['p'], true]);
});

test('đối chiếu tên trước khi sửa / hủy: một trong hai tên khớp là được, tên khác thì từ chối', () => {
  assert.equal(nameMismatch('Chị Huỳnh', renamed.temporary_name, 'sửa', 'Chị Huỳnh'), null);
  assert.equal(nameMismatch('bạn chị  hai', renamed.temporary_name, 'sửa', 'Chị Huỳnh'), null);
  assert.match(nameMismatch('Chị Trang', renamed.temporary_name, 'hủy', 'Chị Huỳnh').error, /"Bạn chị Hai", không phải "Chị Trang".*trước khi hủy/);
  assert.equal(nameMismatch('Chị Trang', null, 'sửa', 'Chị Huỳnh'), null, 'lịch không có tên riêng: không chặn, như trước');
  assert.equal(nameMismatch(undefined, 'A', 'sửa'), null);
});
