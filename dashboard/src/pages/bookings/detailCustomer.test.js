import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hasTime, linkNewCustomer, newCustomer } from './detailCustomer.js';
import { createSaver } from './customerSave.js';

const edit = { customer_id: '', customer_name: 'chị Mới', customer_phone: '0968 683 368', customer_email: '', customer_habits: '', notes: 'x' };
const world = (found = [], answer) => {
  const made = [], said = [];
  const save = createSaver({ find: async () => found, create: async d => { made.push(d); return { id: 'c9', ...d }; }, ask: async () => answer });
  return { made, said, go: e => linkNewCustomer(e, save, t => said.push(t)) };
};

test('"Tạo Khách Mới" có số: tạo hồ sơ rồi gắn vào lịch; lưu lại không tạo lần nữa', async () => {
  const w = world(), form = await w.go(edit);
  assert.equal(w.made.length, 1);
  assert.equal(w.made[0].phone, '0968683368');
  assert.deepEqual([form.customer_id, form.customer_name, form.customer_phone, form.notes], ['c9', w.made[0].name, '0968683368', 'x']);
  assert.equal(form.customer_picked.id, 'c9'); // buildDetailUpdate so với khách này → không gửi sửa hồ sơ
  assert.equal(await w.go(form), form);
  assert.equal(w.made.length, 1);
});

test('số đã có khách: hỏi; dùng khách đó, vẫn tạo mới, hoặc đóng thì chưa lưu gì', async () => {
  const lan = { id: 'c2', name: 'Chị Lan', phone: '0968683368' };
  const use = world([lan], 'use');
  assert.equal((await use.go(edit)).customer_name, 'Chị Lan');
  assert.equal(use.made.length, 0);
  const make = world([lan], 'new');
  assert.equal((await make.go(edit)).customer_id, 'c9');
  const shut = world([lan], null);
  assert.equal(await shut.go(edit), null);
  assert.equal(shut.made.length, 0);
});

test('không có số, hoặc đã gắn khách: không tạo; số sai hay thiếu tên thì báo, chưa lưu', async () => {
  assert.equal(newCustomer({ ...edit, customer_phone: ' ' }), null);
  assert.equal(newCustomer({ ...edit, customer_id: 'c1' }), null);
  const w = world();
  assert.equal(await w.go({ ...edit, customer_phone: '123' }), null);
  assert.equal(await w.go({ ...edit, customer_name: '' }), null);
  assert.deepEqual([w.said.length, w.made.length], [2, 0]);
});

test('giờ chưa chọn hay gõ dở không phải là giờ; "Lịch mới" và Chi tiết hỏi giờ thay vì gửi "--:--"', () => {
  assert.deepEqual(['--:--', '--:30', '14:--', '', null, '14:30', '14:30:00'].map(hasTime), [false, false, false, false, false, true, true]);
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  assert.match(src, /'Giờ bắt đầu': hasTime\(bookForm\.start_time\)/);
  assert.match(src, /!hasTime\(detailEdit\.start_time\) \|\| !hasTime\(detailEdit\.end_time\)/);
});
