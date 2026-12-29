// "+ Khách mới" dưới dòng khách trong Chỉnh lịch phải mở form "Thêm khách hàng mới" với tên và số đã gõ (chủ 29/12)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formStart } from './customerForm.js';
import { newGuest, offersNew, phoneInName } from './phoneMatch.js';

// Tên và số bịa
const start = text => formStart(newGuest(phoneInName(text)));

test('số đã gõ vào ô điện thoại, phần còn lại vào ô tên; vài số cũng vậy', () => {
  for (const [text, name, phone] of [
    ['1712', '', '1712'], ['Hoa 1712', 'Hoa', '1712'], ['1712 - c Dương Liên', 'c Dương Liên', '1712'], ['Hoa sđt 386', 'Hoa', '386'],
    ['0900171245', '', '0900171245'], ['Hoa 0900 171 245', 'Hoa', '0900171245'], ['Hoa +84900171245', 'Hoa', '+84900171245']
  ]) assert.deepEqual(start(text), { name, phone }, text);
});
test('"Khách lạ" không phải tên của khách mới', () => {
  assert.deepEqual(start('khách  Lạ 1712'), { name: '', phone: '1712' });
});
// Lịch chưa có tên khách thì ô tên hiện "Khách": gõ số vào sau nó không được tạo ra khách tên "Khách"
test('chữ "Khách" của lịch chưa có tên cũng không phải tên', () => {
  assert.deepEqual(start('Khách 0911222333'), { name: '', phone: '0911222333' });
  assert.deepEqual(start('Khách Một 0911222333'), { name: 'Khách Một', phone: '0911222333' });
});
test('chữ từ màn Chọn khách hàng vẫn được đọc như trước', () => {
  assert.deepEqual(formStart('0911 222 333'), { name: '', phone: '0911 222 333' });
  assert.deepEqual(formStart('Lan 0968111222'), { name: 'Lan', phone: '0968111222' });
  assert.deepEqual(formStart('Lan'), { name: 'Lan', phone: '' });
});

// Chạy đúng đoạn code của màn Chỉnh lịch
function tapNew(offer) {
  const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
  const body = jsx.split('const chooseCustomer = ')[1].split('\n  };')[0];
  const s = { form: null, linked: [], closed: 0, left: 0, refused: new Set() };
  const own = { offer, newGuest, linkTo: c => s.linked.push(c.name), refused: { current: s.refused }, closeOffer: () => { s.closed++; }, setNewCust: v => { s.form = v; }, nameRef: { current: { blur: () => { s.left++; } } } };
  const run = new Function(...Object.keys(own), `return ${body}\n  };`)(...Object.values(own));
  return { s, run };
}
test('bấm "Khách mới": form mở ngay với tên và số, danh sách đóng, chữ đã gõ vẫn được lưu', () => {
  const typed = phoneInName('Hoa 1712'), { s, run } = tapNew({ digits: '1712', typed, rows: [] });
  run(null);
  assert.deepEqual([s.form?.open, s.form && formStart(s.form.query)], [true, { name: 'Hoa', phone: '1712' }]);
  assert.deepEqual([s.closed, s.left, s.refused.has('1712'), s.linked], [1, 1, true, []]);
});
test('bấm một khách trong danh sách: gắn khách đó, không mở form', () => {
  const { s, run } = tapNew({ digits: '1712', typed: phoneInName('Hoa 1712'), rows: [] });
  run({ name: 'Lan' });
  assert.deepEqual([s.linked, s.form], [['Lan'], null]);
});
test('danh sách nào cũng mang theo chữ đã gõ: đang gõ, đã rời ô, sau "Tìm lại", và khi mạng lỗi', () => {
  const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
  assert.match(jsx, /const offerOf = \(c, typed\) => \(\{ rows: \[\], \.\.\.c, typed, digits: typed\.digits,/);
  assert.deepEqual([...jsx.matchAll(/offerOf\((\w+), (\w+)\)/g)].map(m => m[2]), ['typedPhone', 'typed', 'typed']);
  assert.match(jsx, /const lostOf = typed => \(\{ digits: typed\.digits, typed,/);
});

// Khách tới quán, nhân viên hỏi số rồi gõ: số chưa có ai cũng phải tạo được khách, không để số nằm trong tên (pm 29/12)
test('đủ cả số mà chưa ai có: vẫn có dòng "+ Khách mới"; vài số thì không', () => {
  const none = { kind: 'none' };
  for (const digits of ['0911222333', '+84911222333', '84911222333', '+821012345678']) assert.equal(offersNew(none, digits), true, digits);
  for (const digits of ['1712', '091122', '09112223', '091122233344']) assert.equal(offersNew(none, digits), false, digits);
  for (const c of [{ kind: 'pick', customer: {} }, { kind: 'ask', rows: [] }, { kind: 'lost' }]) assert.equal(offersNew(c, '0911222333'), false, c.kind);
});
test('Chỉnh lịch: dòng đó hiện khi đang gõ, sau khi rời ô và sau "Tìm lại"; lịch đã có khách, hoặc đã trả lời số đó, thì không', () => {
  const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
  const code = jsx.split('const offers = ')[1].split(';\n')[0];
  const offers = (c, digits, { said = [], who = null } = {}) => new Function('refused', 'customerOf', 'contactNow', 'offersNew', `return ${code}`)({ current: new Set(said) }, () => who, {}, offersNew)(c, { digits });
  assert.equal(offers({ kind: 'none' }, '0911222333'), true);
  assert.equal(offers({ kind: 'none' }, '0911222333', { said: ['0911222333'] }), false);
  assert.equal(offers({ kind: 'none' }, '0911222333', { who: { name: 'Lan' } }), false);
  assert.equal(offers({ kind: 'ask' }, '1712'), true);
  assert.equal(offers({ kind: 'pick' }, '1712'), false);
  assert.equal(jsx.match(/offers\((hit|c), (typedPhone|typed)\) \? offerOf|if \(offers\(c, typed\)\) setChoices\(offerOf/g).length, 3);
});
