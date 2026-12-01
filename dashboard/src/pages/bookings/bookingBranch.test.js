import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formWithViewBranch } from './bookingBranch.js';

test('form mở trước khi tải chi nhánh (rỗng) → nhận chi nhánh đang xem, giữ các ô khác', () => {
  const form = { branch_id: '', employee_id: '', employee_search: '', booking_date: '2026-11-30' };
  assert.deepEqual(formWithViewBranch(form, 'cn1'), { ...form, branch_id: 'cn1' });
});

test('đổi sang chi nhánh khác → bỏ nhân viên đã chọn của chi nhánh cũ', () => {
  const form = { branch_id: 'cn1', employee_id: 'e1', employee_search: 'Trang', notes: 'x' };
  assert.deepEqual(formWithViewBranch(form, 'cn2'),
    { branch_id: 'cn2', employee_id: '', employee_search: '', notes: 'x' });
});

test('cùng chi nhánh → giữ nguyên form (cả nhân viên kéo-tạo sẵn)', () => {
  const form = { branch_id: 'cn1', employee_id: 'e1', employee_search: 'Trang' };
  assert.equal(formWithViewBranch(form, 'cn1'), form);
});

test('chưa có chi nhánh đang xem → giữ nguyên form', () => {
  const form = { branch_id: '', employee_id: '' };
  assert.equal(formWithViewBranch(form, ''), form);
});
