const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchesSearch, phoneDigits, rankByName, searchInDb, spacedPattern, wordPattern } = require('./customerSearch');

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

const C = (...names) => names.map(name => ({ id: name, name }));
const names = rows => rows.map(c => c.name);
test('thứ tự tìm tên (chủ 1/1): đúng tên, có từ đó đúng dấu, có từ đó khác dấu, rồi phần còn lại như cũ', () => {
  const rows = C('Chị Huyền', 'Chị Duyên', 'Chị Nguyên', 'Chị Yên', 'Yến Nhi', 'Nguyễn Thị Yến', 'Chị Yến', 'Anh Uyên', 'yến');
  assert.deepEqual(names(rankByName(rows, 'Yến')), ['Chị Yến', 'yến', 'Yến Nhi', 'Nguyễn Thị Yến', 'Chị Yên', 'Chị Huyền', 'Chị Duyên', 'Chị Nguyên', 'Anh Uyên']);
  assert.deepEqual(names(rankByName(rows, 'Chị Yến')).slice(0, 4), ['Chị Yến', 'yến', 'Yến Nhi', 'Nguyễn Thị Yến']);
  assert.deepEqual(names(rankByName(C('Chị Huyền', 'Chị Yến', 'Yen'), 'yen')), ['Yen', 'Chị Yến', 'Chị Huyền'], 'gõ không dấu');
  assert.deepEqual(names(rankByName(C('Chị Huyền', 'Chị Yến'.normalize('NFD')), 'Yến')).map(n => n.normalize('NFC')), ['Chị Yến', 'Chị Huyền'], 'dấu lưu rời');
  assert.deepEqual(names(rankByName(C('Anh Tuấn', 'Khánh', 'Chị Ngọc Anh', 'Chị Anh'), 'Anh')), ['Chị Anh', 'Chị Ngọc Anh', 'Anh Tuấn', 'Khánh'], '"Anh" đứng đầu là cách gọi, không phải tên');
  assert.deepEqual(names(rankByName(C('Chị Dao', 'Chị Đào'), 'Đào')), ['Chị Đào', 'Chị Dao']);
});
test('tìm số điện thoại hay chữ không có từ nào: thứ tự như cũ', () => {
  for (const q of ['5717', '0955 717 733', '.', '(']) assert.deepEqual(rankByName([TAM, MAI, BA], q), [TAM, MAI, BA], q);
});
test('mẫu tìm cả từ trong DB: mọi cách bỏ dấu, không khớp giữa từ, ký tự lạ không thành mẫu', () => {
  const hit = (name, q) => new RegExp(wordPattern(q), 'i').test(name);
  for (const [name, q, want] of [['Chị Yến', 'Yến', true], ['Chị Yên', 'Yến', true], ['YEN NHI', 'yến', true], ['Chị Huyền', 'Yến', false], ['Chị Nguyên', 'Yến', false], ['Yếnn', 'Yến', false], ['Chị Yến (Q1)', 'yen', true],
    ['Chị Đào', 'dao', true], ['Nguyễn Thị  Yến', 'thi yen', true], ['Chị Ngọc Anh', 'Anh', true], ['Anh Tuấn', 'Anh', false], ['Anh', 'Anh', true], ['Chị Axb', 'a.b', false]]) assert.equal(hit(name, q), want, `${name} / ${q}`);
  assert.deepEqual([wordPattern('5717'), wordPattern('...')], ['', '']);
});
test('trong DB: hàm cũ trả đủ 20 dòng mà chưa có Yến → tìm thêm cả từ, Yến lên đầu; chưa đầy thì không hỏi thêm', async () => {
  const many = C(...Array.from({ length: 20 }, (_, i) => `Chị Huyền ${i}`)), full = db({ rpc: many, rows: C('Chị Yến Nhi', 'Chị Yến') });
  const found = await searchInDb(full, 'Yến', 20);
  assert.deepEqual([names(found.rows).slice(0, 3), found.rows.length, found.limited], [['Chị Yến', 'Chị Yến Nhi', 'Chị Huyền 0'], 20, true]);
  assert.deepEqual(full.asked, [['name', 'imatch', wordPattern('Yến')]]);
  const few = db({ rpc: C('Chị Huyền', 'Chị Yến') });
  assert.deepEqual(names((await searchInDb(few, 'Yến', 20)).rows), ['Chị Yến', 'Chị Huyền']);
  assert.equal(few.asked.length, 0);
  const broken = await searchInDb(db({ rpc: many, error: { message: 'x' } }), 'Yến', 20);
  assert.deepEqual([broken.rows, broken.limited], [many, true], 'tìm thêm lỗi thì như cũ');
});
