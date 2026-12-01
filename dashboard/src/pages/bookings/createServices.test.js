import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNewServices, newBookingMinutes } from './createServices.js';

const menu = [
  { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 'y1', name: 'Ý vội vàng', duration_minutes: 30, price: 89000 },
  { id: 'y2', name: 'Ý dễ chịu', duration_minutes: 60, price: 199000 },
];
const byId = id => menu.find(s => s.id === id);

test('chọn 2 dịch vụ khi tạo lịch → giữ thứ tự, dịch vụ đầu = service_id, giờ kết thúc = bắt đầu + tổng', () => {
  assert.deepEqual(pickNewServices(['y2', 'y1'], byId, '14:00'), {
    service_ids: ['y2', 'y1'], service_id: 'y2', service_search: 'Ý dễ chịu, Ý vội vàng', end_time: '15:30'
  });
});

test('bỏ chọn hết → về trống (lưu sẽ dùng Giữ chỗ như trước)', () => {
  assert.deepEqual(pickNewServices([], byId, '14:00'), { service_ids: [], service_id: '', service_search: '', end_time: '' });
});

test('đổi giờ bắt đầu → thời lượng là tổng các dịch vụ đã chọn; chưa chọn danh sách → dịch vụ đang chọn', () => {
  assert.equal(newBookingMinutes({ service_ids: ['y1', 'y2'] }, byId, byId('y1')), 90);
  assert.equal(newBookingMinutes({}, byId, byId('y2')), 60);
  assert.equal(newBookingMinutes({}, byId, null), 0);
});
