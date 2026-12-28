const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchesSearch, phoneDigits, searchInDb, spacedPattern } = require('./customerSearch');

const MAI = { id: 'a1', name: 'Mai Thử', phone: '0955 717 733' }, BA = { id: 'a2', name: 'Ba Thử', phone: '0955.717.799' }, TAM = { id: 'a3', name: 'Tám 5717', phone: null };

test('chữ nào là số điện thoại', () => {
  for (const [text, want] of [['5717', '5717'], ['0955 717 733', '0955717733'], ['+84 955.717', '84955717'], ['12', ''], ['Lan 5717', ''], ['', ''], [null, '']]) assert.equal(phoneDigits(text), want, text);
});
test('mẫu tìm: khớp qua dấu cách, dấu chấm, không khớp số khác', () => {
  const hit = (phone, digits) => new RegExp(spacedPattern(digits)).test(phone);
  assert.deepEqual([hit('0955 717 733', '5717'), hit('0955.717.733', '955717733'), hit('0955717733', '5717'), hit('0955 817 733', '5717')], [true, true, true, false]);
});
test('cách cũ (chưa có hàm SQL): số có dấu cách tìm bằng vài số hay cả số; tên và chữ khác như trước', () => {
  const ids = q => [MAI, BA, TAM].filter(c => matchesSearch(c, q)).map(c => c.id).join();
  assert.deepEqual([ids('5717'), ids('0955717733'), ids('717 73'), ids('mai thu'), ids('Lan')], ['a1,a2,a3', 'a1', 'a1', 'a1', '']);
});

const db = ({ rpc = [], rows = [], rpcError, error }) => {
  const asked = [];
  const q = { select: () => q, filter: (...a) => { asked.push(a); return q; }, order: () => q, limit: async () => ({ data: error ? null : rows, error }) };
  return { asked, from: () => q, rpc: async () => ({ data: rpcError ? null : rpc, error: rpcError }) };
};
test('trong DB: thêm khách có số lưu kèm dấu cách, không lặp; tìm tên thì chỉ như cũ', async () => {
  const one = db({ rpc: [TAM], rows: [MAI, TAM] });
  assert.deepEqual(await searchInDb(one, '5717', 20), { rows: [TAM, MAI], limited: false });
  assert.deepEqual(one.asked, [['phone', 'match', '5[^0-9]*7[^0-9]*1[^0-9]*7']]);
  const two = db({ rpc: [MAI], rows: [BA] });
  assert.deepEqual(await searchInDb(two, 'Mai', 20), { rows: [MAI], limited: false });
  assert.equal(two.asked.length, 0);
});
test('trong DB: đủ số dòng tối đa ở lần nào cũng là "còn nữa"; tìm thêm lỗi thì trả như cũ và báo là chưa đủ; chưa có hàm SQL thì null', async () => {
  assert.deepEqual(await searchInDb(db({ rpc: [MAI, BA], rows: [TAM] }), '5717', 2), { rows: [MAI, BA], limited: true });
  assert.equal((await searchInDb(db({ rpc: [MAI], rows: [BA, TAM] }), '5717', 2)).limited, true);
  assert.deepEqual(await searchInDb(db({ rpc: [MAI], error: { message: 'x' } }), '5717', 20), { rows: [MAI], limited: true });
  assert.equal(await searchInDb(db({ rpcError: { message: 'x' } }), '5717', 20), null);
});
