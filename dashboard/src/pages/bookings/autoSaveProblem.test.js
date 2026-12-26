import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSaveProblem } from './autoSaveProblem.js';

test('quá giờ → nói rõ là chưa chắc; lỗi khác → chưa lưu được', () => {
  assert.equal(autoSaveProblem({ slow: true, message: 'timeout' }, { notes: 'x' }, 'Chị Hoa'), 'Mạng chậm, chưa rõ ghi chú của Chị Hoa đã lưu chưa');
  assert.equal(autoSaveProblem({ message: 'Failed to fetch' }, { name: 'x' }, 'Chị Hoa'), 'Chưa lưu được tên khách của Chị Hoa');
  assert.equal(autoSaveProblem({ status: 500, message: 'Lỗi máy chủ' }, { walkIn: true }, ''), 'Chưa lưu được khách đặt');
});

test('đã rời màn có chữ vừa gõ → thông báo ghi lại chữ đó để gõ lại', () => {
  assert.equal(autoSaveProblem({ message: 'x' }, { notes: 'kiêng dầu' }, 'Bé Na', { lost: true }), 'Chưa lưu được ghi chú của Bé Na: “kiêng dầu”');
  assert.equal(autoSaveProblem({ slow: true }, { name: 'Bé Nam' }, 'Bé Na', { lost: true }), 'Mạng chậm, chưa rõ tên khách của Bé Na đã lưu chưa: “Bé Nam”');
  assert.equal(autoSaveProblem({ status: 409, message: 'Đây là lịch giữ chỗ' }, { notes: 'x' }, '', { lost: true }), 'Đây là lịch giữ chỗ: “x”');
  assert.equal(autoSaveProblem({ message: 'x' }, { notes: '' }, 'A', { lost: true }), 'Chưa lưu được ghi chú của A'); // xóa hết: không có chữ để giữ
  assert.equal(autoSaveProblem({ message: 'x' }, { walkIn: true }, 'A', { lost: true }), 'Chưa lưu được khách đặt của A');
});

test('máy chủ từ chối bằng tiếng Việt → giữ lời của máy chủ', () => {
  assert.equal(autoSaveProblem({ status: 409, message: 'Đây là lịch giữ chỗ tạm thời' }, { notes: 'x' }, 'A'), 'Đây là lịch giữ chỗ tạm thời');
});
