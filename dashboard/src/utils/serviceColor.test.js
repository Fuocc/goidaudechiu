import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serviceColor } from './serviceColor.js';

// Màu chấm dịch vụ theo nhóm (Figma "Dev notes · Service category colours")
test('mỗi nhóm có màu riêng', () => {
  assert.equal(serviceColor({ name: 'Ý vội vàng', category: 'Gội Đầu' }), '#F7CC87');
  assert.equal(serviceColor({ name: 'Ý vỗ nhẹ', category: 'Massage' }), '#C587F7');
  assert.equal(serviceColor({ name: 'Combo 1', category: 'Combo' }), '#87A7F7');
  assert.equal(serviceColor({ name: 'Đắp mặt nạ', category: 'Dịch vụ thêm' }), '#EA7B7B');
});

test('nhóm trống hoặc lạ → màu Khác', () => {
  assert.equal(serviceColor({ name: 'A', category: '' }), '#51E2BE');
  assert.equal(serviceColor({ name: 'A' }), '#51E2BE');
  assert.equal(serviceColor({ name: 'A', category: '4 Tay' }), '#51E2BE');
  assert.equal(serviceColor(null), '#51E2BE');
});

test('dịch vụ Giữ chỗ luôn xám, dù nhóm là gì', () => {
  assert.equal(serviceColor({ name: 'Giữ chỗ', category: 'Massage' }), '#D6D3D1');
  assert.equal(serviceColor({ name: 'Giữ chỗ' }), '#D6D3D1');
});

test('không dùng màu cũ services.color', () => {
  assert.equal(serviceColor({ name: 'A', category: 'Massage', color: '#EDF4EB' }), '#C587F7');
});

test('so tên nhóm không phân biệt hoa thường và khoảng trắng thừa', () => {
  assert.equal(serviceColor({ name: 'A', category: ' gội đầu ' }), '#F7CC87');
});
