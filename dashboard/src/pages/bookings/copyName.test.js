import test from 'node:test';
import assert from 'node:assert/strict';
import { copyName } from './copyName.js';

const online = { temporary_name: 'TEST · Người lạ', customers: { id: 'c1', name: 'TEST · Lan' } };

test('nhân bản lịch khách đặt online: dùng tên hồ sơ, không đưa tên khách gõ vào hồ sơ', () => {
  assert.equal(copyName(online, { customer_id: 'c1', customer_name: 'TEST · Người lạ' }), 'TEST · Lan');
});

test('nhân viên đã sửa tên, đổi khách, khách không có hồ sơ, hoặc lịch thường: giữ tên trong form', () => {
  assert.equal(copyName(online, { customer_id: 'c1', customer_name: 'TEST · Lan Anh' }), 'TEST · Lan Anh');
  assert.equal(copyName(online, { customer_id: 'c2', customer_name: 'TEST · Người lạ' }), 'TEST · Người lạ');
  assert.equal(copyName({ temporary_name: 'TEST · Vãng lai', customers: null }, { customer_id: '', customer_name: 'TEST · Vãng lai' }), 'TEST · Vãng lai');
  assert.equal(copyName({ customers: { id: 'c1', name: 'TEST · Lan' } }, { customer_id: 'c1', customer_name: 'TEST · Lan' }), 'TEST · Lan');
});
