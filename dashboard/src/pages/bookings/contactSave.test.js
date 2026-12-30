import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactSave, savedPayload } from './contactSave.js';

const linked = {
  id: 'b1', service_id: 's1', branch_id: 'br', booking_date: '2026-12-01', start_time: '15:20:00', end_time: '16:20:00',
  employee_id: 'e1', notes: 'cũ', customer_id: 'c1', temporary_name: null,
  customers: { id: 'c1', name: 'Chị Thúy', phone: '0913513846', email: 't@x.vn', habits: 'Thích nước ấm' }
};
const walkIn = { ...linked, customer_id: null, customers: null, temporary_name: 'Khách 3' };

test('lưu ghi chú: chỉ gửi ghi chú, không bao giờ kèm giờ / nhân viên (màn cũ không ghi đè lần sửa mới)', () => {
  const r = contactSave(linked, { notes: 'mới' });
  assert.deepEqual(r.payload, { notes: 'mới' });
  assert.equal(r.toast, 'Đã lưu ghi chú');
});

test('ghi chú không đổi → không lưu', () => {
  assert.equal(contactSave(linked, { notes: 'cũ' }), null);
});

test('đổi tên khách quen → tên riêng của lịch, vẫn gắn khách, hồ sơ giữ nguyên (chủ 30/12)', () => {
  const r = contactSave(linked, { name: 'Chị Thúy Vy' });
  assert.equal(r.payload.customer_id, 'c1');
  assert.equal(r.payload.temporary_name, 'Chị Thúy Vy');
  assert.equal(r.payload.customer_update, undefined);
  assert.match(r.toast, /Chị Thúy Vy/);
  assert.equal(contactSave(linked, { name: ' Chị  Thúy   Vy ' }).payload.temporary_name, 'Chị Thúy Vy');
  // gõ lại đúng tên hồ sơ → bỏ tên riêng
  const back = contactSave({ ...linked, temporary_name: 'Chị Thúy Vy' }, { name: linked.customers.name });
  assert.deepEqual([back.payload.customer_id, back.payload.temporary_name], ['c1', null]);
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

test('cả nhóm (G1): gửi scope group; đổi tên khách đặt = tên của các lịch trong nhóm (chủ 30/12)', () => {
  const r = contactSave(linked, { name: 'Chị Thúy Vy' }, { inGroup: true, group: true });
  assert.equal(r.payload.scope, 'group');
  assert.deepEqual([r.payload.customer_id, r.payload.temporary_name, r.payload.customer_update], ['c1', 'Chị Thúy Vy', undefined]);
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
  const p = savedPayload(nested);
  assert.equal(p.service_id, 's1');
  assert.equal(p.branch_id, 'br');
  assert.equal('employee_id' in p, false); // chỉ gửi nhân viên khi vừa đổi
});

test('đổi tên / khách đặt: không gửi giờ, dịch vụ, nhân viên hay ghi chú', () => {
  const other = { id: 'c2', name: 'Chị Lan' };
  for (const change of [{ name: 'Mới' }, { customer: other }, { walkIn: true }]) {
    const keys = Object.keys(contactSave(linked, change, { inGroup: true, group: true }).payload);
    assert.deepEqual(keys.filter(k => !['customer_id', 'temporary_name', 'customer_update', 'scope'].includes(k)), [], JSON.stringify(change));
  }
});

test('tên gõ kèm số điện thoại không bao giờ đổi hồ sơ khách, cả nhóm cũng vậy; lịch chưa gắn khách thì vẫn lưu', () => {
  for (const opts of [{}, { group: true, inGroup: true }]) assert.equal(contactSave(linked, { name: '852 Chị Thúy', digits: true }, opts), null);
  assert.equal(contactSave(walkIn, { name: '852 Hoa', digits: true }).payload.temporary_name, '852 Hoa');
});
test('lịch gắn hồ sơ chung "Khách lạ": đặt tên riêng cho lịch, không đổi hồ sơ chung', () => {
  const r = contactSave({ ...linked, customers: { id: 'c1', name: 'Khách Lạ' } }, { name: 'Hoa' });
  assert.deepEqual([r.payload.temporary_name, r.payload.customer_update], ['Hoa', undefined]);
});
