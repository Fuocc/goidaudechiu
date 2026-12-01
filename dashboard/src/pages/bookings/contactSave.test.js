import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactSave } from './contactSave.js';

const linked = {
  id: 'b1', service_id: 's1', branch_id: 'br', booking_date: '2026-12-01', start_time: '15:20:00', end_time: '16:20:00',
  employee_id: 'e1', notes: 'cũ', customer_id: 'c1', temporary_name: null,
  customers: { id: 'c1', name: 'Chị Thúy', phone: '0913513846', email: 't@x.vn', habits: 'Thích nước ấm' }
};
const walkIn = { ...linked, customer_id: null, customers: null, temporary_name: 'Khách 3' };

test('lưu ghi chú: chỉ đổi ghi chú, các ô đặt lịch lấy từ lịch đã lưu', () => {
  const r = contactSave(linked, { notes: 'mới' });
  assert.deepEqual(r.payload, {
    service_id: 's1', branch_id: 'br', booking_date: '2026-12-01', start_time: '15:20', end_time: '16:20',
    employee_id: 'e1', notes: 'mới', customer_id: 'c1', temporary_name: null
  });
  assert.equal(r.toast, 'Đã lưu ghi chú');
});

test('ghi chú không đổi → không lưu', () => {
  assert.equal(contactSave(linked, { notes: 'cũ' }), null);
});

test('đổi tên khách quen → đổi hồ sơ khách, thông báo có tên mới', () => {
  const r = contactSave(linked, { name: 'Chị Thúy Vy' });
  assert.equal(r.payload.customer_id, 'c1');
  assert.equal(r.payload.temporary_name, null);
  assert.deepEqual(r.payload.customer_update, { name: 'Chị Thúy Vy', phone: '0913513846', email: 't@x.vn', habits: 'Thích nước ấm' });
  assert.match(r.toast, /Chị Thúy Vy/);
});

test('đổi tên khách lạ → tên riêng của lịch', () => {
  const r = contactSave(walkIn, { name: '  Chị Mai ' });
  assert.equal(r.payload.temporary_name, 'Chị Mai');
  assert.equal(r.payload.customer_id, null);
  assert.equal(r.payload.customer_update, undefined);
  assert.match(r.toast, /Chị Mai/);
});

test('tên rỗng hoặc không đổi → không lưu', () => {
  assert.equal(contactSave(linked, { name: '   ' }), null);
  assert.equal(contactSave(linked, { name: 'Chị Thúy' }), null);
});

test('một khách trong nhóm (E3): gửi scope booking; đổi tên = tên riêng, hồ sơ giữ nguyên (booking-rules)', () => {
  const r = contactSave(linked, { name: 'Bé Na' }, { inGroup: true });
  assert.equal(r.payload.scope, 'booking');
  assert.equal(r.payload.temporary_name, 'Bé Na');
  assert.equal(r.payload.customer_update, undefined);
});

test('cả nhóm (G1): gửi scope group; đổi tên khách đặt = đổi hồ sơ', () => {
  const r = contactSave(linked, { name: 'Chị Thúy Vy' }, { inGroup: true, group: true });
  assert.equal(r.payload.scope, 'group');
  assert.equal(r.payload.customer_update.name, 'Chị Thúy Vy');
  const n = contactSave(linked, { notes: 'mới' }, { inGroup: true, group: true });
  assert.equal(n.payload.scope, 'group');
});

test('chọn khách từ danh sách (S1) → gắn hồ sơ khách đó', () => {
  const r = contactSave(walkIn, { customer: { id: 'c9', name: 'Anh Lộc' } });
  assert.equal(r.payload.customer_id, 'c9');
  assert.equal(r.payload.temporary_name, null);
  assert.match(r.toast, /Anh Lộc/);
  assert.equal(contactSave(linked, { customer: { id: 'c1', name: 'Chị Thúy' } }), null);
});

test('"Không hẹn trước" → khách lạ, giữ tên đang hiện', () => {
  const r = contactSave(linked, { walkIn: true });
  assert.equal(r.payload.customer_id, null);
  assert.equal(r.payload.temporary_name, 'Chị Thúy');
  assert.equal(contactSave(walkIn, { walkIn: true }), null);
});

test('lịch đọc từ API dạng lồng (services / branches / employees)', () => {
  const nested = { ...linked, service_id: undefined, branch_id: undefined, employee_id: undefined, services: { id: 's1' }, branches: { id: 'br' }, employees: { id: 'e1' } };
  const r = contactSave(nested, { notes: 'x' });
  assert.equal(r.payload.service_id, 's1');
  assert.equal(r.payload.branch_id, 'br');
  assert.equal(r.payload.employee_id, 'e1');
});
