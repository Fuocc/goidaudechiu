import test from 'node:test';
import assert from 'node:assert/strict';
import { typeStaff, copiedStaffName } from './staffField.js';

// Ô "Nhân viên" của "Lịch mới": chữ trong ô luôn khớp với nhân viên đang được chọn
const picked = { employee_id: 'e1', employee_search: 'Trang', employee_picked: true, notes: 'x' };
const unpicked = { ...picked, employee_id: '', employee_picked: false };

test('xóa hết chữ → bỏ nhân viên đã chọn, giữ các ô khác', () => {
  assert.deepEqual(typeStaff(picked, ''), { ...unpicked, employee_search: '' });
});

test('sửa dở tên ("Trang" → "Tra") → bỏ nhân viên đã chọn', () => {
  assert.deepEqual(typeStaff(picked, 'Tra'), { ...unpicked, employee_search: 'Tra' });
});

test('chữ không đổi → trả về đúng form cũ, vẫn giữ nhân viên', () => {
  assert.equal(typeStaff(picked, 'Trang'), picked);
  const empty = { employee_id: '' }; // form chưa có employee_search
  assert.equal(typeStaff(empty, ''), empty);
});

test('nhân bản lịch có nhân viên → hiện tên nhân viên được chép', () => {
  assert.equal(copiedStaffName({ employee_id: 'e1', employee_search: 'Trang' }), 'Trang');
});

test('nhân bản lịch chưa chọn ai → ô để trống, kể cả khi còn chữ gõ dở', () => {
  assert.equal(copiedStaffName({ employee_id: '', employee_search: 'Tra' }), '');
  assert.equal(copiedStaffName({ employee_id: '', employee_search: '' }), '');
});
