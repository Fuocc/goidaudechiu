import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { choose, digitsIn, findGuests, hasDigits, lookUp, nameFit, newPhone, phoneInName, phoneParts } from './phoneMatch.js';

// Tên và số bịa
const c = (id, name, phone) => ({ id, name, phone });
const LIEU = c(1, 'Chị Dương Liên', '0900 171 245'), HOA = c(2, 'Hoa', '0900171299'), LAN = c(3, 'Chị Lan', '0900 512 386'), LAN2 = c(4, 'Lan', '0900.386.704'), WALK = c(9, 'Khách  Lạ', '0900386386');
const kind = (typed, rows, more) => { const r = choose(typed, { rows, more }); return r.kind === 'pick' ? r.customer.id : r.kind === 'ask' ? `${r.why}:${r.rows.map(x => x.id)}` : 'none'; };

test('đọc số trong tên: đầu hoặc cuối, cách ra, có gạch, có "sđt"', () => {
  const f = t => { const r = phoneInName(t); return r && [r.digits, r.name, t.slice(r.start, r.end)]; };
  for (const [t, want] of [
    ['1712 - c Dương Liên', ['1712', 'c Dương Liên', '1712']], ['c Dương Liên 386', ['386', 'c Dương Liên', '386']], ['1712-c Lan', ['1712', 'c Lan', '1712']], ['Lan-1712', ['1712', 'Lan', '1712']],
    ['0900 171 245 Lan', ['0900171245', 'Lan', '0900 171 245']], ['Lan 0900.171.245', ['0900171245', 'Lan', '0900.171.245']], ['+84 900 171 245 Lan', ['+84900171245', 'Lan', '+84 900 171 245']],
    ['Lan 09 00 17 12 45', ['0900171245', 'Lan', '09 00 17 12 45']], ['Lan 171 245', ['171245', 'Lan', '171 245']], ['Lan sđt 386', ['386', 'Lan', '386']], ['Lan (386)', ['386', 'Lan', '386']],
    ['a Phong 386', ['386', 'a Phong', '386']], ['c Dương 386', ['386', 'c Dương', '386']], ['Lan 12 386', ['386', 'Lan', '386']], ['1712', ['1712', '', '1712']], ['Lan, 386', ['386', 'Lan', '386']]
  ]) assert.deepEqual(f(t), want, t);
});
test('không phải số điện thoại', () => {
  for (const t of ['Lan', 'Lan 12', 'Lan 9.30', 'Lan 17/12', 'Lan 9:30', 'Lan 5h', 'Lan 500k', 'Lan 500 k', 'Lan phòng 301', 'Lan đường 386', 'Lan lúc 930', 'Lan 120 khách', '', null]) assert.equal(phoneInName(t), null, String(t));
  assert.equal(phoneInName('Lan phòng 301, 386').digits, '386');
});
test('số nằm ở đâu cũng khớp, theo đúng số đang hiện', () => {
  assert.deepEqual(phoneParts('0900 171 245', '1712'), ['0900 ', '171 2', '45']);
  assert.deepEqual(phoneParts('0900386386', '386'), ['0900386', '386', '']); // đuôi trước
  assert.deepEqual(digitsIn('+84 900 171 245', '0900'), null); // trên màn không có "0900"
  assert.deepEqual(phoneParts('+84 900 171 245', '849'), ['+', '84 9', '00 171 245']);
  assert.deepEqual(phoneParts('+84 900 171 245', '0900171245'), ['+84 ', '900 171 245', '']); // đủ số thì 0 và +84 là một
  assert.deepEqual(phoneParts('0900.171.245', '+84900171245'), ['0', '900.171.245', '']);
  assert.equal(digitsIn('0900 171 246', '0900171245'), null);
  assert.equal(digitsIn(null, '386'), null);
  assert.deepEqual(phoneParts('0900 171 245', '999'), ['0900 171 245', '', '']);
});
test('tên: không kể dấu, hoa thường, C / Chị', () => {
  for (const [a, b, n] of [['c Dương Liên', 'Chị Dương Liên', 2], ['duong lien', 'Chị Dương Liên', 2], ['Liên', 'Dương Liên', 1], ['Dương Liên', 'c Liên', 1], ['', 'Lan', 1], ['chị', 'Lan', 1], ['Hoa', 'Lan', 0],
    ['anh Lan', 'Chị Lan', 0], ['a Lan', 'Lan', 2], ['Lan', 'Lan Anh', 0], ['Lan', 'Phi Lan', 1], ['an', 'Lan', 0], ['Lan', 'Lan (quận 1)', 2], ['Lan', '', 0], ['Đào', 'dao', 2]]) assert.equal(nameFit(a, b), n, `${a} / ${b}`);
});
test('một khách khớp: chọn; tên khác hẳn: hỏi; không ai: khách mới', () => {
  assert.equal(kind({ digits: '1712', name: 'c Dương Liên' }, [LIEU]), 1);
  assert.equal(kind({ digits: '1712', name: '' }, [LIEU]), 1);
  assert.equal(kind({ digits: '1712', name: 'Hoa' }, [LIEU]), 'other:1');
  assert.equal(kind({ digits: '999', name: 'Hoa' }, [LIEU]), 'none');
  assert.equal(kind({ digits: '1712', name: 'Hoa' }, []), 'none');
});
test('nhiều khách khớp: tên quyết định, vẫn còn nhiều thì hỏi, số ở đuôi đứng trước', () => {
  assert.equal(kind({ digits: '1712', name: 'c Dương Liên' }, [HOA, LIEU]), 1);
  assert.equal(kind({ digits: '386', name: 'c Lan' }, [LAN2, LAN]), 'many:3,4');
  assert.equal(kind({ digits: '1712', name: '' }, [HOA, LIEU]), 'many:1,2');
  assert.equal(kind({ digits: '386', name: 'Lan' }, [LAN, c(5, 'Phi Lan', '0900386111')]), 3); // đúng tên hơn phần cuối của tên
  assert.equal(kind({ digits: '1712', name: 'Bảo' }, [HOA, LIEU]), 'many:1,2');
});
test('hồ sơ chung "Khách lạ" không bao giờ khớp', () => {
  assert.equal(kind({ digits: '386', name: '' }, [WALK]), 'none');
  assert.equal(kind({ digits: '386', name: '' }, [WALK, LAN]), 3);
});
test('quá nhiều khách: danh sách ngắn, không đoán', () => {
  const many = Array.from({ length: 8 }, (_, i) => c(20 + i, `Khách ${i}`, `09000386${i}0`));
  const r = choose({ digits: '386', name: '' }, { rows: many });
  assert.deepEqual([r.kind, r.rows.length, r.count, r.more], ['ask', 5, 8, true]);
  assert.equal(kind({ digits: '386', name: 'Hoa' }, many), 'crowd:'); // không ai tên Hoa: nói là có nhiều khách, không lặng lẽ thành khách mới (pm 27/12)
  assert.deepEqual(choose({ digits: '386', name: 'Hoa' }, { rows: many }), { kind: 'ask', why: 'crowd', rows: [], count: 8, more: false });
  assert.equal(kind({ digits: '386', name: 'Hoa' }, [LAN2], true), 'crowd:');
  assert.equal(kind({ digits: '386', name: '' }, [WALK], true), 'crowd:'); // 20 dòng đầu không ai khớp nhưng máy chủ còn nữa
  assert.equal(kind({ digits: '386', name: 'Lan' }, [LAN, ...many], true), 'many:3'); // máy chủ còn khách chưa trả về: hỏi
});
test('tìm: theo số; quá nhiều thì thêm theo tên', async () => {
  const asked = [];
  const search = answers => async (q) => { asked.push(q); return answers[q] || { rows: [], more: false }; };
  await lookUp({ digits: '1712', name: 'c Lan' }, search({ 1712: { rows: [LIEU], more: false } }));
  assert.deepEqual(asked.splice(0), ['1712']);
  const r = await lookUp({ digits: '386', name: 'c Lan' }, search({ 386: { rows: [LAN2], more: true }, Lan: { rows: [LAN, LAN2], more: false } }));
  assert.deepEqual([asked.splice(0), r.rows.map(x => x.id), r.more], [['386', 'Lan'], [4, 3], false]);
  assert.equal((await lookUp({ digits: '386', name: 'chị' }, search({ 386: { rows: [LAN2], more: true } }))).more, true);
  await lookUp({ digits: '+84900171245', name: '' }, search({}));
  assert.deepEqual(asked.splice(0), ['386', '900171245']);
});
test('số mới gõ thêm vào tên đã có số: số cũ không tìm lại, số mới thì có', () => {
  const at = (text, saved) => { const x = newPhone(text, saved); return x && [x.digits, text.slice(x.start, x.end)]; };
  assert.deepEqual([at('852 Hoa mập', '852 Hoa'), at('852 Hoa 1712', '852 Hoa'), at('1712 Hoa', 'Hoa'), at('Hoa', '852 Hoa')], [null, ['1712', '1712'], ['1712', '1712'], null]);
});

// "1712 c Dương Liên" không tìm được, rồi đổi tên thành "Mai": "Tìm lại" cũ mà còn thì bấm vào là lịch của Mai sang Dương Liên (code-review 27/12)
test('Chỉnh lịch: gõ tên mới thì đóng "Tìm lại" / danh sách cũ và bỏ lần tìm đang chạy, trước khi lưu tên đó', () => {
  const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
  const body = name => jsx.split(`const ${name} = `)[1].split('\n  };')[0];
  const commit = body('commitName'), again = body('searchAgain');
  const at = [commit.indexOf('=== shownName'), commit.indexOf('closeOffer()'), commit.indexOf('commitPhone(')];
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], at.join());
  assert.match(jsx, /const closeOffer = \(\) => \{ lookTurn\.current\+\+; setChoices\(null\); \};/);
  assert.ok(again.indexOf('turn !== lookTurn.current') > again.indexOf('await look(') && again.indexOf('turn !== lookTurn.current') < again.indexOf('linkTo('));
});

// Chạy đúng đoạn code của màn Chỉnh lịch, với phần tìm khách và máy chủ giả, dừng được ở lần xem lại lịch (code-review 27/12)
function retryScreen() {
  const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
  const take = name => `const ${name} = ${jsx.split(`const ${name} = `)[1].split(/\n {2}(?:};|const |\/\/ )/)[0]}`;
  const code = ['linkTo', 'closeOffer', 'lostOf', 'searchAgain'].map(n => { const t = take(n); return /=> \{$/m.test(t.split('\n')[0]) ? `${t}\n};` : t; }).join('\n');
  const typed = { digits: '1712', name: 'c Dương Liên' };
  const s = { typed, linked: [], told: [], reads: [], choices: null, contact: { customers: null } };
  const own = {
    ...s, contactNow: { get current() { return s.contact; } }, draftNow: { current: null }, mounted: { current: true }, lookTurn: { current: 0 }, offered: { current: new Set() }, nameRef: { current: null }, morph: {},
    customerOf: b => b.customers, look: async () => ({ rows: [LIEU] }), decide: choose, tell: t => s.told.push(t), tellKept: t => s.told.push(t), askSwap: async () => null,
    onLookAgain: () => new Promise((ok, fail) => s.reads.push({ ok: () => ok(s.contact), fail: () => fail(new Error('mạng')) })),
    onAutoSave: async ({ customer }) => { s.linked.push(customer.name); s.contact = { customers: customer }; return true; },
    setChoices: v => { s.choices = typeof v === 'function' ? v(s.choices) : v; }, setLanded() {}, done() {}, saveName: async () => true, phoneInName, offerOf: x => x, snapName() {}, document: {}
  };
  own.state = s;
  const run = new Function('own', `with (own) { return ((state) => { ${code.replaceAll('choices?.typed', 'state.choices?.typed')}\nreturn { searchAgain, closeOffer, lostOf }; })(state); }`)(own);
  s.choices = run.lostOf(typed);
  s.again = run.searchAgain;
  s.other = (who) => { run.closeOffer(); s.contact = { customers: who }; }; // như bấm "Khách mới", "Khách lạ" (null) hoặc chọn khách khác
  s.reading = async (n = 1) => { for (let i = 0; i < 20 && s.reads.length < n; i++) await null; assert.equal(s.reads.length, n, 'đang xem lại lịch'); };
  return s;
}
test('"Tìm lại": bình thường thì gắn khách tìm được và đóng dòng tìm', async () => {
  const s = retryScreen(), job = s.again();
  await s.reading(); s.reads[0].ok(); await job;
  assert.deepEqual([s.linked, s.choices], [['Chị Dương Liên'], null]);
});
test('"Tìm lại": bấm "Khách mới", "Khách lạ" hoặc chọn khách khác trong lúc xem lại lịch thì không gắn khách tìm được nữa', async () => {
  for (const who of [null, HOA]) {
    const s = retryScreen(), job = s.again();
    await s.reading(); s.other(who); s.reads[0].ok(); await job;
    assert.deepEqual([s.linked, s.contact.customers, s.choices], [[], who, null]);
  }
});
test('"Tìm lại": xem lại lịch bị lỗi mạng thì nút "Tìm lại" trở lại, bấm lần nữa vẫn gắn được', async () => {
  const s = retryScreen(), job = s.again();
  await s.reading(); s.reads[0].fail(); await job;
  assert.deepEqual([s.linked, s.told.length, s.choices?.again, s.choices?.typed], [[], 1, true, s.typed]);
  const next = s.again();
  await s.reading(2); s.reads[1].ok(); await next;
  assert.deepEqual([s.linked, s.choices], [['Chị Dương Liên'], null]);
});

// Ô tìm "Chọn khách hàng" (chủ 2/1): tên và số gõ chung. Chỉ là danh sách để bấm, không tự chọn ai
test('danh sách: 0 và +84 là một khi tìm, còn lúc tự chọn khách thì vẫn so đúng số đang hiện', () => {
  for (const phone of ['+84905123456', '84 905 123 456', '0905.123.456']) for (const q of ['0905', '905', '+84905', '84905', '3456', '0905123456']) assert.ok(hasDigits(phone, q), `${phone} / ${q}`);
  assert.deepEqual([hasDigits('+84913905123', '0905'), hasDigits('0905123456', '2138'), hasDigits(null, '2138'), hasDigits('0912384905', '84905')], [false, false, false, true]);
  assert.equal(digitsIn('+84905123456', '0905'), null);
});
test('tên và số gõ chung: có đúng số đó; đúng tên đứng trước, người khác cùng số đứng sau', async () => {
  const db = [c(1, 'Anh Bảo', '0944 343 456'), c(2, 'Chị Yến Nhi', '0933343456'), c(3, 'Chị Yến', '+84922343456'), c(4, 'Chị Yến', '0900000111'), c(5, 'Chị Huỳnh 0361', null), c(6, 'Mai', '0900000361')];
  const asked = [], page = async (q) => { asked.push(q); return { rows: db.filter(x => (/^[+\d]+$/.test(q) ? hasDigits(x.phone, q) || x.name.includes(q) : x.name.includes(q))), more: false }; };
  const ids = async (q, forms) => (await findGuests(q, page, forms)).map(x => x.id);
  for (const q of ['Yến 3456', '3456 Yến', 'yen - 3456', 'Chị Yến 3456']) assert.deepEqual(await ids(q), [3, 2, 1], q);
  assert.deepEqual(await ids('Yến 0922343456'), [3]);
  assert.deepEqual(await ids('Yến 0922'), [3]);
  assert.deepEqual(await ids('Huỳnh 0361'), [5, 6], 'số nằm trong tên vẫn ra, và đứng đầu');
  assert.deepEqual(await ids('Yến 9999'), []);
  asked.length = 0;
  assert.deepEqual(await ids('3456'), [1, 2, 3]);
  assert.deepEqual(await ids('Yến', ['Chị Yến', 'C Yến']), [3, 4, 2].sort());
  assert.deepEqual(asked, ['3456', 'Chị Yến', 'C Yến'], 'chỉ số, hoặc chỉ tên: tìm như cũ, không hỏi thêm');
});
test('một trong các lần tìm lỗi thì báo lỗi, không coi là không có ai', async () => {
  await assert.rejects(findGuests('Yến 3456', async (q) => { if (q === '3456') throw new Error('x'); return { rows: [], more: false }; }));
});
