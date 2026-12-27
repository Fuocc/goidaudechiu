import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteToSend } from './noteEdit.js';

test('chạm vào ô rồi rời đi mà không gõ → không bao giờ lưu, dù ô đang hiện gì', () => {
  for (const shown of ['', 'cũ', 'khác hẳn']) {
    assert.equal(noteToSend({ typed: null, shown, saved: 'Dị ứng tinh dầu' }), null, shown);
  }
});

test('đã gõ → lưu đúng chữ đã gõ, kể cả xóa hết', () => {
  assert.equal(noteToSend({ typed: 'mới', shown: 'mới', saved: 'cũ' }), 'mới');
  assert.equal(noteToSend({ typed: '', shown: '', saved: 'cũ' }), '');
  assert.equal(noteToSend({ typed: 'cũ', shown: 'cũ', saved: 'cũ' }), null); // gõ rồi trả lại như cũ
});

test('màn vừa nạp lại, chữ trong ô không còn là chữ đã gõ → không lưu', () => {
  assert.equal(noteToSend({ typed: 'mới', shown: '', saved: 'cũ' }), null);
});

test('ghi chú trước còn đang gửi → so với bản đang gửi', () => {
  assert.equal(noteToSend({ typed: 'A', shown: 'A', saved: '', sending: 'A' }), null);
  assert.equal(noteToSend({ typed: '', shown: '', saved: '', sending: 'A' }), '');
});

test('cả nhóm vừa bị từ chối vì khách khác có ghi chú mới → chỉ rời ô thì không lưu, phải sửa tiếp', () => {
  assert.equal(noteToSend({ typed: 'A', shown: 'A', saved: '', held: true }), null);
  assert.equal(noteToSend({ typed: 'A', shown: 'A', saved: '', held: false }), 'A');
});
