import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerAsk, applyCodes, extraText, readCodes } from './nameCodes.js';

const services = [['ydc', 'Ý dịu nhẹ', 60, ['ydc']], ['yvn', 'Ý vỗ nhẹ', 30, ['yvn']], ['yvv', 'Ý vội vàng', 30, ['yvv']],
  ['dau', 'Tẩy da đầu', 20, ['tbc dau', 'tbc']], ['mat', 'Tẩy da mặt', 25, ['tbc mat', 'tbc']], ['hold', 'Giữ chỗ', 75, []]
].map(([id, name, duration_minutes, shortcodes]) => ({ id, name, duration_minutes, shortcodes }));
const staff = ['Mai', 'Vy', 'Lan', 'Trang'].map(name => ({ id: `nv-${name}`, name }));
const lookup = id => services.find(s => s.id === id);
const at = { today: '2026-12-29', viewDate: '2026-12-29', now: 960, open: '08:00', close: '22:00' };
const read = (text, base = 'Chị Huỳnh', opts = {}) => readCodes({ text, base, services, staff, ...at, ...opts });
const got = r => [r.ids.join(), r.time, r.staffId, r.rest];

test('codes typed after the name are read and leave the line; the digits stay for the customer search', () => {
  assert.deepEqual(got(read('Chị Huỳnh 0361 yvn yvv')), ['yvn,yvv', null, null, 'Chị Huỳnh 0361']);
  assert.deepEqual(got(read('Chị Huỳnh yvn, yvv 5h Vy')), ['yvn,yvv', '17:00', 'nv-Vy', 'Chị Huỳnh']);
  assert.deepEqual(got(read('0361 Chị Huỳnh ydc+yvn')), ['ydc,yvn', null, null, '0361 Chị Huỳnh']);
  assert.deepEqual(got(read('Chị Huỳnh book vy')), ['', null, 'nv-Vy', 'Chị Huỳnh']);
  assert.deepEqual(got(read('Chị Huỳnh yvn chị Mai')), ['yvn', null, 'nv-Mai', 'Chị Huỳnh']);
});

test('the saved name is never read', () => {
  assert.deepEqual(got(read('Mai yvn', 'Mai')), ['yvn', null, null, 'Mai']);
  assert.deepEqual(got(read('5h Mai', 'Mai')), ['', '17:00', null, 'Mai']);
  assert.deepEqual(got(read('yvn yvv', 'yvn')), ['yvv', null, null, 'yvn']);
  assert.deepEqual(got(read('Chị Mai Vy', 'Chị Mai Vy')), ['', null, null, 'Chị Mai Vy']);
  // Đã xóa hết tên cũ: chữ gõ lại là chữ mới
  assert.deepEqual(got(read('Lan 5h Mai', '')), ['', '17:00', 'nv-Mai', 'Lan']);
});

test('a plain rename changes nothing else', () => {
  for (const x of ['Chị Huỳnh Mai', 'Chị Huỳnh bầu 5 tháng', 'Lan Trang', 'Chị Huynh']) assert.deepEqual(got(read(x)), ['', null, null, x]);
});

const odd = r => r.extra.map(x => x.word);
test('a typo next to a code or digits never gets into the saved name', () => {
  const r = read('Chị Huỳnh 0361 yvn yvm');
  assert.deepEqual([got(r), odd(r)], [['yvn', null, null, 'Chị Huỳnh 0361'], ['yvm']]);
  assert.equal(r.phone.name, 'Chị Huỳnh'); // tìm khách theo tên đang lưu, không theo chữ gõ sai
  assert.deepEqual([got(read('Chị Huỳnh yvn yvm')), odd(read('Chị Huỳnh yvn yvm'))], [['yvn', null, null, 'Chị Huỳnh'], ['yvm']]);
  assert.deepEqual([read('Chị Huỳnh 0361 yvm').rest, odd(read('Chị Huỳnh 0361 yvm'))], ['Chị Huỳnh 0361', ['yvm']]);
});

test('dates, numbers of guests and notes next to a code are not understood, not saved', () => {
  for (const [text, words] of [['Chị Huỳnh 2ng yvn', ['2ng']], ['Chị Huỳnh yvn 2ydc', ['2ydc']], ['Chị Huỳnh yvn thứ 7', ['thứ 7']], ['Chị Huỳnh yvv yvn (bầu)', ['bầu']], ['Chị Huỳnh xyz yvn, yvm', ['xyz', 'yvm']]]) {
    const r = read(text);
    assert.deepEqual([r.rest, odd(r)], ['Chị Huỳnh', words], text);
  }
});

test('a name changed together with a code: the code counts, the name stays', () => {
  const r = read('Chị Lan yvn');
  assert.deepEqual([got(r), odd(r), r.changed], [['yvn', null, null, 'Chị Huỳnh'], ['Lan'], true]);
  assert.deepEqual([read('Chị yvn').rest, read('Chị yvn').changed], ['Chị Huỳnh', true]);
  const swap = read('Lan 0472', '', { saved: 'Chị Huỳnh' }); // xóa hết rồi gõ tên khác kèm số: tìm theo tên vừa gõ
  assert.deepEqual([swap.rest, swap.phone.name], ['Chị Huỳnh 0472', 'Lan']);
  assert.deepEqual(got(read('Chị Huỳnh yvn', '', { saved: 'Chị Huỳnh' })), ['yvn', null, null, 'Chị Huỳnh']);
});

test('a word that staff keep on purpose stays in the name', () => {
  const off = [{ start: 14, end: 17, as: { type: 'name' } }];
  assert.deepEqual([read('Chị Huỳnh yvn bầu', 'Chị Huỳnh', { off }).rest, odd(read('Chị Huỳnh yvn bầu', 'Chị Huỳnh', { off }))], ['Chị Huỳnh bầu', []]);
});

test('a guest with no name yet: the typed words are the name', () => {
  for (const saved of ['Khách', 'Khách lạ', '']) {
    const r = read('Hoa 0911 222 333 yvn', '', { saved });
    assert.deepEqual([got(r), odd(r)], [['yvn', null, null, 'Hoa 0911 222 333'], []], saved);
  }
  assert.equal(read('Hoa yvm yvn', '', { saved: 'Khách' }).rest, 'Hoa yvm');
});

test('no codes and no digits: a plain name edit, whatever the words', () => {
  for (const x of ['Chị Huỳnh yvm', 'Chị Huỳnh 2ng', 'Chị Lan', 'Chị Huỳnh thứ 7']) assert.deepEqual([read(x).rest, odd(read(x)), read(x).hold], [x, [], false]);
});

test('one short message names the words that were not understood', () => {
  assert.equal(extraText(read('Chị Huỳnh xyz yvn yvm')), 'Không hiểu "xyz", "yvm"');
  assert.equal(extraText(read('Chị yvn')), 'Chưa đổi tên khách');
});

test('a leftover word lights up only once it is finished', () => {
  assert.deepEqual(odd(read('Chị Huỳnh yvn yvm', 'Chị Huỳnh', { caret: 17 })), []);
  assert.deepEqual(odd(read('Chị Huỳnh yvn yvm ', 'Chị Huỳnh', { caret: 18 })), ['yvm']);
});

test('while typing, a code lights up at once but counts only when finished', () => {
  const typing = text => read(text, 'Chị Huỳnh', { caret: text.length });
  assert.deepEqual(typing('Chị Huỳnh yvn').ids, []);
  assert.equal(typing('Chị Huỳnh yvn').lit.length, 1);
  assert.deepEqual(typing('Chị Huỳnh yvn ').ids, ['yvn']);
  assert.deepEqual(typing('Chị Huỳnh yvn yv').ids, ['yvn']);
  assert.deepEqual(typing('Chị Huỳnh tbc dau').ids, []);
  assert.deepEqual(typing('Chị Huỳnh tbc dau ').ids, ['dau']);
  assert.equal(typing('Chị Huỳnh 5h').time, null);
  assert.equal(typing('Chị Huỳnh 5h ').time, '17:00');
  assert.equal(typing('Chị Huỳnh tbc ').ask, null); // còn đang gõ: chưa hỏi
});

test('a lit word that was tapped off stays in the name', () => {
  const r = read('Chị Huỳnh yvn yvv', 'Chị Huỳnh', { off: [{ start: 10, end: 13, as: { type: 'name' } }] });
  assert.deepEqual(got(r), ['yvv', null, null, 'Chị Huỳnh yvn']);
});

const answer = (text, key, base) => {
  const r = read(text, base);
  const next = answerAsk({ text, off: [], ask: r.ask, key, services });
  return read(next.text, base, { off: next.off });
};

test('a code of several Services asks which one', () => {
  const { ask } = read('Chị Huỳnh ydc+tbc yvn');
  assert.deepEqual([ask.kind, ask.word, ask.options.map(o => o.key)], ['service', 'tbc', ['dau', 'mat']]);
  assert.deepEqual(got(answer('Chị Huỳnh ydc+tbc yvn', 'mat')), ['ydc,mat,yvn', null, null, 'Chị Huỳnh']);
  assert.deepEqual(got(answer('Chị Huỳnh ydc+tbc yvn', 'drop')), ['ydc,yvn', null, null, 'Chị Huỳnh']);
  assert.deepEqual(got(answer('Chị Huỳnh tbc', 'drop')), ['', null, null, 'Chị Huỳnh']);
});

test('two different hours ask which one, and the other leaves the line', () => {
  const { ask } = read('Chị Huỳnh yvn 5h 7h');
  assert.deepEqual([ask.kind, ask.options.map(o => o.key)], ['time', ['17:00', '19:00']]);
  assert.deepEqual(got(answer('Chị Huỳnh yvn 5h 7h', '19:00')), ['yvn', '19:00', null, 'Chị Huỳnh']);
  assert.deepEqual(got(answer('Chị Huỳnh 5h yvn 7h', 'drop')), ['yvn', null, null, 'Chị Huỳnh']);
});

test('two therapists, or a word that may be a therapist or a name, ask', () => {
  assert.deepEqual(read('Chị Huỳnh yvn vy lan').ask.options.map(o => o.key), ['nv-Vy', 'nv-Lan']);
  assert.deepEqual(got(answer('Chị Huỳnh yvn vy lan', 'nv-Lan')), ['yvn', null, 'nv-Lan', 'Chị Huỳnh']);
  assert.deepEqual(got(answer('Chị Huỳnh yvn vy lan', 'name')), ['yvn', null, null, 'Chị Huỳnh vy lan']);
  assert.deepEqual(got(answer('Lan Anh Trang 5h', 'nv-Trang', 'Lan Anh')), ['', '17:00', 'nv-Trang', 'Lan Anh']);
  assert.deepEqual(got(answer('Lan Anh Trang 5h', 'name', 'Lan Anh')), ['', '17:00', null, 'Lan Anh Trang']);
  // "mai" gõ thường: ở "Lịch mới" là ngày mai. Ở đây chưa đọc ngày nên hỏi, không lặng lẽ thành tên khách
  assert.deepEqual(read('Chị Huỳnh yvn mai').ask.options.map(o => o.key), ['nv-Mai']);
  assert.deepEqual(got(answer('Chị Huỳnh yvn mai', 'nv-Mai')), ['yvn', null, 'nv-Mai', 'Chị Huỳnh']);
  assert.deepEqual(got(answer('Chị Huỳnh yvn mai', 'name')), ['yvn', null, null, 'Chị Huỳnh mai']);
});

test('Services are added, "Giữ chỗ" is replaced, no Service twice, and the end time follows', () => {
  const edit = { service_ids: ['hold'], service_id: 'hold', start_time: '16:00', end_time: '17:15', employee_id: 'nv-Mai', employee_search: 'Mai' };
  const none = { ids: [], time: null, staffId: null };
  const a = applyCodes(edit, { ...none, ids: ['yvn', 'yvv'] }, { lookup, staff });
  assert.deepEqual([a.service_ids, a.service_id, a.start_time, a.end_time, a.employee_id], [['yvn', 'yvv'], 'yvn', '16:00', '17:00', 'nv-Mai']);
  const b = applyCodes(a, { ...none, ids: ['yvv', 'ydc'] }, { lookup, staff });
  assert.deepEqual([b.service_ids, b.end_time], [['yvn', 'yvv', 'ydc'], '18:00']);
  const c = applyCodes(edit, { ...none, time: '18:30', staffId: 'nv-Vy' }, { lookup, staff });
  assert.deepEqual([c.start_time, c.end_time, c.employee_id, c.employee_search], ['18:30', '19:45', 'nv-Vy', 'Vy']);
  assert.equal(applyCodes(b, { ...none, ids: ['ydc'], time: '16:00' }, { lookup, staff }), b); // không có gì đổi
});

test('codes never count as part of the name when the digits look for a customer', () => {
  const phone = (text, caret) => read(text, 'Chị Huỳnh', { caret }).phone;
  assert.deepEqual(phone('Chị Huỳnh 0361 yvn yvv'), { digits: '0361', name: 'Chị Huỳnh', start: 10, end: 14 });
  assert.equal(phone('Chị Huỳnh 0361 yv', 17).name, 'Chị Huỳnh'); // mã đang gõ dở
});

// ---- Lịch đã gắn khách: chữ gõ thêm sau tên không tự đổi tên hồ sơ (pm 29/12) ----
const team = [...staff, { id: 'nv-Nhung', name: 'Nhung' }];
const mine = (text, opts) => read(text, 'Chị Huỳnh', { linked: true, staff: team, ...opts });

test('linked customer: words added after her name never rename her, code or not', () => {
  for (const [text, words] of [['Chị Huỳnh yvm', ['yvm']], ['Chị Huỳnh 2ng', ['2ng']], ['Chị Huỳnh, yvm', ['yvm']], ['Chị Huỳnh thứ 7', ['thứ 7']], ['Chị Huỳnh Lan Anh', ['Lan Anh']], ['Chị Huỳnh nhung yvm', ['nhung yvm']], ['Chị Huỳnh (bầu)', ['bầu']]]) {
    const r = mine(text);
    assert.deepEqual([got(r), odd(r), r.hold, r.changed], [['', null, null, 'Chị Huỳnh'], words, true, false], text);
  }
  assert.deepEqual([got(mine('Chị Huỳnh yvn yvm')), odd(mine('Chị Huỳnh yvn yvm'))], [['yvn', null, null, 'Chị Huỳnh'], ['yvm']]);
  assert.deepEqual([got(mine('Chị Huỳnh, yvn')), odd(mine('Chị Huỳnh, yvn'))], [['yvn', null, null, 'Chị Huỳnh'], []]);
});

test('linked customer: a therapist after her name is the therapist, alone or before a code', () => {
  assert.deepEqual(got(mine('Chị Huỳnh nhung')), ['', null, 'nv-Nhung', 'Chị Huỳnh']);
  assert.deepEqual(got(mine('Chị Huỳnh Nhung')), ['', null, 'nv-Nhung', 'Chị Huỳnh']);
  assert.deepEqual(got(mine('Chị Huỳnh Nhung yvv')), ['yvv', null, 'nv-Nhung', 'Chị Huỳnh']);
  assert.deepEqual(got(mine('Chị Huỳnh yvv chị Nhung')), ['yvv', null, 'nv-Nhung', 'Chị Huỳnh']);
  const both = mine('Chị Huỳnh chị Nhung 5h'); // "Lịch mới" cũng hỏi chỗ này
  assert.equal(both.ask.word, 'chị Nhung');
  const picked = answerAsk({ text: 'Chị Huỳnh chị Nhung 5h', off: [], ask: both.ask, key: 'nv-Nhung', services });
  const after = mine(picked.text, { off: picked.off });
  assert.deepEqual([got(after), odd(after)], [['', '17:00', 'nv-Nhung', 'Chị Huỳnh'], []]);
  const r = mine('Chị Huỳnh mai');
  assert.deepEqual([r.ask.kind, r.ask.word, r.ask.options.map(o => o.key)], ['staff', 'mai', ['nv-Mai']]);
  for (const [key, want] of [['nv-Mai', ['', null, 'nv-Mai', 'Chị Huỳnh']], ['name', ['', null, null, 'Chị Huỳnh mai']]]) {
    const next = answerAsk({ text: 'Chị Huỳnh mai', off: [], ask: r.ask, key, services });
    assert.deepEqual(got(mine(next.text, { off: next.off })), want);
  }
});

test('linked customer: editing the name itself, or a word kept on purpose, still renames', () => {
  for (const x of ['Chị Huynh', 'Chị Huỳnhh', 'Huỳnh', 'Chị Thu Huỳnh', 'Chị Lan', 'Chị Huỳnh-Lan']) assert.deepEqual([mine(x).rest, odd(mine(x)), mine(x).hold], [x, [], false], x);
  const kept = mine('Chị Huỳnh yvm', { off: [{ start: 10, end: 13, as: { type: 'name' } }] });
  assert.deepEqual([kept.rest, odd(kept)], ['Chị Huỳnh yvm', []]);
});

test('linked customer: the iPhone turns a double space into ". ", which renames nobody', () => {
  const r = mine('Chị Huỳnh. yvm');
  assert.deepEqual([got(r), odd(r), r.hold], [['', null, null, 'Chị Huỳnh'], ['yvm'], true]);
  assert.deepEqual(got(mine('Chị Huỳnh. Nhung yvv')), ['yvv', null, 'nv-Nhung', 'Chị Huỳnh']);
  const dot = mine('Chị Huỳnh. ');
  assert.deepEqual([dot.rest, dot.hold, extraText(dot)], ['Chị Huỳnh', true, '']);
});

test('linked customer: digits and codes without other words read as before', () => {
  assert.deepEqual(got(mine('Chị Huỳnh 0361 yvn')), ['yvn', null, null, 'Chị Huỳnh 0361']);
  const typing = mine('Chị Huỳnh yvm', { caret: 13 });
  assert.deepEqual([typing.hold, odd(typing)], [false, []]); // còn đang gõ chữ đó
});
