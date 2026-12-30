import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { customerFields, fillCustomer, hasTime, linkNewCustomer, lockedFields, lockedText, newCustomer } from './detailCustomer.js';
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
  assert.deepEqual(['--:--', '--:30', '--:00', '14:--', '', null, '14:30', '14:30:00'].map(hasTime), [false, false, false, false, false, false, true, true]);
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  assert.match(src, /'Giờ bắt đầu': hasTime\(bookForm\.start_time\)/);
  assert.match(src, /!hasTime\(detailEdit\.start_time\) \|\| !hasTime\(detailEdit\.end_time\)/);
});

// Chạy đúng handleSaveDetail của Bookings.jsx; during() = việc người dùng làm trong lúc hồ sơ khách đang được tạo
async function saveDetail(during, saved = { id: 'A' }) {
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  const body = src.split("const handleSaveDetail = () => run('saveDetailFlow', ")[1].split('\n  });')[0] + '\n  }';
  const A = { id: 'A' }, form = { ...edit, service_id: 's', branch_id: 'b', start_time: '15:00', end_time: '16:00' };
  const at = { ref: { current: A }, edit: form, sent: [] };
  const deps = {
    detailModal: A, detailEdit: form, latestDetailRef: at.ref, hasTime, linkNewCustomer, customerFields, run: (_k, go) => go(), toast: { warn() {}, error(t) { throw new Error(t); } },
    customerSaver: () => async d => { during(at); return { customer: { id: 'c9', ...d } }; }, needsReload: () => false, reloadNewest() {},
    setDetailEdit: f => { at.edit = typeof f === 'function' ? f(at.edit) : f; }, setDetailCustomerView() {}, loadPicked() {}, setDetailModal: v => { at.ref.current = v; },
    updateBookingConfirmingConflict: async (id, p) => { at.sent.push([id, p]); return saved; }, buildDetailUpdate: f => ({ customer_id: f.customer_id, notes: f.notes }),
    seenBase: { list: () => [], landed() {} }, getGroupMembers: () => [], loadBookings() {}, notifySaved() {}
  };
  await new Function(...Object.keys(deps), `return (${body})()`)(...Object.values(deps));
  return at;
}

test('đang tạo hồ sơ mà mở lịch khác: lịch cũ vẫn lưu đúng, form và màn của lịch kia không bị đụng', async () => {
  const other = { customer_id: 'c5', customer_name: 'B', start_time: '09:00', notes: 'của B' };
  const at = await saveDetail(s => { s.ref.current = { id: 'B' }; s.edit = other; });
  assert.deepEqual(at.sent, [['A', { customer_id: 'c9', notes: 'x', base: [] }]]);
  assert.equal(at.edit, other);
  assert.deepEqual(at.ref.current, { id: 'B' });
});

test('lịch còn mở: chỉ ô khách được điền, chữ vừa gõ giữ nguyên; bị chặn thì màn vẫn mở', async () => {
  const at = await saveDetail(s => { s.edit = { ...s.edit, notes: 'gõ thêm' }; }, null);
  assert.deepEqual([at.edit.customer_id, at.edit.notes, at.edit.start_time], ['c9', 'gõ thêm', '15:00']);
  assert.deepEqual(at.ref.current, { id: 'A' });
  assert.equal((await saveDetail(() => {})).ref.current, null);
});

test('khách vừa chọn thiếu ô trong kết quả tìm: khóa tới khi tải đủ hồ sơ; tải lỗi thì vẫn khóa; sang khách khác thì bỏ', () => {
  const picked = { id: 'c2', name: 'Chị Lan', phone: '0988' };
  const at = { customer_id: 'c2', customer_name: 'Chị Lan', customer_phone: '0977', customer_email: '', customer_habits: '', customer_picked: picked, notes: 'x' };
  assert.deepEqual(lockedFields(at), ['email', 'habits']);
  assert.match(lockedText(at), /Đang tải/);
  const failed = fillCustomer(at, 'c2', null);
  assert.deepEqual(lockedFields(failed), ['email', 'habits']);
  assert.match(lockedText(failed), /Chưa tải được/);
  const full = fillCustomer(at, 'c2', { ...picked, email: null, habits: 'dị ứng dầu tràm' });
  assert.deepEqual([lockedFields(full), lockedText(full), full.customer_habits, full.customer_email], [[], '', 'dị ứng dầu tràm', '']);
  assert.deepEqual([full.customer_phone, full.notes], ['0977', 'x'], 'ô không thiếu thì giữ chữ đang gõ');
  const other = { ...at, customer_id: 'c5', customer_picked: { id: 'c5', phone: '', email: '', habits: '' } };
  assert.equal(fillCustomer(other, 'c2', picked), other);
  assert.equal(fillCustomer(null, 'c2', picked), null);
  assert.deepEqual(lockedFields({ customer_id: 'c1' }), []);
  assert.deepEqual(lockedFields({ customer_id: '', customer_picked: picked }), []);
});
