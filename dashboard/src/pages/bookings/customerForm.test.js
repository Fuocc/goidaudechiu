import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchStart, carryName, customerPayload, formError, isTyped, phoneQuery, samePhone, savedPhone, splitCode, splitSearch } from './customerForm.js';

const F = (o = {}) => ({ name: 'Chị Linda', code: '84', phone: '0968683368', email: '', note: '', ...o });

test('ô tìm của S1 điền sẵn vào form: tên vào tên, số vào điện thoại', () => {
  assert.deepEqual(splitSearch(' Chị Linda '), { name: 'Chị Linda', phone: '' });
  assert.deepEqual(splitSearch('0968 683 368'), { name: '', phone: '0968 683 368' });
  assert.deepEqual(splitSearch('+84968683368'), { name: '', phone: '+84968683368' });
  assert.deepEqual(splitSearch('Lan 2'), { name: 'Lan 2', phone: '' });
  assert.deepEqual(splitSearch(''), { name: '', phone: '' });
  assert.deepEqual(splitSearch(undefined), { name: '', phone: '' });
});

test('số Việt Nam gõ kiểu nào cũng lưu như lịch đặt trên web (0…)', () => {
  for (const p of ['0968683368', '968683368', '+84 968 683 368', '84968683368', '0084968683368', '096.868.3368', '(096) 868-3368']) {
    assert.equal(savedPhone('84', p), '0968683368', p);
  }
});

test('số sai → null: quá ngắn, quá dài, số bàn, có chữ, trống', () => {
  for (const p of ['12345', '09686833689', '0212345678', '0968abc368', '', '   ']) assert.equal(savedPhone('84', p), null, p);
});

test('số nước khác lưu kèm mã; dán số có mã khác thì theo mã đó', () => {
  assert.equal(savedPhone('82', '010 1234 5678'), '+821012345678');
  assert.equal(savedPhone('84', '+82 10 1234 5678'), '+821012345678');
  assert.equal(savedPhone('82', '+84968683368'), '0968683368');
  assert.equal(savedPhone('65', '123'), null);
});

test('tách mã quốc gia khỏi số vừa dán: mã dài thắng, mã lạ thì để nguyên', () => {
  assert.deepEqual(splitCode('+82 10 1234 5678'), { code: '82', rest: '1012345678' });
  assert.deepEqual(splitCode('00886912345678'), { code: '886', rest: '912345678' });
  assert.equal(splitCode('0968683368'), null);
  assert.equal(splitCode('+999123456'), null);
});

test('kiểm tra form: báo đúng ô đầu tiên còn thiếu hoặc sai', () => {
  assert.equal(formError(F()), null);
  assert.deepEqual(formError(F({ name: '  ' })), { field: 'name', text: 'Nhập họ tên khách' });
  assert.deepEqual(formError(F({ phone: ' ' })), { field: 'phone', text: 'Nhập số điện thoại' });
  assert.deepEqual(formError(F({ phone: '123' })), { field: 'phone', text: 'Số điện thoại chưa đúng' });
  assert.deepEqual(formError(F({ email: 'linda' })), { field: 'email', text: 'Email chưa đúng' });
  assert.equal(formError(F({ email: ' linda@mail.com ' })), null);
});

test('dữ liệu gửi đi: tên chuẩn hóa như trang Khách hàng, ô trống thành null', () => {
  assert.deepEqual(customerPayload(F({ name: ' c linda ', phone: '+84 968 683 368' })),
    { name: 'Chị Linda', phone: '0968683368', email: null, habits: null });
  assert.deepEqual(customerPayload(F({ email: ' a@b.co ', note: ' nhẹ tay ' })).email, 'a@b.co');
  assert.equal(customerPayload(F({ note: ' nhẹ tay ' })).habits, 'nhẹ tay');
});

test('chỉ hỏi trước khi thoát nếu đã gõ gì khác lúc mở; chữ điền sẵn từ ô tìm không tính', () => {
  const start = F({ name: '', phone: '0378 999 111' });
  assert.equal(isTyped(start, { ...start }), false);
  assert.equal(isTyped(start, { ...start, name: '  ' }), false);
  assert.equal(isTyped(start, { ...start, name: 'Linda' }), true);
  assert.equal(isTyped(start, { ...start, code: '82' }), true);
  assert.equal(isTyped(start, { ...start, note: 'nhẹ tay' }), true);
});

// ---- Tester 25/12 ----
test('mã nước ngoài danh sách 12 mã: nhận đúng mã đã gõ và lưu được', () => {
  assert.deepEqual(splitCode('+7 912 345 67 89'), { code: '7', rest: '9123456789' });
  assert.deepEqual(splitCode('+91 98765 43210'), { code: '91', rest: '9876543210' });
  assert.deepEqual(splitCode('+852 5123 4567'), { code: '852', rest: '51234567' });
  assert.deepEqual(splitCode('+60 12 345 6789'), { code: '60', rest: '123456789' });
  assert.equal(savedPhone('84', '+852 5123 4567'), '+85251234567');
  assert.equal(savedPhone('852', '51234567'), '+85251234567');
});

test('gõ lặp mã nước đang chọn mà quên dấu +: không nhân đôi mã', () => {
  assert.equal(savedPhone('82', '82 10 1234 5678'), '+821012345678');
  assert.equal(savedPhone('1', '1 415 555 2671'), '+14155552671');
  assert.equal(savedPhone('91', '91 98765 43210'), '+919876543210');
});

test('số trong nước tình cờ bắt đầu bằng mã nước thì giữ nguyên', () => {
  assert.equal(savedPhone('65', '6512 3456'), '+6565123456');
  assert.equal(savedPhone('91', '91234 56789'), '+919123456789');
  assert.equal(savedPhone('7', '701 234 5678'), '+77012345678');
});

test('ô tìm có cả tên và số → tách ra hai ô; số ngắn trong tên thì không', () => {
  assert.deepEqual(splitSearch('Lan 0968111222'), { name: 'Lan', phone: '0968111222' });
  assert.deepEqual(splitSearch('Chị Lan +84 968 111 222'), { name: 'Chị Lan', phone: '+84 968 111 222' });
  assert.deepEqual(splitSearch('0968 111 222 Lan'), { name: 'Lan', phone: '0968 111 222' });
  assert.deepEqual(splitSearch('Lan CN 2'), { name: 'Lan CN 2', phone: '' });
});

test('khách lạ đã có tên riêng → mang tên đó sang form; hồ sơ khách khác hoặc "Khách lạ" thì không', () => {
  assert.equal(carryName('Mia', { shownName: 'Mia', ownName: 'Mia' }), 'Mia');
  assert.equal(carryName('Chị Mia', { shownName: 'Chị Mia', ownName: null }), '');
  assert.equal(carryName('Khách lạ', { shownName: 'Khách lạ', ownName: 'Khách lạ' }), '');
  assert.equal(carryName('Linda', { shownName: 'Chị Mia', ownName: null }), 'Linda');
});

test('dò khách trùng số: tìm theo đuôi số, so sánh không phụ thuộc cách ghi', () => {
  assert.equal(phoneQuery('0968683368'), '968683368');
  assert.equal(phoneQuery('+821012345678'), '12345678');
  assert.equal(samePhone('+84 968 683 368', '0968683368'), true);
  assert.equal(samePhone('968683368', '0968683368'), true);
  assert.equal(samePhone('+82 10-1234-5678', '+821012345678'), true);
  assert.equal(samePhone('0968683369', '0968683368'), false);
  assert.equal(samePhone(null, '0968683368'), false);
});

test('lịch có tên riêng mà vẫn gắn khách: tìm bằng tên hồ sơ; tạo khách mới thì mang tên riêng (30/12)', () => {
  assert.equal(searchStart({ shownName: 'Bạn chị Hai', savedName: 'Chị Huỳnh' }), 'Chị Huỳnh');
  assert.equal(searchStart({ shownName: 'Chị Mia' }), 'Chị Mia');
  assert.equal(searchStart({ shownName: 'Khách' }), '');
  const at = { shownName: 'Bạn chị Hai', ownName: 'Bạn chị Hai', savedName: 'Chị Huỳnh' };
  assert.equal(carryName('Chị Huỳnh', at), 'Bạn chị Hai');
  assert.equal(carryName('Linda', at), 'Linda');
});
