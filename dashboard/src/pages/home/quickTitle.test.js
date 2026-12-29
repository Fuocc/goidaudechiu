import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, keptParts, keptWords, afterPicked, arrivedGuests, clearCode, keepIds, moveOff, nowMark, parseQuickTitle, mergeChips, pickWord, pillsOf, readTitle, tokens, withWord } from './quickTitle.js';
import { choose } from '../bookings/phoneMatch.js';

const S = [
  { id: 'gc', name: 'Giữ chỗ', shortcodes: ['gc'] },
  { id: 's1', name: 'Ý dễ chịu', shortcodes: ['ydc'] },
  { id: 's2', name: 'Ý vội vàng', shortcodes: ['yvv', 'gdn'] },
  { id: 's3', name: 'Cổ vai gáy 60', shortcodes: ['cvg'] },
  { id: 's4', name: 'Cổ vai gáy 90', shortcodes: ['cvg'] }
];
const E = [{ id: 'e1', name: 'Trang' }, { id: 'e2', name: 'Thảo' }, { id: 'e3', name: 'Ngọc Vy' }, { id: 'e4', name: 'Mai' }];
const o = { today: '2026-12-25', now: 14 * 60 + 40, open: '08:00', close: '20:00' }; // thứ Sáu
const p = (t, x) => parseQuickTitle(t, S, E, { ...o, ...x });
const pick = (t, ...k) => { const r = p(t); return k.map(x => r[x]); };

test('mẫu trong Figma: "Chị Mia 3h20 2ng"', () => {
  assert.deepEqual(p('Chị Mia 3h20 2ng'), { name: 'Chị Mia', guests: 2, date: null, time: '15:20', serviceIds: [], staffId: null,
    chips: [{ type: 'time', value: { h: 3, m: 20, part: undefined }, text: '3h20' }, { type: 'guests', value: 2, text: '2ng' }] });
  assert.deepEqual(pick('Anh Thành 2ng 5h30', 'name', 'guests', 'time'), ['Anh Thành', 2, '17:30']);
});
test('giờ: các cách gõ', () => {
  for (const [t, v] of [['3h', '15:00'], ['15h20', '15:20'], ['3:20', '15:20'], ['3g20', '15:20'], ['3h rưỡi', '15:30'], ['3h ruoi', '15:30'], ['3 giờ', '15:00'], ['3 giờ 20', '15:20'], ['3pm', '15:00'], ['lúc 5h', '17:00'], ['12h', '12:00'], ['12h30', '12:30']])
    assert.deepEqual(pick(`Lan ${t}`, 'name', 'time'), ['Lan', v], t);
});
test('sáng hay chiều: theo giờ mở cửa, chưa qua; nói rõ thì theo lời', () => {
  assert.equal(p('Lan 9h').time, '09:00'); // 21:00 đã đóng cửa
  assert.equal(p('Lan 8h').time, '20:00'); // 8:00 sáng nay đã qua
  assert.equal(p('Lan 8h ngày mai').time, '08:00');
  assert.equal(p('Lan 8h sáng').time, '08:00');
  assert.equal(p('Lan 7h tối').time, '19:00');
  assert.equal(p('Lan 8h tối mai').time, '20:00');
  assert.equal(p('Lan 8h tối mai').date, '2026-12-26');
});
test('không phải giờ thì để nguyên trong tên', () => {
  for (const t of ['Lan 25h', 'Lan 3h75', 'Lan 3', 'Lan 3:', 'Lan h20']) assert.deepEqual(pick(t, 'name', 'time'), [t, null], t);
});
test('số khách; "2 khách lạ" không có tên', () => {
  for (const t of ['2ng', '2 ng', '2 người', '2 nguoi', '2người', '2 khách']) assert.deepEqual(pick(`Lan ${t}`, 'name', 'guests'), ['Lan', 2], t);
  assert.deepEqual(pick('2 khách lạ', 'name', 'guests'), ['', 2]);
  assert.deepEqual(pick('khách lạ 3h', 'name', 'guests'), ['', 1]);
  assert.deepEqual(pick('Lan 0ng', 'name', 'guests'), ['Lan 0ng', null]);
  assert.deepEqual(pick('Lan 11ng', 'name', 'guests'), ['Lan', 11]); // quá 10 khách: vẫn hiểu là số khách, khay nói giới hạn và không gửi (người kiểm thử 26/12)
});
test('ngày: mai, mốt, thứ, chủ nhật, 28/12, sang năm', () => {
  for (const [t, v] of [['mai', '2026-12-26'], ['ngày mai', '2026-12-26'], ['mốt', '2026-12-27'], ['ngày mốt', '2026-12-27'], ['hôm nay', '2026-12-25'], ['t7', '2026-12-26'], ['thứ 2', '2026-12-28'], ['thu hai', '2026-12-28'], ['cn', '2026-12-27'], ['chủ nhật', '2026-12-27'], ['28/12', '2026-12-28'], ['2/1', '2027-01-02'], ['t6', '2026-12-25']])
    assert.deepEqual(pick(`Lan ${t} 3h`, 'name', 'date'), ['Lan', v], t);
  assert.deepEqual(pick('Lan 31/2', 'name', 'date'), ['Lan 31/2', null]);
});
test('"Mai" là tên khách hay ngày mai', () => {
  for (const t of ['Chị Mai 3h', 'chị mai 3h', 'Mai 3h', 'Thanh Mai 3h']) assert.equal(p(t).date, null, t);
  assert.equal(p('chị mai 3h').name, 'chị mai');
  assert.deepEqual(pick('Mai mai 3h', 'name', 'date'), ['Mai', '2026-12-26']);
  assert.deepEqual(parseQuickTitle('mai 3h chị Lan', S, E.slice(0, 3), o).date, '2026-12-26');
});
test('mã dịch vụ và tên dịch vụ, có dấu hoặc không; mã trùng nhiều dịch vụ thì không đoán', () => {
  assert.deepEqual(pick('Lan ydc yvv', 'name', 'serviceIds'), ['Lan', ['s1', 's2']]);
  assert.deepEqual(pick('Lan YDC ydc', 'name', 'serviceIds'), ['Lan', ['s1']]);
  assert.deepEqual(pick('Lan y de chiu', 'name', 'serviceIds'), ['Lan', ['s1']]);
  assert.deepEqual(pick('Lan cổ vai gáy 90', 'name', 'serviceIds'), ['Lan', ['s4']]);
  assert.deepEqual([...pick('Lan cvg', 'name', 'serviceIds'), read('Lan cvg').vague?.options.length], ['Lan', [], 2]); // 26/12: mã chung thì hỏi, không để trong tên
  assert.deepEqual(pick('Lan 2ydc', 'name', 'serviceIds', 'guests'), ['Lan', ['s1'], 2]); // chủ đổi 26/12: 2 khách, ai cũng ydc // để cho chat AI
});
test('tên nhân viên; sau Anh / Chị hoặc đứng một mình thì là tên khách', () => {
  assert.deepEqual(pick('Lan 3h Trang', 'name', 'staffId'), ['Lan', 'e1']);
  assert.deepEqual(pick('Lan 3h trang', 'name', 'staffId'), ['Lan', 'e1']);
  assert.deepEqual(pick('Lan 3h thao', 'name', 'staffId'), ['Lan', 'e2']);
  assert.deepEqual(pick('Lan 3h thào', 'name', 'staffId'), ['Lan thào', null]);
  assert.deepEqual(pick('Lan 3h ngọc vy', 'name', 'staffId'), ['Lan', 'e3']);
  for (const t of ['Chị Trang 3h', 'Trang 3h', 'Thùy Trang 3h']) assert.equal(p(t).staffId, null, t);
  assert.equal(parseQuickTitle('Lan 3h trang', S, [...E, { id: 'e9', name: 'Trang' }], o).staffId, null); // hai người trùng tên
});
test('gõ lại số khách: cái sau thay cái trước; giờ thì giữ cái gõ trước và hỏi (chủ 26/12); chữ trống', () => {
  assert.deepEqual(pick('Lan 3h 4h 2ng 3ng', 'time', 'guests'), ['15:00', 3]);
  assert.deepEqual(mergeChips([{ type: 'time', value: 1 }], [{ type: 'time', value: 2 }]), [{ type: 'time', value: 2 }]);
  assert.deepEqual(p('   '), { name: '', guests: null, date: null, time: null, serviceIds: [], staffId: null, chips: [] });
});

test('sau Anh / Chị mà bắt đầu bằng số thì không phải tên', () => {
  assert.deepEqual(pick('Anh 5h30', 'name', 'time'), ['Anh', '17:30']);
  assert.deepEqual(pick('Chị 2ng 3h', 'name', 'guests', 'time'), ['Chị', 2, '15:00']);
  assert.deepEqual(pick('Chị Mai 3h', 'name', 'time'), ['Chị Mai', '15:00']);
});
test('gõ sau tên khách đã chọn: còn nguyên tên thì vẫn là khách đó, sửa tên thì thôi', () => {
  assert.equal(afterPicked('Lan Anh', 'Lan Anh'), '');
  assert.equal(afterPicked('Lan Anh 2ng 5h', 'Lan Anh'), '2ng 5h');
  assert.equal(afterPicked('Lan Anh2ng', 'Lan Anh'), '2ng');
  assert.equal(afterPicked('Lan An', 'Lan Anh'), null);
  assert.equal(afterPicked('Chị Lan Anh', 'Lan Anh'), null);
});

// Chữ đứng yên trong ô, chỉ tô sáng tại chỗ (#55)
const read = (t, x) => readTitle(t, S, E.slice(0, 3), { ...o, ...x });
const lit = (t, x) => read(t, x).marks.map(m => t.slice(m.start, m.end));

test('gõ từng chữ "Chị Linda mai 3h ydc": sáng đúng ở chữ làm nó có nghĩa', () => {
  const full = 'Chị Linda mai 3h ydc';
  const seen = [...full].map((_, i) => lit(full.slice(0, i + 1), { caret: i + 1 }).join('|'));
  assert.deepEqual(seen.map((x, i) => [i, x]).filter(([i, x]) => x !== (seen[i - 1] ?? '')), [[12, 'mai'], [15, 'mai|3h'], [19, 'mai|3h|ydc']]);
  assert.deepEqual([read(full).name, read(full).date, read(full).time, read(full).serviceIds], ['Chị Linda', '2026-12-26', '15:00', ['s1']]);
});
test('"3h20" sáng suốt từ chữ h; "2n" chưa sáng, "2ng" sáng; chữ sau làm khác nghĩa thì tắt', () => {
  for (const t of ['Lan 3h', 'Lan 3h2', 'Lan 3h20']) assert.equal(lit(t, { caret: t.length }).length, 1, t);
  assert.equal(read('Lan 3h2', { caret: 7 }).time, '15:00'); // đang gõ dở phút: vẫn là 3 giờ
  assert.deepEqual([lit('Lan 3h2 ', { caret: 8 }), read('Lan 3h2 ', { caret: 8 }).name], [[], 'Lan 3h2']);
  assert.deepEqual([lit('Lan 2n'), lit('Lan 2ng'), lit('Lan 2nga')], [[], ['2ng'], []]);
  assert.deepEqual(lit('Lan 3h2 ydc', { caret: 7 }), ['3h2', 'ydc']); // gõ ở giữa dòng
});
test('ngày và giờ đứng cạnh nhau là một viên, có chữ xen giữa thì hai', () => {
  const pills = (t) => pillsOf(read(t).marks, t).map(g => t.slice(g.start, g.end));
  assert.deepEqual(pills('Lan mai 3h'), ['mai 3h']);
  assert.deepEqual(pills('Lan 3h mai ydc'), ['3h mai', 'ydc']);
  assert.deepEqual(pills('Lan 3h chiều thứ 7'), ['3h chiều thứ 7']);
  assert.deepEqual(pills('mai Lan 3h'), ['mai', '3h']);
  assert.deepEqual(pills('Lan mai 2ng 3h'), ['mai', '2ng', '3h']);
});
test('hai giờ khác nhau: cả hai còn sáng, không lọt vào tên', () => {
  const r = read('Lan 3h 4h');
  assert.deepEqual([r.name, r.time, r.marks.map(m => !!m.old)], ['Lan', '15:00', [false, false]]);
});
test('tắt một chữ: thành chữ thường trong tên; bật lại thì như cũ', () => {
  const t = 'Lan mai 3h';
  const off = [{ start: 4, end: 7 }];
  assert.deepEqual([read(t, { off }).name, read(t, { off }).date, read(t, { off }).time, lit(t, { off })], ['Lan mai', null, '15:00', ['3h']]);
});
test('chữ đã tắt đi theo khi gõ chỗ khác, sửa chính nó thì thôi', () => {
  const off = [{ start: 4, end: 7 }]; // "mai"
  assert.deepEqual(moveOff(off, 'Lan mai', 'Lan mai '), off);
  assert.deepEqual(moveOff(off, 'Lan mai 3h', 'Chị Lan mai 3h'), [{ start: 8, end: 11 }]);
  assert.deepEqual(moveOff(off, 'Lan mai', 'Lan main'), []);
  assert.deepEqual(moveOff(off, 'Lan mai 3h', 'Lan ma 3h'), []);
});
test('chọn ở một dòng: đổi hoặc thêm đúng một chữ, đọc lại ra đúng giá trị', () => {
  const put = (t, type, value, x) => { const r = pickWord(t, type, value, y => read(y, x)); return r && r.trim(); };
  assert.equal(put('Lan 3h', 'time', '17:00'), 'Lan 5h');
  assert.equal(put('Lan', 'time', '15:20'), 'Lan 3h20');
  assert.equal(put('Lan', 'time', '09:05'), 'Lan 9h05');
  assert.equal(put('Lan', 'time', '08:00'), 'Lan 8h sáng'); // "8h" lúc này là 8 giờ tối
  assert.equal(put('Lan 3h 4h', 'time', '17:00'), 'Lan 5h');
  assert.equal(put('Lan 3h', 'date', '2026-12-26'), 'Lan 3h mai');
  assert.equal(put('Lan mai 3h', 'date', '2026-12-25'), 'Lan hôm nay 3h');
  assert.equal(put('Lan', 'date', '2027-01-02'), 'Lan 2/1');
  assert.equal(put('Lan 3h', 'staff', 'e1'), 'Lan 3h Trang');
  assert.equal(put('Lan ydc 3h', 'service', ['s2', 's1']), 'Lan yvv ydc 3h');
  assert.equal(put('Lan', 'service', ['s3']), 'Lan Cổ vai gáy 60'); // mã trùng thì ghi tên
  assert.equal(put('', 'staff', 'e1'), null); // "Trang" đứng một mình là tên khách
  assert.equal(withWord('Lan mai 3h ydc', read('Lan mai 3h ydc').marks, 'time', ''), 'Lan mai ydc');
});
test('kl: khách lạ đã tới; không nhầm với tên', () => {
  const g = (t, x) => { const r = read(t, x); return [r.name, r.guests, r.here]; };
  assert.deepEqual(g('kl'), ['', 1, true]);
  assert.deepEqual(g('1kl'), ['', 1, true]);
  assert.deepEqual(g('2kl'), ['', 2, true]);
  assert.deepEqual(g('2 khách lạ'), ['', 2, true]);
  assert.deepEqual([...g('3 kl 5h'), read('3 kl 5h').time], ['', 3, true, '17:00']);
  assert.deepEqual(g('Chị Kl'), ['Chị Kl', null, false]);
  assert.deepEqual(g('Thanh Kl'), ['Thanh Kl', null, false]);
  assert.deepEqual(g('2ng kl'), ['', 2, true]);
  assert.deepEqual(g('2ng'), ['', 2, false]);
  assert.deepEqual(lit('3 kl 5h'), ['3 kl', '5h']);
});
const C = [...S, { id: 'c17', name: 'Combo 17', shortcodes: [] }, { id: 'c1', name: 'Combo 1', shortcodes: ['c1'] }, { id: 'c7', name: 'Combo 7 da đầu', shortcodes: ['cb7'] }];
test('cb + số: theo mã nếu có, không thì combo mang số đó', () => {
  const svc = t => readTitle(t, C, E, o).serviceIds;
  assert.deepEqual([svc('Lan cb17'), svc('Lan cb 17'), svc('Lan cb1'), svc('Lan cb7'), svc('Lan cb9')], [['c17'], ['c17'], ['c1'], ['c7'], []]);
  const r = readTitle('2kl cb17', C, E, o);
  assert.deepEqual([r.name, r.guests, r.here, r.serviceIds], ['', 2, true, ['c17']]);
});
test('câu mẫu trong ô trống đọc đúng như gõ', () => {
  assert.equal(EXAMPLES[0], 'Tạo lịch mới'); // chủ 28/12
  assert.ok(EXAMPLES.every(t => !/(\.\.\.|…)$/.test(t)));
  const r = EXAMPLES.slice(1).map(t => readTitle(t, C, E, o));
  assert.deepEqual([r[0].name, r[0].guests, r[0].time], ['Anh Thành', 2, '17:30']);
  assert.deepEqual([r[1].name, r[1].date, r[1].time], ['Chị Linda', '2026-12-26', '15:00']);
  assert.deepEqual([r[2].name, r[2].guests, r[2].serviceIds], ['', 2, ['c17']]);
  assert.equal(EXAMPLES.length, 4); // chủ 28/12: bỏ "Nhập thông tin lịch"
});
test('"Bây giờ" = mốc 5 phút tới, tính theo phút, không qua nửa đêm', () => {
  const at = (h, m) => { const x = nowMark(h * 60 + m); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
  assert.deepEqual([at(14, 42), at(14, 44), at(14, 45), at(14, 46), at(14, 59), at(23, 57)], ['14:45', '14:45', '14:45', '14:50', '15:00', '23:55']);
});
test('kl lưu thành "Đã tới" chỉ khi có dịch vụ và nhân viên, và là cho lúc này', () => {
  const who = [{ id: 'e1', name: 'Trang' }];
  const n = (t, x) => { const r = readTitle(t, C, who, { ...o, now: 14 * 60 + 42 }); return arrivedGuests({ ...r, ...x, date: r.date ?? o.today, today: o.today, now: 14 * 60 + 42 }); };
  assert.deepEqual(['kl', 'kl cb17', 'kl trang', 'kl cb17 Trang', '2kl cb17 Trang', '2kl cb17'].map(t => n(t)), [0, 0, 0, 1, 1, 0]);
  assert.deepEqual(['kl cb17 trang 5h', 'kl cb17 trang mai', 'kl cb17 trang 2h45', 'kl cb17 trang 2h', '2ng cb17 trang', 'Lan cb17 trang'].map(t => n(t)), [0, 0, 1, 1, 0, 0]);
  assert.equal(n('kl cb17', { staffId: 'e1' }), 1); // chọn ở màn Nhân viên cũng vậy
});
test('khách đã chọn: chữ sau tên vẫn đứng yên, vị trí tính trên cả dòng', () => {
  const t = 'Lan Anh  2ng phòng yên 5h';
  const r = read(t, { customer: 'Lan Anh' });
  assert.deepEqual([r.linked, r.name, r.extra, r.guests, r.time, r.marks.map(m => t.slice(m.start, m.end))], [true, 'Lan Anh', 'phòng yên', 2, '17:00', ['2ng', '5h']]);
  assert.equal(read('Lan An', { customer: 'Lan Anh' }).linked, false);
  assert.equal(afterPicked('Lan Anhh', 'Lan Anh'), null); // chữ dính vào tên = sửa tên
});
test('mã giữ nguyên cho từng chữ khi gõ thêm, để nền không nháy', () => {
  assert.deepEqual(tokens('Lan  3h'), ['Lan', '  ', '3h']);
  const a = keepIds({ list: [], ids: [], next: 0 }, 'Lan ydc');
  const b = keepIds(a, 'Lan 3 ydc');
  assert.deepEqual([b.ids[0], b.ids.at(-1)], [a.ids[0], a.ids.at(-1)]);
  assert.equal(new Set(b.ids).size, b.ids.length);
  const c = keepIds(b, 'Lan 3h ydc');
  assert.deepEqual(c.ids, b.ids);
});

test('dấu câu quanh một chữ không đổi cách đọc và không vào tên', () => {
  for (const [t, name, time, guests] of [['Lan 5h, 2ng', 'Lan', '17:00', 2], ['Lan 5h.', 'Lan', '17:00', null], ['Lan 5h,2ng', 'Lan', '17:00', 2], ['Lan, 5h!', 'Lan', '17:00', null], ['Lan (5h)', 'Lan', '17:00', null], ['Lan - 5h', 'Lan', '17:00', null], ['Lan 5h chiều, 2ng', 'Lan', '17:00', 2], ['Lan; mai, 5h', 'Lan', '17:00', null]])
    assert.deepEqual(pick(t, 'name', 'time', 'guests'), [name, time, guests], t);
  assert.deepEqual(lit('Lan 5h, 2ng.'), ['5h', '2ng']); // nền không trùm lên dấu câu
  assert.equal(p('Lan (VIP) 5h').name, 'Lan'); // trong ngoặc là ghi chú (chủ 26/12: "( ban công )")
  assert.equal(p('A.Tuấn 5h').name, 'A.Tuấn');
  assert.equal(p('Lan 5 giờ, 30').time, '17:00'); // không nối qua dấu phẩy
});
test('tên nhân viên chỉ tính khi có chữ đã hiểu hoặc dấu phẩy ngăn với tên khách', () => {
  const N = [...E, { id: 'e5', name: 'Ngọc' }];
  const g = t => { const x = parseQuickTitle(t, C, N, o); return [x.name, x.staffId]; };
  for (const [t, want] of [['Lan 3h Trang', ['Lan', 'e1']], ['Lan, Trang 3h', ['Lan', 'e1']], ['kl cb17 Trang', ['', 'e1']], ['3h Trang', ['', 'e1']], ['Lan mai Trang 3h', ['Lan', 'e1']],
    ['Mai Linh 3h ydc', ['Mai Linh', null]], ['Ngọc Lan 3h', ['Ngọc Lan', null]], ['Trang Anh 3h', ['Trang Anh', null]], ['Lan Trang 3h', ['Lan Trang', null]], ['Lan trang 3h', ['Lan trang', null]], ['Trang 5h', ['Trang', null]], ['Trang 3h Vy', ['Vy', 'e1']], ['Trang 3h Mai', ['Trang', 'e4']]]) assert.deepEqual(g(t), want, t);
  assert.equal(parseQuickTitle('Mai Linh 3h', S, [], o).date, null); // không có nhân viên tên Mai thì cũng không phải ngày mai
  assert.equal(parseQuickTitle('Mai Linh 3h', S, [], o).name, 'Mai Linh');
});
test('giờ: thêm vài cách gõ', () => {
  for (const [t, v] of [['5h30p', '17:30'], ['5h30 phút', '17:30'], ['5g30', '17:30'], ['5h 30', '17:30'], ['5h 30p', '17:30'], ['17:30', '17:30'], ['5 giờ', '17:00'], ['5 giờ 30 phút', '17:30'], ['5h chiều,', '17:00'], ['5h30pm', '17:30']])
    assert.deepEqual(pick(`Lan ${t}`, 'name', 'time'), ['Lan', v], t);
  assert.deepEqual(pick('Lan 3h 10 khách', 'name', 'time', 'guests'), ['Lan', '15:00', 10]);
  assert.deepEqual(pick('Lan 5p', 'name', 'time'), ['Lan 5p', null]);
});
test('giống giờ mà không hiểu: báo ra, không lặng lẽ bỏ qua', () => {
  const odd = (t, x) => read(t, x).odd;
  for (const t of ['Lan 5h75', 'Lan 25h', 'Lan 5h5 ydc', 'Lan 3:75', 'Lan 25 giờ', 'Lan 5h75, 2ng']) assert.ok(odd(t), t);
  for (const t of ['Lan 5h', 'Lan 5h75 6h', 'Lan 2ng', 'Lan 3']) assert.equal(odd(t), null, t);
  assert.equal(odd('Lan 25h', { off: [{ start: 4, end: 7 }] }), null);
  assert.deepEqual([odd('Lan 3:', { caret: 6 }).typing, odd('Lan 3:2', { caret: 7 }).typing, odd('Lan 5h7', { caret: 7 }).typing, odd('Lan 25h', { caret: 7 }).typing], [true, true, false, false]);
  const t = 'Lan 5h75, 2ng';
  assert.equal(t.slice(odd(t).start, odd(t).end), '5h75');
});
test('chọn nhân viên ngay sau tên khách: thêm dấu phẩy để không thành tên khách', () => {
  assert.equal(pickWord('Lan ', 'staff', 'e1', y => read(y)), 'Lan, Trang');
});

test('"5h 75" cách ra cũng là giờ không hiểu', () => {
  for (const [t, want] of [['Lan 5h 75', '5h 75'], ['Lan 5h 75, 2ng', '5h 75'], ['Lan 5 giờ 75 ydc', '5 giờ 75'], ['Lan 5h 7 ydc', '5h 7']]) {
    const r = read(t);
    assert.ok(r.odd, t);
    assert.deepEqual([r.time, r.guest, t.slice(r.odd.start, r.odd.end)], [null, 'Lan', want], t);
  }
  assert.deepEqual(pick('Lan 5h 2 khách', 'name', 'time', 'guests'), ['Lan', '17:00', 2]);
  assert.deepEqual(pick('Lan 5h, 75', 'time'), ['17:00']);
  assert.deepEqual(pick('Lan 5h 0909123456', 'time'), ['17:00']);
  // đang gõ dở "20" hay "2ng": nền không nháy, chưa báo lỗi (typing), nhưng lưu ngay lúc này thì hỏi giờ chứ không bỏ mất số 2
  const r = read('Lan 5h 2', { caret: 8 });
  assert.deepEqual([r.time, r.odd.typing, r.guest, r.marks.length], ['17:00', true, 'Lan', 1]);
});
test('chữ giờ không hiểu không vào tên khách', () => {
  assert.equal(read('5h75').guest, '');
  assert.equal(read('Lan 25h').guest, 'Lan');
  assert.equal(read('Lan 25h', { off: [{ start: 4, end: 7 }] }).guest, 'Lan 25h');
});
test('0 giờ là giờ không hiểu', () => {
  for (const t of ['Lan 0h', 'Lan 0h30', 'Lan 00:30', 'Lan 0 giờ', 'Lan 24h', 'Lan 3h-4h']) assert.deepEqual([read(t).time, !!read(t).odd, read(t).guest], [null, true, 'Lan'], t);
  assert.deepEqual(pick('Lan 10h', 'time'), ['10:00']);
});
test('gạch chéo cũng tách chữ, trừ ngày và tên', () => {
  assert.deepEqual(pick('Lan 5h/2ng', 'name', 'time', 'guests'), ['Lan', '17:00', 2]);
  assert.deepEqual(pick('Lan/5h/2ng.', 'name', 'time', 'guests'), ['Lan', '17:00', 2]);
  assert.deepEqual(pick('Lan 28/12/5h', 'name', 'date', 'time'), ['Lan', '2026-12-28', '17:00']);
  assert.deepEqual(pick('Lan 5h/28/12', 'name', 'date', 'time'), ['Lan', '2026-12-28', '17:00']);
  assert.deepEqual(pick('Lan (28/12)', 'name', 'date'), ['Lan', '2026-12-28']);
  assert.equal(p('Lan/Hoa 5h').name, 'Lan/Hoa');
  assert.deepEqual(lit('Lan 5h/2ng'), ['5h', '2ng']);
});
test('"chị Trang" đứng sau chữ đã hiểu, khi đã có tên khách ở trước: là nhân viên', () => {
  for (const t of ['Chị Lan 3h chị Trang', 'Lan, chị Trang 3h', 'Lan 3h chị Trang']) assert.deepEqual(pick(t, 'staffId'), ['e1'], t);
  assert.deepEqual(pick('Chị Lan 3h chị Trang', 'name'), ['Chị Lan']);
  assert.deepEqual(lit('Lan 3h chị Trang'), ['3h', 'chị Trang']);
  for (const [t, name] of [['3h chị Trang', 'chị Trang'], ['chị Trang 3h', 'chị Trang'], ['2ng chị Trang, chị Lan', 'chị Trang chị Lan'], ['Lan chị Trang 3h', 'Lan chị Trang']])
    assert.deepEqual(pick(t, 'name', 'staffId'), [name, null], t);
});
test('bỏ một chữ đứng trước dấu phẩy: không để lại dấu cách thừa', () => {
  assert.equal(withWord('Lan 5h75, trang', [{ type: 'odd', start: 4, end: 8 }], 'odd', ''), 'Lan, trang');
  assert.equal(withWord('Lan 5h75, trang', [{ type: 'odd', start: 4, end: 8 }], 'odd', '4h'), 'Lan 4h, trang');
});
test('chữ đã tắt đứng sát dấu câu vẫn tắt khi gõ tiếp', () => {
  assert.deepEqual(moveOff([{ start: 4, end: 6 }], 'Lan 5h, ', 'Lan 5h, 2'), [{ start: 4, end: 6 }]);
  assert.deepEqual(moveOff([{ start: 4, end: 6 }], 'Lan 5h', 'Lan 5h3'), []);
});

test('"5h2ng" viết dính: đọc như có dấu cách, không lưu cả cụm làm tên', () => {
  assert.deepEqual([read('Lan 5h2ng').name, read('Lan 5h2ng').time, read('Lan 5h2ng').guests, read('Lan 5h2ng').odd], ['Lan', '17:00', 2, null]);
  assert.equal(read('Lan 5h30ph', { caret: 10 }).odd, null);
  assert.equal(read('Lan 5h30phú', { caret: 11 }).odd.typing, true);
});

test('ngày không kèm năm: năm nay; đã qua thì là năm sau và báo ra để hỏi lại', () => {
  const at26 = { today: '2026-12-26', now: 600 };
  const d = (t, x) => { const r = read(t, { ...at26, ...x }); return [r.name, r.date, r.dateWas]; };
  assert.deepEqual(d('Lan 25/12 5h'), ['Lan', '2027-12-25', '2026-12-25']);
  assert.deepEqual(d('Lan 20/12'), ['Lan', '2027-12-20', '2026-12-20']);
  for (const t of ['26/12', '28/12', 'mai', 't6']) assert.equal(d(`Lan ${t}`)[2], null, t);
  assert.deepEqual([rr('Lan 25/12 28/12').date, rr('Lan 25/12 28/12').dayAsk.options.map(o => o.value)], ['2026-12-25', ['2026-12-25', '2026-12-28']]); // hai ngày: không ngày nào tự thắng
  assert.deepEqual(d('Lan Anh 25/12', { customer: 'Lan Anh' }), ['Lan Anh', '2027-12-25', '2026-12-25']);
  assert.deepEqual(d('Lan 29/2', { today: '2028-03-01' }), ['Lan', '2028-02-29', null]); // 2029 không có 29/2: không đoán năm
});
test('ngày kèm năm: đúng ngày đã gõ, không tự đổi năm', () => {
  const x = { today: '2026-12-26', now: 600 };
  const d = (t, y) => { const r = read(t, { ...x, ...y }); return [r.name, r.date, r.dateWas, r.time]; };
  assert.deepEqual(d('Lan 28/12/2026 5h'), ['Lan', '2026-12-28', null, '17:00']);
  assert.deepEqual(d('Lan 25/12/2026 5h'), ['Lan', '2026-12-25', null, '17:00']);
  assert.deepEqual(d('Lan 25/12/2027, 5h'), ['Lan', '2027-12-25', null, '17:00']);
  assert.deepEqual(d('Lan 5/1/27 5h'), ['Lan', '2027-01-05', null, '17:00']);
  assert.deepEqual(d('Lan 5h/25/12/2027'), ['Lan', '2027-12-25', null, '17:00']);
  assert.deepEqual(d('Lan 29/2/2027').slice(0, 2), ['Lan 29/2/2027', null]);
  assert.deepEqual(lit('Lan 28/12/2026 5h', x), ['28/12/2026', '5h']);
  const full = 'Lan 28/12/2027'; // gõ từng chữ: nền không nháy, không thành năm 2020
  for (let i = 9; i <= full.length; i++) assert.deepEqual([lit(full.slice(0, i), { ...x, caret: i }).length, read(full.slice(0, i), { ...x, caret: i }).date], [1, i === full.length ? '2027-12-28' : '2026-12-28'], full.slice(0, i));
});
test('chọn một ngày xa hơn một năm: viết kèm năm', () => {
  assert.equal(pickWord('Lan 28/12/2026', 'date', '2028-01-05', y => read(y)), 'Lan 5/1/2028');
});

// Dịch vụ theo từng khách (chủ 26/12)
const G = [['a', 'ydc'], ['b', 'yvn'], ['c', 'yvv'], ['d', 'yn1g'], ['e', '2t']].map(([id, c]) => ({ id, name: `Dịch vụ ${id}`, shortcodes: [c], is_active: true })).concat({ id: 'k', name: 'Combo 17', shortcodes: [], is_active: true });
const per = (t, x) => { const r = readTitle(t, G, E, { ...o, ...x }); return [r.name, r.guests, r.serviceIds, r.perGuest, r.crowd]; };
const lits = (t, x) => readTitle(t, G, E, { ...o, ...x }).marks.map(m => t.slice(m.start, m.end));
test('"2ydc" = 2 khách, ai cũng ydc', () => {
  assert.deepEqual(per('Lan 2ydc 5h'), ['Lan', 2, ['a'], null, null]);
  assert.deepEqual(per('Lan 2 ydc'), ['Lan', 2, ['a'], null, null]);
  assert.deepEqual(per('2kl 2ydc'), ['', 2, ['a'], null, null]);
  assert.deepEqual(per('kl 2ydc'), ['', 2, ['a'], null, null]);
  assert.deepEqual(per('Lan 1ydc'), ['Lan', 1, ['a'], null, null]);
  assert.deepEqual(per('Lan 2cb17'), ['Lan', 2, ['k'], null, null]);
  assert.deepEqual(per('Lan 5h 2ydc').slice(0, 3), ['Lan', 2, ['a']]);
  assert.deepEqual(per('Lan 20ydc'), ['Lan', 20, ['a'], null, null]); // quá 10 khách: khay nói giới hạn
  assert.deepEqual(per('Lan 2t'), ['Lan', null, ['e'], null, null]); // mã có thật bắt đầu bằng số thì là mã
  assert.deepEqual(lits('Lan 2ydc 5h'), ['2ydc', '5h']);
});
test('"ydc+yvn" là một viên, hai dịch vụ', () => {
  assert.deepEqual(per('Lan ydc+yvn'), ['Lan', null, ['a', 'b'], null, null]);
  assert.deepEqual(per('Lan 2ng ydc+yvn'), ['Lan', 2, ['a', 'b'], null, null]);
  for (const t of ['Lan ydc + yvn 5h', 'Lan ydc+ yvn 5h', 'Lan ydc +yvn 5h', 'Lan 2ydc+yvn+yvv 5h']) assert.equal(lits(t).length, 2, t);
  assert.deepEqual(lits('Lan ydc+yvn'), ['ydc+yvn']);
  assert.deepEqual(per('Lan ydc+abc'), ['Lan ydc+abc', null, [], null, null]);
  assert.deepEqual(per('Lan ydc+abc ', { caret: 12 }).slice(0, 1), ['Lan ydc+abc']);
  for (const t of ['Lan ydc+', 'Lan ydc+y', 'Lan ydc+yv', 'Lan ydc+yvn']) assert.equal(lits(t, { caret: t.length }).length, 1, t); // đang gõ: nền không nháy
});
test('"2kl 1ydc+yvn 1yvv": mỗi khách một phần', () => {
  assert.deepEqual(per('2kl 1ydc+yvn 1yvv'), ['', 2, ['a', 'b', 'c'], [['a', 'b'], ['c']], null]);
  assert.deepEqual(lits('2kl 1ydc+yvn 1yvv'), ['2kl', '1ydc+yvn', '1yvv']);
  assert.deepEqual(per('Lan 1ydc 1yvv'), ['Lan', 2, ['a', 'c'], [['a'], ['c']], null]);
  assert.deepEqual(per('Lan 1ydc 1ydc'), ['Lan', 2, ['a'], null, null]);
});
test('số không khớp: thiếu thì khách còn lại để trống, thừa thì báo để hỏi', () => {
  assert.deepEqual(per('3kl 1ydc 1yvv'), ['', 3, ['a', 'c'], [['a'], ['c'], []], null]);
  assert.deepEqual(per('3kl 1ydc yvv'), ['', 3, ['a', 'c'], [['a'], ['c'], ['c']], null]);
  assert.deepEqual(per('2kl 3ydc'), ['', 2, ['a'], null, { said: 2, picked: 3 }]);
  assert.deepEqual(per('2kl 1ydc 1yvv 1yvn')[4], { said: 2, picked: 3 });
});
test('chọn lại dịch vụ ở dòng dưới không làm mất số khách', () => {
  const put = (t, v) => pickWord(t, 'service', v, y => readTitle(y, G, E, o));
  assert.equal(put('Lan 2ydc', ['b']), 'Lan 2ng yvn');
  assert.equal(put('2kl 1ydc 1yvv', ['b']), '2kl yvn');
});
test('ngày không có thật: báo ra, không lặng lẽ thành hôm nay', () => {
  for (const [t, w] of [['Lan 31/2 5h', '31/2'], ['Lan 25/13', '25/13'], ['Lan 0/5', '0/5'], ['Lan 29/2/2027', '29/2/2027'], ['Lan 25/12/202', '25/12/202']]) {
    const r = read(t);
    assert.ok(r.oddDate, t);
    assert.deepEqual([r.date, r.guest, t.slice(r.oddDate.start, r.oddDate.end), r.oddDate.typing], [null, 'Lan', w, false], t);
  }
  assert.equal(read('Lan 31/2 28/12').oddDate, null);
  assert.equal(read('Lan 31/2', { off: [{ start: 4, end: 8 }] }).oddDate, null);
  assert.equal(read('Lan 25/12').oddDate, null);
  assert.equal(read('Lan 5/0', { caret: 7 }).oddDate.typing, true);
});

// Danh sách dịch vụ thật của YOi Spa (26/12): mã nào cũng phải đọc được
const REAL = [{"name": "Combo 17", "shortcodes": ["cb17", "cb 17"], "minutes": 120, "is_active": true},
  {"name": "Combo dễ chịu", "shortcodes": ["cbdc", "cb dc"], "minutes": 90, "is_active": true},
  {"name": "Combo phục hồi", "shortcodes": ["cbph", "cb ph"], "minutes": 90, "is_active": true},
  {"name": "Giữ chỗ", "shortcodes": [], "minutes": 75, "is_active": true},
  {"name": "Massage mặt, đắp mặt nạ", "shortcodes": ["msm", "matxa mat"], "minutes": 15, "is_active": true},
  {"name": "QA Test Service", "shortcodes": [], "minutes": 45, "is_active": false},
  {"name": "Tẩy tế bào chết da đầu", "shortcodes": ["tbc", "ttbc dau", "ttbc", "tbc da dau", "ttbc da dau", "tbc dau"], "minutes": 15, "is_active": true},
  {"name": "Tẩy tế bào chết da mặt", "shortcodes": ["ttbc", "tbc", "tbc mat", "ttbc mat", "ttbc da mat", "tbc da mat"], "minutes": 15, "is_active": true},
  {"name": "Ý 17", "shortcodes": ["y17"], "minutes": 90, "is_active": true},
  {"name": "Ý bầu bí", "shortcodes": ["ybb"], "minutes": 60, "is_active": true},
  {"name": "Ý dễ chịu", "shortcodes": ["ydc"], "minutes": 60, "is_active": true},
  {"name": "Ý ngủ một giấc", "shortcodes": ["yn1g", "ynmg"], "minutes": 90, "is_active": true},
  {"name": "Ý phục hồi", "shortcodes": ["yph"], "minutes": 60, "is_active": true},
  {"name": "Ý thêm tí", "shortcodes": ["cvg", "ms"], "minutes": 10, "is_active": true},
  {"name": "Ý vỗ nhẹ", "shortcodes": ["yvn"], "minutes": 30, "is_active": true},
  {"name": "Ý vội vàng", "shortcodes": ["yvv"], "minutes": 30, "is_active": true}].map(x => ({ ...x, id: x.name }));
const rr = (t, x) => readTitle(t, REAL, E, { ...o, ...x });
const owners = c => REAL.filter(x => x.is_active && x.shortcodes.includes(c)).map(x => x.id);
const CODES = [...new Set(REAL.flatMap(x => x.shortcodes))];
const CLEAR = CODES.filter(c => owners(c).length === 1), SHARED = CODES.filter(c => owners(c).length > 1);
test('danh sách thật: mọi mã, một mình và trong câu', () => {
  assert.deepEqual(SHARED, ['tbc', 'ttbc']);
  for (const c of CLEAR) for (const C of [c, c.toUpperCase()]) {
    const [id] = owners(c);
    const is = (t, want, pills) => { const r = rr(t); assert.deepEqual([r.name, r.guests, r.time, r.serviceIds, r.vague, r.marks.filter(m => m.type === 'service').map(m => t.slice(m.start, m.end))], [...want, null, pills], t); };
    is(`Lan ${C}`, ['Lan', null, null, [id]], [C]);
    is(`Lan 5h ${C} 2ng`, ['Lan', 2, '17:00', [id]], [C]);
    is(`Lan ${C} 5h`, ['Lan', null, '17:00', [id]], [C]);
    is(`Lan ${C}, 5h30`, ['Lan', null, '17:30', [id]], [C]);
    is(`2${C} 5h`, ['', 2, '17:00', [id]], [`2${C}`]);
    is(`Lan 2 ${C}`, ['Lan', 2, null, [id]], [`2 ${C}`]);
    const [other, oid] = id === 'Ý vỗ nhẹ' ? ['ydc', 'Ý dễ chịu'] : ['yvn', 'Ý vỗ nhẹ'];
    is(`Lan ${C}+${other} 5h`, ['Lan', null, '17:00', [id, oid]], [`${C}+${other}`]);
    is(`Lan ${other} + ${C} 5h`, ['Lan', null, '17:00', [oid, id]], [`${other} + ${C}`]);
    is(`2kl 1${other}+${C} 1${other}`, ['', 2, null, [oid, id]], [`1${other}+${C}`, `1${other}`]);
    assert.deepEqual(rr(`2kl 1${other}+${C} 1${other}`).perGuest, [[oid, id], [oid]], c);
  }
});
test('danh sách thật: chọn ở dòng dưới viết ra một mã đọc lại đúng, cho mọi dịch vụ', () => {
  for (const x of REAL.filter(y => y.is_active && y.shortcodes.length)) {
    const t = pickWord('Lan 5h', 'service', [x.id], y => rr(y));
    assert.deepEqual([rr(t).serviceIds, rr(t).vague], [[x.id], null], t);
  }
});
test('danh sách thật: "tbc" là hai dịch vụ → hỏi, không đoán', () => {
  const both = ['Tẩy tế bào chết da đầu', 'Tẩy tế bào chết da mặt'];
  for (const c of SHARED) for (const [t, name, guests, ids] of [[`Lan ${c} 5h`, 'Lan', null, []], [`Lan 2${c}`, 'Lan', 2, []], [`Lan ydc+${c}`, 'Lan', null, ['Ý dễ chịu']], [`Lan ${c}+ydc 5h`, 'Lan', null, ['Ý dễ chịu']]]) {
    const r = rr(t);
    assert.deepEqual([r.name, r.guests, r.serviceIds, r.vague.options, t.slice(r.vague.start, r.vague.end)], [name, guests, ids, both, c], t);
    assert.equal(r.marks.find(m => m.type === 'service').vague, true, t);
  }
  assert.deepEqual([clearCode(REAL, both[0]), clearCode(REAL, both[1]), clearCode(REAL, 'Ý dễ chịu'), clearCode(REAL, 'Giữ chỗ')], ['ttbc dau', 'tbc mat', 'ydc', 'Giữ chỗ']);
  assert.deepEqual([rr('Lan tbc mặt').serviceIds, rr('Lan tbc đầu').serviceIds], [[both[1]], [both[0]]]); // có dấu cũng được
});
test('danh sách thật: chữ gần giống thì không nhận bừa', () => {
  assert.deepEqual([rr('Lan ms').serviceIds, rr('Lan msm').serviceIds], [['Ý thêm tí'], ['Massage mặt, đắp mặt nạ']]);
  for (const t of ['Lan cb', 'Lan gc', 'Lan matxa', 'Lan qa', 'Lan yn1', 'Lan y1']) assert.deepEqual([rr(t).name, rr(t).serviceIds], [t, []], t);
  assert.deepEqual([rr('Lan qa test service').serviceIds, rr('Lan giữ chỗ').serviceIds], [[], []]);
  assert.deepEqual([rr('Ms Lan 5h').name, rr('Ms Lan 5h').serviceIds], ['Ms Lan', []]); // đầu dòng, ngay trước tên: là cách gọi
  assert.deepEqual([rr('ms 5h Lan').serviceIds, rr('Lan 5h ms').serviceIds], [['Ý thêm tí'], ['Ý thêm tí']]);
});
test('danh sách thật: gõ từng chữ thì nền không nháy', () => {
  for (const t of ['Lan tbc dau', 'Lan 1ydc+cb dc', 'Lan ydc+matxa mat', 'Lan ydc+ttbc da mat', 'Lan 1ydc + yn1g']) {
    const at = t.search(/tbc|1?ydc/) + (/1?ydc/.exec(t) || ['tbc'])[0].length;
    for (let i = at; i <= t.length; i++) assert.equal(rr(t.slice(0, i), { caret: i }).marks.length, 1, t.slice(0, i));
  }
});

test('ngày đã qua năm nay nhưng năm sau tới gần (trong 60 ngày): không hỏi (pm 26/12)', () => {
  const d = (t, today = '2026-12-26') => { const r = read(t, { today, now: 600 }); return [r.date, r.dateWas]; };
  assert.deepEqual(d('Lan 5/1 5h'), ['2027-01-05', null]);
  assert.deepEqual(d('Lan 24/2'), ['2027-02-24', null]); // đúng 60 ngày
  assert.deepEqual(d('Lan 25/2'), ['2027-02-25', '2026-02-25']);
  assert.deepEqual(d('Lan 25/12'), ['2027-12-25', '2026-12-25']);
});
test('ngày viết kiểu khác, hôm qua, tuần sau: hỏi ngày, không lặng lẽ thành hôm nay', () => {
  for (const [t, w] of [['Lan 25-12 5h', '25-12'], ['Lan 25-12-2026 5h', '25-12-2026'], ['Lan 25.12 5h', '25.12'], ['Lan hôm qua 5h', 'hôm qua'], ['Lan hom qua 5h', 'hom qua'], ['Lan 5h tuần sau', 'tuần sau'], ['Lan thứ 7 tuần sau 5h', 'tuần sau'], ['32/12 5h', '32/12']]) {
    const r = read(t);
    assert.ok(r.oddDate, t);
    assert.deepEqual([r.guest, r.time, t.slice(r.oddDate.start, r.oddDate.end), r.oddDate.typing], [/^Lan/.test(t) ? 'Lan' : '', '17:00', w, false], t);
  }
  assert.deepEqual([read('Lan 5.30').odd && 'giờ', read('Lan 5.30').oddDate], ['giờ', null]);
  for (const t of ['Lan 3-4 khách', 'A-Tuấn 5h', 'Lan 0909-123-456 5h', 'Lan Qua 5h', 'Lan - 5h']) assert.equal(read(t).oddDate, null, t);
});
test('"5h kém 15"', () => {
  for (const [t, v] of [['5h kém 15', '16:45'], ['5 giờ kém 10', '16:50'], ['1h kém 5', '12:55']]) assert.deepEqual(pick(`Lan ${t}`, 'name', 'time'), ['Lan', v], t);
});
test('các chữ phải giữ khi chọn khách: cả chữ chưa hiểu, theo thứ tự đã gõ', () => {
  const k = t => keptWords(t, read(t));
  assert.equal(k('31/2 5h'), '31/2 5h');
  assert.equal(k('Lan 5h75 mai ydc'), '5h75 mai ydc');
  assert.equal(k('hôm qua 5h 2ng'), 'hôm qua 5h 2ng');
  assert.equal(k('Lan 3h 4h'), '3h 4h');
  assert.equal(k('Lan 5h khách quen ydc sợ nước'), '5h khách quen ydc sợ nước', 'cụm chữ lạ thứ hai cũng còn');
  assert.equal(keptWords('31/2 2ng 5h', read('31/2 2ng 5h'), ['guests']), '31/2 5h');
});

test('chữ đã hiểu không tắt khi đang gõ chữ kế tiếp (pm 26/12)', () => {
  const typing = t => rr(t, { caret: t.length });
  const full = 'Lan mai 3h20 trang ydc 2ng thứ 7 cb 17';
  const from = full.indexOf('trang') + 5;
  for (let n = from; n <= full.length; n++) {
    const t = full.slice(0, n);
    assert.equal(typing(t).staffId, read('Lan 3h trang').staffId, t);
    assert.ok(typing(t).staffId, t);
  }
  for (const tail of ['2ng', '2 ng', '3 khách', 'thứ 7', 'ngày mai', 'cb 17', 'tbc dau', '28/12', 'sáng mai', '2 ydc', 'khách lạ', ...CODES]) for (let n = 1; n <= tail.length; n++) assert.ok(typing(`Lan 3h trang ${tail.slice(0, n)}`).staffId, tail.slice(0, n));
  // chữ sau không phải gõ tắt: giữ nhân viên, chỉ hỏi chữ đó (pm 26/12: "2ng Chi Bob")
  for (const x of ['anh', 'x']) { const t = `Lan 3h trang ${x}`, r = read(t); assert.deepEqual([typing(t).staffId, r.staffId, t.slice(r.stray.start, r.stray.end)], ['e1', 'e1', x]); }
});
test('"cuối tuần", "đầu tháng": hỏi ngày', () => {
  for (const [t, w] of [['Lan cuối tuần 5h', 'cuối tuần'], ['Lan cuoi tuan 5h', 'cuoi tuan'], ['Lan 5h cuối tuần sau', 'cuối tuần sau'], ['Lan đầu tháng 5h', 'đầu tháng'], ['Lan giữa tuần 5h', 'giữa tuần']]) {
    const r = read(t);
    assert.deepEqual([r.guest, r.time, r.oddDate && t.slice(r.oddDate.start, r.oddDate.end)], ['Lan', '17:00', w], t);
  }
  assert.equal(read('Lan Cuối 5h').oddDate, null);
});
test('"3-4 khách": hỏi mấy khách, không đoán', () => {
  for (const [t, w] of [['Lan 3-4 khách 5h', '3-4 khách'], ['Lan 3-4ng 5h', '3-4ng'], ['Lan 5h 3 hay 4 người', '3 hay 4 người'], ['Lan 3 hoặc 4 ng 5h', '3 hoặc 4 ng'], ['Lan 3–4 khách 5h', '3–4 khách'], ['3-4kl 5h', '3-4kl']]) {
    const r = read(t);
    assert.deepEqual([r.either.options, t.slice(r.either.start, r.either.end), r.time, r.oddDate], [[3, 4], w, '17:00', null], t);
    assert.equal(r.guest, /^Lan/.test(t) ? 'Lan' : '', t);
    assert.ok(r.marks.some(m => m.type === 'guests' && m.vague), t);
  }
  assert.equal(read('Lan 3-4kl 5h').here, true);
  assert.equal(read('Lan 3-4 khách, 3ng 5h').either, null); // gõ rõ sau đó thì theo chữ sau
  for (const t of ['Lan 4-3 khách 5h', 'Lan 3-3 khách', 'Lan 3-4 5h', 'Lan 3ng 5h', 'Lan 9-12 khách']) assert.equal(read(t).either, null, t);
  const r = read('Lan Anh 3-4 khách 5h', { customer: 'Lan Anh' });
  assert.equal('Lan Anh 3-4 khách 5h'.slice(r.either.start, r.either.end), '3-4 khách');
});
test('giờ gõ dở ("5h kém", "5h 7", "3h2"): vẫn sáng khi đang gõ, nhưng phải hỏi giờ khi lưu', () => {
  const t = 'Lan 5h kém';
  const done = read(t);
  assert.deepEqual([done.guest, done.time, done.odd && t.slice(done.odd.start, done.odd.end)], ['Lan', null, '5h kém']);
  assert.equal(read('Lan 5h kém trang').odd && 'hỏi', 'hỏi');
  assert.equal(read('Lan 5h kém 75').odd && 'hỏi', 'hỏi');
  for (const x of ['Lan 5h kém', 'Lan 5h kém ', 'Lan 5h kém 1', 'Lan 5h 7', 'Lan 3h2']) {
    const r = read(x, { caret: x.length });
    if (x !== 'Lan 5h kém 1') assert.equal(r.odd?.typing, true, x);
    assert.ok(r.marks.some(m => m.type === 'time'), x);
    assert.equal(r.guest, 'Lan', x);
  }
  assert.equal(read('Lan 5h kém 15', { caret: 13 }).odd, null);
  assert.equal(read('Lan 3h20', { caret: 8 }).odd, null);
});

const TITLES = ['Anh', 'Chị', 'Em', 'Cô', 'Chú', 'Bác', 'Bà', 'Ông', 'Bé', 'Dì', 'Cậu', 'A', 'C', 'E', 'Mr', 'Mrs', 'anh', 'chi'];
test('mã dịch vụ đứng sau Anh, Chị, Em, Cô… vẫn là dịch vụ (pm 26/12)', () => {
  for (const h of TITLES) for (const c of CODES) for (const C of [c, c.toUpperCase()]) for (const [t, name, time] of [[`Lan ${h} ${C} 5h`, `Lan ${h}`, '17:00'], [`Lan ${h} ${C}`, `Lan ${h}`, null], [`Lan 5h ${h} ${C}`, `Lan ${h}`, '17:00'], [`${h} ${C} 5h`, h, '17:00']]) {
    const r = rr(t), id = owners(c), m = r.marks.filter(x => x.type === 'service');
    assert.deepEqual([r.name, r.time, m.map(x => t.slice(x.start, x.end)), id.length === 1 ? r.serviceIds : r.vague?.options ?? null], [name, time, [C], id], t);
  }
  for (const h of TITLES) { const r = rr(`Lan ${h} ydc+cb17 5h`); assert.deepEqual([r.name, r.serviceIds], [`Lan ${h}`, [...owners('ydc'), ...owners('cb17')]], h); }
  assert.deepEqual([rr('Lan 5h trang anh ydc').serviceIds], [owners('ydc')]);
  assert.deepEqual([rr('Ms Lan Anh ydc 5h').name, rr('Lan Anh 2ydc 5h').guests], ['Ms Lan Anh', 2]);
});
test('ngày, khách lạ nói rõ sau Anh, Chị… cũng không vào tên', () => {
  for (const [x] of [['thứ 7'], ['cn'], ['t7'], ['chủ nhật'], ['ngày mai'], ['sáng mai'], ['hôm nay']]) {
    const r = rr(`Lan Anh ${x} 5h`);
    assert.deepEqual([r.name, r.date, r.time && 'có'], ['Lan Anh', rr(`Lan, ${x} 5h`).date, 'có'], x);
    assert.ok(r.date, x);
  }
  assert.deepEqual([rr('Lan Anh kl 5h').name, rr('Lan Anh kl 5h').here], ['Lan Anh', true]);
  assert.equal(rr('Lan Anh lúc 5h').name, 'Lan Anh');
  assert.deepEqual([rr('Chị Mốt 5h').name, rr('Chị Mai 5h').name, rr('Chị Trang 5h').name], ['Chị Mốt', 'Chị Mai', 'Chị Trang']); // là tên khách
});
test('"3~4ng", "2 3 khách", "3 - 4 khách": hỏi mấy khách', () => {
  for (const [t, w, o2] of [['Lan 3~4ng 5h', '3~4ng', [3, 4]], ['Lan 3 ~ 4 khách 5h', '3 ~ 4 khách', [3, 4]], ['Lan 2 3 khách 5h', '2 3 khách', [2, 3]], ['Lan 2 3ng 5h', '2 3ng', [2, 3]], ['Lan 3 - 4 khách 5h', '3 - 4 khách', [3, 4]], ['Lan 3 – 4ng 5h', '3 – 4ng', [3, 4]]]) {
    const r = rr(t);
    assert.deepEqual([r.name, r.time, r.either?.options, r.either && t.slice(r.either.start, r.either.end)], ['Lan', '17:00', o2, w], t);
  }
  for (const t of ['Lan 5h - 2ng', 'Lan 17/1 - 2ng', 'Lan cb 17 2ng', 'Lan 5h 30 2ng', 'Lan ydc - 2ng', 'Lan 5 giờ 2ng']) assert.deepEqual([rr(t).either, rr(t).guests, rr(t).name], [null, 2, 'Lan'], t);
});

test('"Lan Anh mai 5h", "Lan Anh trang 5h": có thể là tên → hỏi (chủ 26/12)', () => {
  const E3 = E.slice(0, 3), o3 = { ...o, now: 600 };
  const q = (t, x) => readTitle(t, REAL, E3, { ...o3, ...x });
  const u = (t, x) => { const r = q(t, x); return r.unclear && [t.slice(r.unclear.start, r.unclear.end), r.unclear.options.join()]; };
  for (const h of ['Anh', 'Chị', 'Em', 'Cô', 'anh', 'Bà']) {
    assert.deepEqual(u(`Lan ${h} mai 5h`), ['mai', 'date'], h);
    assert.deepEqual(u(`Lan ${h} trang 5h`), ['trang', 'staff'], h);
    assert.deepEqual(u(`Lan ${h} Trang 5h`), ['Trang', 'staff'], h);
    assert.deepEqual([q(`Lan ${h} mai 5h`).date, q(`Lan ${h} trang 5h`).staffId, q(`Lan ${h} mai 5h`).time], [null, null, '17:00'], h);
    for (const t of [`Lan ${h} 5h mai`, `Lan ${h} 5h trang`, `${h} Mai 5h`, `${h} trang 5h`, `Lan ${h}, trang 5h`, `Lan ${h} ngày mai 5h`]) assert.equal(u(t), null, t);
    assert.deepEqual([q(`Lan ${h} 5h mai`).date, q(`Lan ${h} 5h trang`).staffId], [q('Lan mai 5h').date, 'e1'], h);
  }
  for (const t of ['Lan mai 5h', 'Lan mai 3h20 trang ydc', 'Lan 3h chị trang', 'Lan Anh mai 5h 28/12', 'Lan Anh trang 5h vy ngọc', 'Lan Anh Trang Nhung 5h']) if (t !== 'Lan Anh trang 5h vy ngọc') assert.equal(u(t), null, t);
  assert.deepEqual([u('Lan Anh ngọc vy 5h'), u('Lan Anh mốt 5h'), u('Lan Anh thao 5h')], [['ngọc vy', 'staff'], ['mốt', 'date'], ['thao', 'staff']]);
  assert.deepEqual(readTitle('Lan Anh mai 5h', REAL, E, o3).unclear.options, ['date', 'staff']); // có nhân viên tên Mai
  assert.deepEqual([q('Lan Anh mai 5h').name, q('Lan Anh mai 5h').guest], ['Lan Anh mai', 'Lan Anh']); // tìm khách theo phần đã rõ
  assert.equal(q('Lan Anh mai 5h', { off: [{ start: 8, end: 11 }] }).unclear, null); // đã trả lời: là tên
  assert.deepEqual([q('Lan Anh mai trang 5h').staffId, q('Lan Anh mai ydc 5h').serviceIds.length], ['e1', 1]);
});
test('khách đã chọn từ danh sách mà chữ vẫn chưa rõ: vẫn hỏi', () => {
  const q = (t, customer, x) => readTitle(t, REAL, E.slice(0, 3), { ...o, customer, ...x });
  assert.deepEqual(q('Lan Anh mai 5h', 'Lan Anh').unclear, { options: ['date'], date: q('Mia mai 5h', 'Mia').date, staffId: null, start: 8, end: 11 });
  assert.deepEqual([q('Mia Trần mai 5h', 'Mia Trần').unclear, q('Mia Trần mai 5h', 'Mia Trần', { doubt: 'mai' }).unclear?.options], [null, ['date']]);
  assert.equal(q('Lan Anh 5h mai', 'Lan Anh').unclear, null);
  const t = 'Lan Anh mai 5h ydc';
  assert.equal(keptWords(t, rr(t)), 'mai 5h ydc');
});

const TODAY = [...E, { id: 'chi', name: 'Chi' }, { id: 'ly', name: 'Lý' }, { id: 'mi', name: 'Mị' }];
const rt = (t, x) => readTitle(t, REAL, TODAY, { ...o, ...x });
test('bốn lịch viết theo kiểu lễ tân hay gõ (chủ xác nhận câu 1, 26/12)', () => {
  const see = t => { const r = rt(t); return [r.name, r.time, r.guests, r.team || r.staffId, r.serviceIds, r.note, r.unclear, r.odd]; };
  assert.deepEqual(see('C Hiên 5h 2ng Chi - Lý ( ban công )'), ['C Hiên', '17:00', 2, ['chi', 'ly'], [], 'ban công', null, null]);
  assert.deepEqual(see('A Quang Minh 5h 2ng'), ['A Quang Minh', '17:00', 2, null, [], '', null, null]);
  assert.deepEqual(see('C Thanh Lam 5h 1ng yvv'), ['C Thanh Lam', '17:00', 1, null, owners('yvv'), '', null, null]);
  assert.deepEqual(see('Ms Ann 6h10 1ng Mị'), ['Ms Ann', '18:10', 1, 'mi', [], '', null, null]);
  const t = 'C Hiên 5h 2ng Chi - Lý ( ban công )';
  assert.deepEqual(rt(t).marks.map(m => [m.type, t.slice(m.start, m.end), m.old]), [['time', '5h', false], ['guests', '2ng', false], ['staff', 'Chi - Lý', false], ['note', '( ban công )', false]]);
});
test('nhiều nhân viên nối nhau: mỗi khách một người, theo thứ tự', () => {
  for (const j of ['Chi - Lý', 'Chi-Lý', 'chi-ly', 'Chi + Lý', 'Chi, Lý', 'Chi & Lý', 'Chi và Lý', 'Chi/Lý', 'Chi / Lý', 'Chi – Lý']) for (const t of [`C Hiên 5h 2ng ${j}`, `C Hiên 5h ${j} 2ng`, `C Hiên, ${j} 5h 2ng ydc`]) { const r = rt(t); assert.deepEqual([r.name, r.team, r.staffId, r.guests, r.unclear], ['C Hiên', ['chi', 'ly'], 'chi', 2, null], t); }
  assert.deepEqual([rt('Lan 5h 3ng Chi - Lý - Mị').team, rt('Lan 5h 2ng chị Trang - chị Chi').team, rt('Lan 5h 2ng Ngọc Vy - Lý').team], [['chi', 'ly', 'mi'], ['e1', 'chi'], ['e3', 'ly']]);
  assert.deepEqual([rt('Lan 5h Chi').team, rt('Lan 5h Chi - Chi').team, rt('Lan 5h Chi - Hoa').team, rt('Lan 5h Chi - Hoa').staffId], [null, null, null, 'chi']);
});
test('"Chi" là nhân viên ở chỗ của nhân viên, là cách gọi ở chỗ của tên khách', () => {
  const no = t => readTitle(t, REAL, TODAY.filter(e => e.name !== 'Mai'), o);
  assert.deepEqual([no('Lan 5h Chi mai').staffId, no('Lan 5h Chi mai').date, no('Lan 5h Chi mai').name], ['chi', no('Lan 5h mai').date, 'Lan']);
  assert.equal(rr('Lan 5h chi Mai').staffId, 'e4'); // có nhân viên tên Mai mà không có Chi: chị Mai
  for (const [t, name] of [['Chi Lan 5h', 'Chi Lan'], ['Chi Hiên 5h 2ng', 'Chi Hiên'], ['Chi 5h', 'Chi'], ['Lan Chi 5h', 'Lan Chi']]) assert.deepEqual([rt(t).name, rt(t).staffId], [name, null], t);
  assert.deepEqual([rr('Lan 5h chi trang').staffId, rr('Lan 5h chi trang').name], ['e1', 'Lan']); // không có nhân viên tên Chi: chị Trang
  assert.deepEqual(rt('Lan 5h chi trang').unclear.options, ['both', 'staff']);
});
test('chữ trong ngoặc là ghi chú, trừ khi cả ngoặc là gõ tắt', () => {
  for (const [t, name, note] of [['Lan 5h (ban công)', 'Lan', 'ban công'], ['Lan (khách quen) 5h', 'Lan', 'khách quen'], ['Lan(ban công) 5h', 'Lan', 'ban công'], ['Lan 5h ( phòng 2 ng )', 'Lan', 'phòng 2 ng'], ['Lan 5h (ban cô', 'Lan', 'ban cô'], ['Lan (vip) 5h (ban công)', 'Lan', 'vip, ban công']]) { const r = rt(t); assert.deepEqual([r.name, r.note, r.time, r.guests], [name, note, '17:00', null], t); }
  for (const t of ['Lan (5h)', 'Lan (5h 2ng)', 'Lan (5h, ydc)', 'Lan 5h ()', 'Lan 5h (']) assert.deepEqual([rt(t).name, rt(t).note, rt(t).time], ['Lan', '', '17:00'], t);
  const t = 'Lan Anh 5h ( ban công )', r = rt(t, { customer: 'Lan Anh' });
  assert.deepEqual([r.note, r.extra, r.marks.filter(m => m.type === 'note').map(m => t.slice(m.start, m.end))], ['ban công', '', ['( ban công )']]);
  assert.equal(keptWords(t, rt(t)), '5h ( ban công )');
});

const CN1 = ['Cường', 'Quyên', 'Ngân', 'Phượng', 'Hạnh'].map(name => ({ id: name, name })), CN2 = ['Chi', 'Đào', 'Mị', 'Lý', 'Na'].map(name => ({ id: name, name }));
const real = (t, x, who = [...CN1, ...CN2]) => { const r = readTitle(t, REAL, who, { ...o, ...x }); return [r.name, r.team || r.staffId, r.unclear && r.unclear.options.join()]; };
test('nhân viên tên ngắn: "Chi" và cách gọi Chị', () => {
  for (const [t, want] of [
    ['Chi Hiên 5h', ['Chi Hiên', null, null]], ['C Hiên 5h Chi', ['C Hiên', 'Chi', null]], ['C Hiên 5h chi', ['C Hiên', 'Chi', null]], ['Chị Chi 5h', ['Chị Chi', null, null]],
    ['C Hiên 5h chị Chi', ['C Hiên', 'Chi', null]], ['C Hiên 5h 2ng Chi', ['C Hiên', 'Chi', null]], ['Chi Na 5h', ['Chi Na', null, null]],
    ['C Hiên 5h 2ng chị Lý', ['C Hiên', 'Lý', null]], ['Lan Anh chi 5h', ['Lan Anh chi', null, 'staff']],
    ['Hiên 5h 2ng chi - ly', ['Hiên', ['Chi', 'Lý'], null]], ['Hiên 5h 2ng mi ly', ['Hiên', ['Mị', 'Lý'], null]], ['Hiên 5h 2ng ly chi', ['Hiên', ['Lý', 'Chi'], null]], ['Hiên 5h 2ng Chi - Lý - Na', ['Hiên', ['Chi', 'Lý', 'Na'], null]]
  ]) assert.deepEqual(real(t), want, t);
  for (const t of ['Hiên 5h 2ng chi ly', 'Hiên 5h chi na', 'Hiên 2ng Chi Lý 5h']) { const r = readTitle(t, REAL, CN2, o); assert.deepEqual([r.guest, r.staffId, r.unclear.options, r.unclear.team[0], t.slice(r.unclear.start, r.unclear.end).toLowerCase().slice(0, 4)], ['Hiên', null, ['both', 'staff'], 'Chi', 'chi '], t); }
});
test('nhân viên tên ngắn gõ không dấu: đúng chỗ thì nhận, chữ trong tên khách thì không', () => {
  for (const [typed, name] of [['mi', 'Mị'], ['ly', 'Lý'], ['dao', 'Đào'], ['ngan', 'Ngân'], ['cuong', 'Cường'], ['quyen', 'Quyên'], ['na', 'Na'], ['phuong', 'Phượng']]) {
    for (const t of [`Lan 5h ${typed}`, `Lan 5h 2ng ${typed} ydc`, `Lan, ${typed} 5h`]) assert.deepEqual(real(t), ['Lan', name, null], t);
    const C = typed[0].toUpperCase() + typed.slice(1);
    for (const t of [`${C} 5h`, `Ngoc ${typed} 5h`, `Ngoc ${C} 5h`, `C ${C} 5h`, `${C} Nguyen 5h`, `5h Ngoc ${C}`, `5h ${C} Nguyen`]) assert.deepEqual(real(t), [t.replace(/ ?5h ?/, ''), null, null], t);
    assert.equal(real(`Lan Anh ${typed} 5h`)[2], 'staff', typed);
  }
});
test('tên nhân viên ngắn trùng cách gọi khác: "Em"', () => {
  const who = [{ id: 'em', name: 'Em' }, { id: 'v', name: 'Na' }];
  assert.deepEqual([real('Lan 5h Em', {}, who), real('Em Lan 5h', {}, who), real('Lan 5h 2ng em na', {}, who)], [['Lan', 'em', null], ['Em Lan', null, null], ['Lan em na', null, 'both,staff']]);
});

const say = (t, word, as) => { const i = t.lastIndexOf(word); return { start: i, end: i + word.length, as }; };
test('câu trả lời được giữ đúng như đã chọn, không đọc lại từ chữ (pm 26/12)', () => {
  const t = 'Lan Anh mai 5h ydc', who = TODAY;
  const r = as => readTitle(t, REAL, who, { ...o, off: [say(t, 'mai', as)] });
  const staff = r({ type: 'staff', value: 'e4' }), date = r({ type: 'date', value: '2026-12-26' }), name = r({ type: 'name' });
  assert.deepEqual([staff.staffId, staff.date, staff.name, staff.unclear], ['e4', null, 'Lan Anh', null]);
  assert.deepEqual([date.staffId, date.date, date.name, date.unclear], [null, '2026-12-26', 'Lan Anh', null]);
  assert.deepEqual([name.staffId, name.date, name.name, name.unclear, name.stray], [null, null, 'Lan Anh mai', null, null]);
  const c = 'Hiên 5h 2ng chi ly';
  assert.deepEqual([readTitle(c, REAL, CN2, { ...o, off: [say(c, 'chi ly', { type: 'staff', value: 'Chi', team: ['Chi', 'Lý'] })] }).team, readTitle(c, REAL, CN2, { ...o, off: [say(c, 'chi ly', { type: 'staff', value: 'Lý' })] }).staffId], [['Chi', 'Lý'], 'Lý']);
  // gõ ở chỗ khác: còn nguyên; sửa chính chữ đó: đọc lại
  const as = { type: 'staff', value: 'e4' };
  assert.deepEqual(moveOff([say(t, 'mai', as)], t, `${t} 2ng`), [say(t, 'mai', as)]);
  assert.deepEqual(moveOff([say(t, 'mai', as)], t, `Chị ${t}`), [{ start: 12, end: 15, as }]);
  assert.deepEqual(moveOff([say(t, 'mai', as)], t, 'Lan Anh ma 5h ydc'), []);
});
test('đổi khách: các chữ còn lại giữ nguyên nghĩa đã hiểu', () => {
  const t = 'Lan Anh mai 5h', r = readTitle(t, REAL, TODAY, { ...o, off: [say(t, 'mai', { type: 'staff', value: 'e4' })] });
  assert.deepEqual(keptParts(t, r), { text: 'mai 5h', off: [{ start: 0, end: 3, as: { type: 'staff', value: 'e4' } }] });
  const k = keptParts('mai 5h', rr('mai 5h', { }));
  assert.deepEqual([k.text, k.off.map(x => x.as.type)], ['mai 5h', ['date']]);
});
test('chữ lạ đứng sau giờ hay số khách: hỏi là tên khách hay ghi chú', () => {
  const s = (t, x) => { const r = rr(t, x); return r.stray && [t.slice(r.stray.start, r.stray.end), r.stray.typing]; };
  for (const [t, w, guest] of [['Ms Ann 6h10 1ng Mị', 'Mị', 'Ms Ann'], ['Lan 5h trnag', 'trnag', 'Lan'], ['Lan 5h Thu Hà ydc', 'Thu Hà', 'Lan'], ['Lan 5h 2ng, gọi trước', 'gọi trước', 'Lan'], ['Lan 5h chị Hoa', 'chị Hoa', 'Lan'], ['Lan mai linh 5h', 'linh', 'Lan'], ['Lan 5h 2ng Hoa (ban công)', 'Hoa', 'Lan']]) {
    assert.deepEqual([s(t), rr(t).guest], [[w, false], guest], t);
    assert.ok(rr(t).marks.some(m => m.type === 'stray' && m.vague), t);
  }
  for (const t of ['5h Lan', '5h 2ng Thu Hà', 'Lan Hà 5h', 'Lan, Hà 5h', 'Lan 5h75', 'Lan 5h 31/2', 'Lan (vip) Hà 5h', 'Chị 5h Lan', 'Lan 5h Trang', 'Lan Anh mai 5h']) assert.equal(s(t), null, t);
  assert.deepEqual([s('Lan 5h yd', { caret: 9 }), rr('Lan 5h yd', { caret: 9 }).marks.length], [['yd', true], 1]); // đang gõ dở: chưa báo
  assert.equal(s('Lan Anh 5h Hoa', { customer: 'Lan Anh' }), null); // khách đã chọn: vào ghi chú như trước
  const t = 'Ms Ann 6h10 1ng Mị';
  const a = rr(t, { off: [say(t, 'Mị', { type: 'name' })] }), b = rr(t, { off: [say(t, 'Mị', { type: 'note' })] });
  assert.deepEqual([a.name, a.stray, a.note, b.name, b.stray, b.note], ['Ms Ann Mị', null, '', 'Ms Ann', null, 'Mị']);
});
test('"mai" một mình là ngày mai, chưa có tên khách; "Mai" viết hoa thì hỏi', () => {
  for (const t of ['mai', 'mai 3h', 'mai 2ng 3h ydc']) { const r = readTitle(t, REAL, CN2, o); assert.deepEqual([r.date, r.guest, r.unclear], ['2026-12-26', '', null], t); }
  for (const t of ['Mai', 'Mai 3h']) { const r = readTitle(t, REAL, CN2, o); assert.deepEqual([r.date, r.name, r.unclear?.options], [null, 'Mai', ['date']], t); }
  assert.equal(readTitle('Chị Mai 3h', REAL, CN2, o).unclear, null);
});
test('nhân viên gõ rời nhau: ai sáng thì lưu người đó', () => {
  const r = readTitle('Lan Mị 5h 2ng Lý, 6h', REAL, CN2, o);
  const t = 'Lan 5h Mị 2ng Lý', q = readTitle(t, REAL, CN2, o);
  assert.deepEqual([q.team, q.marks.filter(m => m.type === 'staff').map(m => m.old)], [['Mị', 'Lý'], [false, false]]);
  assert.equal(r.staffId, 'Lý');
});
test('mọi mã chung: chọn dịch vụ nào thì đúng dịch vụ đó được đọc lại', () => {
  for (const c of SHARED) for (const id of owners(c)) { const t = `Lan ${clearCode(REAL, id)} 5h`; assert.deepEqual([rr(t).serviceIds, rr(t).vague], [[id], null], t); }
});
test('có nhân viên tên Mai: "mai" sau giờ vẫn là ngày mai, không thành hai nhân viên', () => {
  for (const t of ['Lan Anh 7h30 mai trang', 'Lan Anh 5h trang mai', 'Lan 5h mai']) { const r = rr(t); assert.deepEqual([r.date, r.team, r.staffId], ['2026-12-26', null, t.includes('trang') ? 'e1' : null], t); }
  assert.deepEqual(rr('Lan 5h 2ng Mai - Trang').team, ['e4', 'e1']);
});

test('mọi thứ tự tên nhân viên, mọi cách nối: ai sáng thì được lưu, không thì hỏi và kể đủ tên (pm 26/12)', () => {
  let asked = 0, all = 0;
  const orders = names => names.flatMap(a => names.filter(b => b !== a).flatMap(b => [[a, b], ...names.filter(c => c !== a && c !== b).map(c => [a, b, c])]));
  const bare = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  for (const who of [CN1, CN2]) for (const names of orders(who.map(e => e.name))) for (const j of [' ', ' - ', '-', ' + ', ', ', ' & ', '/', ' và ']) for (const how of [x => x, bare]) for (const g of ['', ' 1ng', ' 2ng', ' 3ng']) {
    const t = `C Hiên 5h${g} ${names.map(how).join(j)}`, r = readTitle(t, REAL, who, o);
    const crew = r.unclear ? r.unclear.team : r.team || [r.staffId];
    assert.deepEqual([crew, r.guest, r.stray, r.dup], [names, 'C Hiên', null, null], t);
    if (r.unclear) { asked++; assert.ok(names.includes('Chi') && j === ' ', t); assert.equal(r.staffId, null, t); }
    all++;
  }
  assert.ok(asked > 0 && all > 5000);
  // nối lẫn lộn
  for (const [t, alt] of [['C Hiên 5h 2ng Chi Lý - Na', ['Lý', 'Na']], ['C Hiên 5h 2ng Chi Lý, Na', ['Lý', 'Na']], ['C Hiên 5h 3ng chi mị na', ['Mị', 'Na']]]) { const r = readTitle(t, REAL, CN2, o); assert.deepEqual([r.unclear.team, r.unclear.alt], [['Chi', ...alt], alt], t); }
  assert.deepEqual(readTitle('C Hiên 5h 3ng Na Chi Lý', REAL, CN2, o).unclear, { options: ['both', 'staff'], date: null, staffId: null, team: ['Na', 'Chi', 'Lý'], alt: ['Na', 'Lý'], titled: ['Lý'], start: 14, end: 23 });
});
test('nhân viên + chữ lạ: giữ nhân viên, chỉ hỏi chữ lạ', () => {
  const see = (t, x) => { const r = readTitle(t, REAL, CN2, { ...o, ...x }); return [r.team || r.staffId, r.stray && t.slice(r.stray.start, r.stray.end)]; };
  assert.deepEqual([see('C Hiên 5h 2ng Chi Bob'), see('C Hiên 5h 2ng Na Bob ydc'), see('C Hiên 5h 2ng Mị Lý Bob'), see('C Hiên 5h 2ng Bob Chi')], [['Chi', 'Bob'], ['Na', 'Bob'], [['Mị', 'Lý'], 'Bob'], [null, 'Bob Chi']]);
  const t = 'C Hiên 5h 2ng Na Chi Lý';
  assert.deepEqual(see(t, { off: [say(t, 'Lý', { type: 'name' })] }), [['Na', 'Chi'], null]);
  const u = 'C Hiên 5h 2ng Bob Chi';
  assert.deepEqual(see(u, { off: [say(u, 'Bob', { type: 'name' })] }), ['Chi', null]);
});
test('một người gõ hai lần: hỏi người thứ hai', () => {
  for (const [t, word, crew] of [['C Hiên 5h 2ng Chi Chi', 'Chi', 'Chi'], ['C Hiên 5h 2ng Na - Na', 'Na', 'Na'], ['C Hiên 5h Lý 2ng ly', 'ly', 'Lý'], ['C Hiên 5h 3ng Mị Lý Mị', 'Mị', ['Mị', 'Lý']]]) {
    const r = readTitle(t, REAL, CN2, o);
    assert.deepEqual([r.unclear, r.dup && t.slice(r.dup.start, r.dup.end), r.dup?.start === t.lastIndexOf(word), r.team || r.staffId], [null, word, true, crew], t);
  }
});
test('chọn "Không hẹn trước" mà chữ còn chưa rõ: vẫn hỏi', () => {
  const q = (t, doubt) => readTitle(t, REAL, CN1, { ...o, doubt }).unclear?.options;
  assert.deepEqual([q('kl hạnh 5h', 'hạnh'), q('kl hạnh 5h'), q('kl mai 5h', 'mai')], [['staff'], undefined, ['date']]);
});

// ---- Người kiểm thử 26/12 ----
test('quá 10 khách gõ bằng một số: là số khách, không phải tên', () => {
  const g = t => { const r = rr(t); return [r.name, r.guests, r.here, r.time]; };
  assert.deepEqual(g('Lan 12 khách 5h mai'), ['Lan', 12, false, '17:00']);
  assert.deepEqual(g('11kl ydc'), ['', 11, true, null]);
  for (const t of ['Lan 11ng', 'Lan 11 người', 'Lan 9-11 khách', 'Lan 11ydc', 'Lan 11 ydc']) assert.deepEqual(g(t).slice(0, 2), ['Lan', 11], t);
  assert.deepEqual([g('Lan 120 khách')[1], g('Lan 120ydc')[1], g('15 khách lạ')[1]], [120, 120, 15]);
  assert.deepEqual([g('Lan 10 khách')[1], g('Lan 0ng')[1], g('Lan 0909123456')[0]], [10, null, 'Lan 0909123456']);
});
test('chữ chỉ thời gian đã hiểu thì không ở lại trong tên khách', () => {
  const g = (t, x) => { const r = rr(t, x); return [r.name, r.date, r.time, r.serviceIds.length, r.stray]; };
  assert.deepEqual(g('Lan bây giờ ydc'), ['Lan', o.today, null, 1, null]);
  assert.deepEqual(g('Lan ngay bây giờ'), ['Lan', o.today, null, 0, null]);
  assert.deepEqual(g('bay gio kl ydc'), ['', o.today, null, 1, null]);
  for (const [t, time] of [['Lan tối nay 7h', '19:00'], ['Lan 7h tối nay', '19:00'], ['Lan toi nay 7h', '19:00'], ['Lan chiều nay 5h', '17:00'], ['Lan sáng nay 9h', '09:00'], ['Lan trưa nay 11h', '11:00'], ['Lan trưa nay 12h', '12:00'], ['Lan trưa nay 1h', '13:00'], ['Lan tối hôm nay 7h', '19:00']]) assert.deepEqual(g(t), ['Lan', o.today, time, 0, null], t);
  for (const [t, time] of [['Lan tối 7h', '19:00'], ['Lan Anh chiều 5h', '17:00'], ['Lan sáng 9h', '09:00'], ['Lan trưa 11h', '11:00'], ['Lan 11h trưa', '11:00'], ['Lan chieu 5h30', '17:30'], ['tối 7h Lan', '19:00'], ['Lan tối lúc 7h', '19:00']]) assert.deepEqual([rr(t).name, rr(t).date, rr(t).time], [/Anh/.test(t) ? 'Lan Anh' : 'Lan', null, time], t);
  for (const [t, date] of [['Lan tối mốt 7h', '2026-12-27'], ['Lan 7h tối mốt', '2026-12-27'], ['Lan tối thứ 7 7h', '2026-12-26'], ['Lan tối 28/12 7h', '2026-12-28'], ['Lan tối ngày mai 7h', '2026-12-26']]) assert.deepEqual([rr(t).name, rr(t).date, rr(t).time], ['Lan', date, '19:00'], t);
  assert.ok(rr('Lan tối qua 7h').oddDate, 'đã qua: hỏi ngày');
  assert.deepEqual(['Anh Sang 5h', 'Chị Sáng 5h', 'Văn Sáng 5h', 'Sang 5h'].map(t => rr(t).name), ['Anh Sang', 'Chị Sáng', 'Văn Sáng', 'Sang'], 'Sang / Sáng là tên người');
  for (const full of ['Lan 5h trang tối nay', 'Lan 5h trang bây giờ']) for (let i = 13; i <= full.length; i++) assert.equal(rr(full.slice(0, i), { caret: i }).stray?.typing ?? true, true, full.slice(0, i));
  const t = 'Lan tối nay 7h', k = keptParts(t, rr(t));
  assert.deepEqual(rr(`Mia ${k.text}`, { off: k.off.map(x => ({ ...x, start: x.start + 4, end: x.end + 4 })) }).time, '19:00', 'đổi khách: vẫn là buổi tối');
});
test('"C Thuỷ" → "Chị Thuỷ", "A Hoàng Bảo" → "Anh Hoàng Bảo" (chủ 26/12)', async () => {
  const { bothTitles, fullTitle } = await import('./quickTitle.js');
  for (const [t, v] of [['C Thuỷ', 'Chị Thuỷ'], ['c thuỷ', 'Chị thuỷ'], ['C. Thuỷ', 'Chị Thuỷ'], ['C.Thuỷ', 'Chị Thuỷ'], ['A Hoàng Bảo', 'Anh Hoàng Bảo'], ['a. Bảo', 'Anh Bảo'], ['A Đức', 'Anh Đức']]) assert.equal(fullTitle(t), v, t);
  for (const t of ['Ms Liz', 'Chị Thuỷ', 'Anh Bảo', 'C', 'A', 'C 2', 'Lan C Thuỷ', 'Cô Thuỷ', 'An', 'Á Châu', 'E Lan', '']) assert.equal(fullTitle(t), t, t);
  assert.deepEqual(bothTitles('C Thuỷ'), ['Chị Thuỷ', 'C Thuỷ']);
  assert.deepEqual(bothTitles('Chị Thuỷ'), ['Chị Thuỷ', 'C Thuỷ']);
  assert.deepEqual(bothTitles('chi thuy'), ['chi thuy', 'C thuy']);
  assert.deepEqual(bothTitles('Anh Bảo'), ['Anh Bảo', 'A Bảo']);
  for (const t of ['Lan', 'Ms Liz', 'Chị', 'Chi', '0909', '']) assert.deepEqual(bothTitles(t), [t], t);
});
test('nói buổi mà không nói giờ: phải hỏi giờ, không tự thành bây giờ (người kiểm thử 26/12)', () => {
  for (const t of ['Lan tối nay ydc', 'Lan chiều nay ydc', 'Lan sáng nay', 'Lan tối thứ 7 ydc', 'kl tối nay ydc Trang', 'Lan tối ydc', 'tối ydc Lan', 'Lan Anh tối ydc', 'Lan tối ydc hôm nay', 'Lan tối mai ydc', 'Lan tối hôm nay']) { const r = rr(t); assert.deepEqual([r.time, r.needTime, r.name], [null, true, /^kl/.test(t) ? '' : /Anh/.test(t) ? 'Lan Anh' : 'Lan'], t); }
  for (const t of ['Lan bây giờ ydc', 'Lan hôm nay ydc', 'Lan ydc', 'Lan tối nay 7h', 'Lan tối 7h', 'Lan mai ydc', 'kl ydc Trang']) assert.equal(rr(t).needTime, false, t);
  assert.deepEqual([rr('Lan tối 2ng 7h').time, rr('Lan tối 2ng 9h').time], ['19:00', '21:00']);
  assert.deepEqual(['Chị Sáng ydc', 'Văn Sáng ydc', 'Lan Chiều ydc', 'Sang ydc'].map(t => rr(t).name), ['Chị Sáng', 'Văn Sáng', 'Lan Chiều', 'Sang'], 'viết hoa sau tên, hoặc sau Anh / Chị: vẫn là tên');
  const t = 'Lan Anh tối nay ydc'; assert.equal(rr(t, { customer: 'Lan Anh' }).needTime, true);
});
test('chữ buổi / ngày / giờ trong lời dặn: ở lại nguyên chữ, không sáng, không đổi lịch (người kiểm thử 26/12)', () => {
  const see = (t, x) => { const r = rr(t, x); return [r.guest, r.date, r.time, r.needTime, r.stray && t.slice(r.stray.start, r.stray.end)]; };
  const D = '2026-12-26';
  for (const n of ['phòng tối', 'phong toi', 'tối về sớm', 'toi ve som', 'chiều bay', 'chieu bay', 'sáng da', 'bay thứ 7', 'thứ 7 bay', 'thu 7 bay', 'chủ nhật bay', 'bay chu nhat', 'cn bay', 't7 bay', 'bay mốt', 'mai bay', 'nay mệt', 'hôm nay sinh nhật', 'tối nay bay', 'bay tối thứ 7', 'bay 28/12', 'bay 5h chiều', '5h chiều bay', 'tuần sau bay', 'hôm qua đau lưng', 'đau từ hôm qua', 'hom qua chua tra tien', 'tối qua mất ngủ'])
    assert.deepEqual(see(`Lan 10h mai ydc ${n}`), ['Lan', D, '10:00', false, n], n);
  assert.deepEqual(see('Lan 5h mai ydc sáng da'), ['Lan', D, '17:00', false, 'sáng da']);
  for (const n of ['phòng tối', 'phong toi', 'tối về sớm', 'mai bay', 'bay thứ 7']) { assert.deepEqual(see(`Lan ydc ${n}`), ['Lan', null, null, false, n], n); assert.deepEqual(see(`kl ydc Trang ${n}`), ['', null, null, false, n], n); }
  assert.deepEqual(see('Lan 10h mai bay thứ 7'), ['Lan', D, '10:00', false, 'bay thứ 7'], 'không có dịch vụ cũng vậy');
  const t = 'Lan Anh 10h mai ydc phòng tối', r = rr(t, { customer: 'Lan Anh' });
  assert.deepEqual([r.time, r.extra], ['10:00', 'phòng tối'], 'khách đã chọn: vào ghi chú');
  assert.deepEqual([rr('Lan 10h mai ydc (phòng tối)').note, rr('Lan 10h mai ydc (phòng tối)').time], ['phòng tối', '10:00']);
  const a = rr('Lan 10h mai ydc phòng tối', { off: [{ start: 16, end: 25, as: { type: 'note' } }] });
  assert.deepEqual([a.note, a.name, a.time], ['phòng tối', 'Lan', '10:00']);
});
test('đứng cạnh giờ / ngày, hoặc ngay sau tên hay số khách: vẫn là giờ của lịch', () => {
  const D = '2026-12-26';
  for (const [t, date, time] of [['Lan 7h tối', null, '19:00'], ['Lan tối 7h', null, '19:00'], ['Lan ydc tối 7h', null, '19:00'], ['Lan ydc 10h mai', D, '10:00'], ['Lan ydc mai 10h', D, '10:00'], ['Lan 5h ydc mai', D, '17:00'], ['Lan 5h ydc mai trang', D, '17:00'], ['Lan 5h ydc thứ 7', D, '17:00'], ['Lan ydc 10h mai về sớm', D, '10:00'], ['Lan 10h tối mai', D, '22:00']]) assert.deepEqual([rr(t).guest, rr(t).date, rr(t).time], ['Lan', date, time], t);
  for (const t of ['Lan tối ydc', 'Lan toi ydc', 'Lan 2ng tối ydc', 'kl tối ydc Trang', 'Lan tối mai ydc', 'Lan ydc tối mai']) assert.equal(rr(t).needTime, true, t);
  assert.deepEqual([rr('Anh Phong tối 7h').name, rr('kl ydc chị Hà').name, rr('kl ydc chị Hà').stray], ['Anh Phong', 'chị Hà', null]);
  const full = 'Lan 5h ydc mai trang'; for (let i = 14; i <= full.length; i++) assert.equal(rr(full.slice(0, i), { caret: i }).date, D, full.slice(0, i));
  assert.deepEqual(['Lan tối nay ydc', 'Lan chiều nay', 'Lan trưa mai', 'Lan sáng mai', 'Lan tối ydc', 'Lan tối nay 7h', 'Lan mai'].map(t => rr(t).partFrom), ['18:00', '13:00', '11:00', '06:00', '18:00', null, null]);
});
// Câu trả lời: áp off của lựa chọn đó rồi đọc lại
const answer = (t, key, value, x = {}) => { const a = rr(t, x)[key]; return rr(t, { ...x, off: [...(x.off || []), ...(a.options.find(o => o.value === value)?.off || a.rest)] }); };
test('trong lời dặn sau dịch vụ có ngày mà chưa gõ ngày nào: báo ra để hỏi (chủ 26/12)', () => {
  const see = (t, x) => { const r = rr(t, x), d = r.dayAsk; return d && [d.word, d.options.map(o => o.value), d.typed, r.date, r.oddDate]; };
  for (const [t, word, ...days] of [['Lan 5h ydc mai về sớm', 'mai về sớm', '2026-12-26'], ['Lan ydc mai về sớm', 'mai về sớm', '2026-12-26'], ['kl ydc Trang mai bay', 'mai bay', '2026-12-26'], ['Lan 5h ydc mốt bay', 'mốt bay', '2026-12-27'], ['Lan 5h ydc thứ 7 về quê', 'thứ 7 về quê', '2026-12-26'], ['Lan 5h ydc thu 7 ve que', 'thu 7 ve que', '2026-12-26'],
    ['Lan 5h ydc bay thứ 7', 'bay thứ 7', '2026-12-26'], ['Lan 5h ydc chiều mai bay', 'chiều mai bay', '2026-12-26'], ['Lan 5h ydc chieu mai bay', 'chieu mai bay', '2026-12-26'], ['Lan 5h ydc sinh nhật 5/1', 'sinh nhật 5/1', '2027-01-05'], ['Lan 5h ydc 28/12 khách quen', '28/12 khách quen', '2026-12-28'], ['Lan 5h ydc ngày 7 bay', 'ngày 7 bay', '2027-01-07'],
    ['Lan 5h ydc, cn bay', 'cn bay', '2026-12-27'], ['Lan 5h ydc tuần sau bay', 'tuần sau bay'], ['Lan 5h ydc bay tuần sau', 'bay tuần sau'], ['Lan 5h ydc cuối tuần đi chơi', 'cuối tuần đi chơi']]) assert.deepEqual(see(t), [word, days, false, null, null], t);
  for (const t of ['Lan 5h mai ydc thứ 7 về quê', 'Lan 5h mai ydc mốt bay', 'Lan 5h 28/12 ydc tuần sau bay', 'Lan 5h ydc mai', 'Lan 5h ydc phòng tối', 'Lan 5h ydc về sớm', 'Lan 5h ydc mai trang', 'Mai 5h ydc', 'Lan ydc 10h mai về sớm']) assert.equal(rr(t).dayAsk, null, t);
  const t = 'Lan Anh 5h ydc mai về sớm'; assert.equal(see(t, { customer: 'Lan Anh' })[0], 'mai về sớm');
  const linked = answer(t, 'dayAsk', null, { customer: 'Lan Anh' }); assert.deepEqual([linked.note, linked.extra, linked.dayAsk, linked.date], ['mai về sớm', '', null, null], 'khách đã chọn: vị trí tính theo cả dòng');
  const u = 'Lan 5h ydc mai về sớm', day = answer(u, 'dayAsk', '2026-12-26'), note = answer(u, 'dayAsk', null);
  assert.deepEqual([day.date, day.dayAsk, u.slice(day.stray.start, day.stray.end)], ['2026-12-26', null, 'về sớm']);
  assert.deepEqual([note.date, note.dayAsk, note.stray, note.note, note.name], [null, null, null, 'mai về sớm', 'Lan']);
});
test('một dòng một ngày: ngày thứ hai không tự thắng, phải hỏi, ngày không chọn ở lại lời dặn (pm, người kiểm thử 26/12)', () => {
  const D = { sat: '2026-12-26', sun: '2026-12-27', thu: '2026-12-31' };
  for (const [t, a, b, noteA, noteB] of [['Lan ydc 5h thứ 5 mai về sớm', D.thu, D.sat, 'mai về sớm', 'thứ 5'], ['Lan ydc 5h thu 5 mai ve som', D.thu, D.sat, 'mai ve som', 'thu 5'], ['Lan mai thứ 5 5h ydc', D.sat, D.thu, 'thứ 5', 'mai'], ['Lan 5h ydc mai cn', D.sat, D.sun, 'cn', 'mai'], ['Lan 10h mai bay cn', D.sat, D.sun, 'bay cn', 'mai bay'], ['Lan ydc 5h mai bay cn', D.sat, D.sun, 'bay cn', 'mai bay'], ['Lan 5h mai cn ydc', D.sat, D.sun, 'cn', 'mai']]) {
    const r = rr(t), last = rr(t).dayAsk;
    assert.ok(last?.typed, t);
    assert.deepEqual([r.guest, last.options.map(o => o.value)], ['Lan', [a, b]], t);
    const x = answer(t, 'dayAsk', a), y = answer(t, 'dayAsk', b);
    assert.deepEqual([x.date, x.dayAsk, x.note, x.guest, x.time], [a, null, noteA, 'Lan', r.time], `${t}: ngày đầu`);
    assert.deepEqual([y.date, y.dayAsk, y.note, y.guest], [b, null, noteB, 'Lan'], `${t}: ngày sau`);
  }
  const two = rr('Lan 5h ydc mai về sớm 28/12').dayAsk; assert.deepEqual([two.typed, two.options.map(o => o.value)], [false, [D.sat, '2026-12-28']], 'cả hai đều trong lời dặn: hỏi cả hai, và ngày đang hiện');
  for (const [t, d] of [['Lan mai 26/12 5h', D.sat], ['Lan thứ 7 mai 5h', D.sat], ['Lan thứ 7 ngày 2/1 5h ydc', '2027-01-02'], ['Lan 5h ydc thứ 7, 2/1', '2027-01-02'], ['Lan 10h mai ydc thứ 5 bay', D.sat]]) assert.deepEqual([rr(t).date, rr(t).dayAsk, rr(t).guest], [d, null, 'Lan'], t);
});
test('một dòng một giờ: giờ thứ hai, hoặc buổi đứng rời, không tự đổi giờ đã gõ mà phải hỏi', () => {
  for (const [t, a, b, noteA, noteB] of [['Lan ydc 5h mai 7h phải về', '17:00', '19:00', '7h phải về', '5h'], ['Lan 3h 4h ydc', '15:00', '16:00', '4h', '3h'], ['Lan ydc 10h mai tối về sớm', '10:00', '22:00', 'tối về sớm', ''], ['Lan ydc 10h mai toi ve som', '10:00', '22:00', 'toi ve som', ''],
    ['Lan 10h mai tối khách quen ydc', '10:00', '22:00', 'tối khách quen', ''], ['Lan tối mai bay ydc 10h', '10:00', '22:00', '', ''], ['Lan không ăn tối 10h mai ydc', '10:00', '22:00', '', ''], ['Lan khong an toi 10h mai ydc', '10:00', '22:00', '', ''], ['Lan ydc 5h 12 Lý Tự Trọng', '17:12', '17:00', '', '12 Lý Tự Trọng']]) {
    const r = rr(t);
    assert.deepEqual([r.time, r.timeAsk?.options.map(o => o.value)], [a, [a, b]], t);
    const x = answer(t, 'timeAsk', a), y = answer(t, 'timeAsk', b);
    assert.deepEqual([x.time, x.timeAsk, x.note, x.date, x.guest], [a, null, noteA, r.date, r.guest], `${t}: giờ đầu`);
    assert.deepEqual([y.time, y.timeAsk, y.note, y.date, y.guest], [b, null, noteB, r.date, r.guest], `${t}: giờ sau`);
  }
  for (const [t, time] of [['Lan 7h tối', '19:00'], ['Lan tối 7h', '19:00'], ['Lan tối mai 7h', '19:00'], ['Lan 10h tối mai', '22:00'], ['Lan tối mai, 10h', '22:00'], ['Lan 5h mai chiều ydc', '17:00'], ['Lan 10h mai tối', '22:00'], ['Lan 10h mai toi ydc', '22:00'], ['Lan 10h ydc tối mai', '22:00'], ['Lan tối mai ydc 10h', '22:00'], ['Lan tối mai Trang 9h', '21:00'], ['Lan mai tối 2ng 9h', '21:00'], ['Lan toi mai ydc 10h', '22:00'], ['Lan 10h ydc tối', '22:00'], ['Lan 10h Trang tối nay', '22:00'], ['Lan 7h ydc tối mai', '19:00'], ['Lan 5h 12 ydc Trang', '17:12'], ['Lan 5h12 Lý Tự Trọng', '17:12'], ['Lan 5h 30 phút chị Hoa', '17:30'], ['Lan 5h 30 chiều chị Hoa', '17:30'], ['Lan 10h sáng mai ydc tối bay', '10:00'], ['Lan 10h mai ydc bay 5h chiều', '10:00'], ['Lan 10h mai ydc tối về sớm', '10:00'], ['An tối 10h mai', '22:00'], ['Lan 5h 17h', '17:00']]) assert.deepEqual([rr(t).time, rr(t).timeAsk], [time, null], t);
  const t = 'Lan Anh 10h mai tối về sớm', x = answer(t, 'timeAsk', '10:00', { customer: 'Lan Anh' }); assert.deepEqual([x.time, x.note, x.extra], ['10:00', 'tối về sớm', ''], 'khách đã chọn');
});
test('"ngày 7", "mùng 7", "7 tháng 1": là ngày, không bao giờ là số khách; ngày không có thật thì hỏi (người kiểm thử 26/12)', () => {
  const J = '2027-01-07';
  for (const [t, date] of [['Lan ngày 7 5h ydc', J], ['Lan ngay 7 5h ydc', J], ['Lan 5h ngày 7 ydc', J], ['Lan ngày 7, 5h ydc', J], ['Lan 5h mùng 7 ydc', J], ['Lan 5h mung 7 ydc', J], ['Lan 5h mồng 7 ydc', J], ['Lan 5h ngày mùng 7 ydc', J], ['Lan ngày 7 tháng 1 5h ydc', J], ['Lan 5h 7 tháng 1 ydc', J], ['Lan 5h 7 thang 1 ydc', J], ['Lan 5h ngày 7/1 ydc', J], ['Lan 5h ngày 7 tháng sau ydc', J], ['Lan 5h ngày 7 tháng 1 năm 2027 ydc', J],
    ['Lan 5h 12 tháng 1 ydc', '2027-01-12'], ['Lan 5h ngày 25 ydc', '2026-12-25'], ['Lan 5h ngày 31 ydc', '2026-12-31'], ['Lan 5h ngày 24 ydc', '2027-01-24'], ['Lan tối ngày 7 5h ydc', J]]) assert.deepEqual([rr(t).name, rr(t).date, rr(t).time, rr(t).guests, rr(t).oddDate, rr(t).dayAsk, rr(t).timeAsk], ['Lan', date, '17:00', null, null, null, null], t);
  assert.deepEqual([rr('Lan ngày 7 ydc').date, rr('Lan ngày 7 ydc').guests, rr('Lan mùng 7 3ng ydc').guests], [J, null, 3]);
  for (const [t, bad] of [['Lan 5h ngày 32 ydc', 'ngày 32'], ['Lan 5h ngày 31 tháng 2 ydc', 'ngày 31 tháng 2'], ['Lan 5h 31 tháng 2 ydc', '31 tháng 2'], ['Lan 5h mùng 0 ydc', 'mùng 0'], ['Lan 5h ngày 31/2 ydc', 'ngày 31/2'], ['Lan 5h ngày 7 tháng 13 ydc', 'ngày 7 tháng 13']]) { const r = rr(t); assert.deepEqual([r.date, r.guests, r.guest, r.stray, r.oddDate && t.slice(r.oddDate.start, r.oddDate.end)], [null, null, 'Lan', null, bad], t); }
  for (const t of ['Lan 3 ngày 2 đêm', 'Lan bầu 7 tháng 2ng', 'Lan bầu 7 tháng 5h ydc']) assert.equal(rr(t).date, null, t);
});
test('"thứ 7 này", ngày đã qua, "mot" không dấu, chữ cuối đã gõ xong (người kiểm thử 26/12)', () => {
  const D = '2026-12-26';
  for (const t of ['Lan thứ 7 này 5h ydc', 'Lan 5h ydc thứ 7 này', 'Lan thu 7 nay 5h ydc', 'Lan thứ 7 tuần này 5h ydc', 'Lan 5h ydc thu 7 tuan nay', 'Lan t7 này 5h ydc']) assert.deepEqual([rr(t).date, rr(t).name, rr(t).dayAsk, rr(t).oddDate, rr(t).time], [D, 'Lan', null, null, '17:00'], t);
  assert.equal(rr('Lan tối thứ 7 này ydc 10h').time, '22:00');
  for (const t of ['Lan 5h ydc đau từ hôm qua', 'Lan 5h ydc hôm qua chưa trả tiền', 'Lan 5h ydc hom qua chua tra tien', 'Lan 5h ydc tối qua mất ngủ']) { const r = rr(t); assert.deepEqual([r.date, r.dayAsk, r.oddDate, t.slice(r.stray.start, r.stray.end)], [null, null, null, t.slice(11)], t); }
  assert.ok(rr('Lan hôm qua 5h').oddDate, 'ngay sau tên: vẫn hỏi ngày');
  for (const t of ['Lan mot 5h ydc', 'Lan 5h mot ydc', 'Lan 5h ydc mot']) { const r = rr(t); assert.deepEqual([r.unclear?.options, r.unclear?.date, r.date], [['date'], '2026-12-27', null], t); }
  for (const t of ['Lan 5h mot khach ydc', 'Chi Mot 5h ydc', 'Mot 5h ydc']) assert.equal(rr(t).unclear, null, t);
  // Đang gõ thì "bay" còn có thể thành "bây giờ"; bấm Tạo lịch (không còn con trỏ) thì là chữ đã xong
  for (const t of ['Lan 5h ydc mai bay', 'Lan 5h ydc chiều mai bay', 'Lan 5h ydc chủ nhật bay', 'kl ydc Trang mai bay', 'Lan 5h ydc mai k', 'Lan 5h ydc mai th', 'Lan 5h ydc mai tr', 'Lan 5h ydc mai l', 'Lan 5h ydc mai chu', 'Lan 5h ydc mai cu']) assert.ok(rr(t).dayAsk && !rr(t).dayAsk.typing, t);
  for (const [today, t, date] of [['2027-01-31', 'Lan ngày 29 5h', null], ['2027-01-31', 'Lan ngày 28 5h', '2027-02-28'], ['2027-01-31', 'Lan ngày 31 5h', '2027-01-31'], ['2027-02-05', 'Lan ngày 30 5h', null], ['2026-12-31', 'Lan ngày 30 5h', '2027-01-30']]) assert.deepEqual([rr(t, { today }).date, !!rr(t, { today }).oddDate], [date, !date], `${today} ${t}`);
});
test('xét cuối trên dòng chữ gốc: chữ trông như ngày / giờ mà chưa hiểu thì hỏi, không lặng lẽ thành tên hay ghi chú (code-review 26/12)', () => {
  const D = '2026-12-26', S = '2026-12-27';
  for (const [t, ...days] of [['Lan mai/mốt 3h', D, S], ['Lan mai-mốt 3h', D, S], ['Lan t7-cn 3h', D, S], ['Lan t7/cn 3h', D, S], ['Lan thứ 7-cn 3h', D, S], ['Lan thứ 7/chủ nhật 3h', D, S], ['Lan 26/12-27/12 3h', D, S], ['Lan 26-27/12 3h', D, S], ['Lan ngày 26-27 3h', D, S], ['Lan 26 hoặc 27/12 3h', D, S], ['Lan 26, 27/12 3h', D, S], ['Lan ngày 26 hoặc 27 3h', D, S],
    ['Lan mai 28-12 3h', D, '2026-12-28'], ['Lan mai 3h ydc 28.12', D, '2026-12-28'], ['Lan mai 3h ydc 31/2', D], ['Lan mai 31-2 3h', D], ['Lan 31/2 ngày 26 3h', D], ['Lan mai t7/cn 3h', D, S]]) {
    const r = rr(t); assert.deepEqual([r.dayAsk?.typed, r.dayAsk?.options.map(o => o.value), r.time, r.guest.split(' ')[0]], [true, days, '15:00', 'Lan'], t);
    for (const d of days) { const x = answer(t, 'dayAsk', d); assert.deepEqual([x.date, x.dayAsk, x.oddDate, x.name], [d, null, null, 'Lan'], `${t} → ${d}`); }
  }
  assert.equal(answer('Lan mai 3h ydc 31/2', 'dayAsk', D).note, '31/2');
  for (const [t, ...hours] of [['Lan mai 5h 6h75', '17:00'], ['Lan 5h hoặc 6 mai', '17:00', '18:00'], ['Lan 5 hoặc 6h mai', '17:00', '18:00'], ['Lan mai 5h 6h-7h', '17:00', '18:00', '19:00'], ['Lan 3h/4h', '15:00', '16:00']]) {
    const r = rr(t); assert.deepEqual(r.timeAsk?.options.map(o => o.value), hours, t);
    for (const h of hours) { const x = answer(t, 'timeAsk', h); assert.deepEqual([x.time, x.timeAsk, x.odd, x.name], [h, null, null, 'Lan'], `${t} → ${h}`); }
  }
  for (const t of ['Lan 3h-4h', 'Lan 8-9h mai', 'Lan mai 6h75']) assert.ok(rr(t).odd, `${t}: mở màn chọn giờ`);
  for (const t of ['Lan 31/2 5h', 'Lan 28-12 5h', 'Lan 45-12 5h']) assert.ok(rr(t).oddDate, `${t}: mở lịch`);
  // Không hỏi: số nhà, số phòng, số điện thoại, số lần; tên nối gạch ngang; tên dính ngày giờ thì tách
  for (const t of ['Lan 5h mai ydc số 12/5 Lý Tự Trọng', 'Lan 5h mai phòng 3-4', 'Lan 5h mai ydc 0909 12.12.12', 'Lan 5h mai ydc 090-123-4567', 'Lan 5h mai ydc 2-3 lần', 'Lan Mai-Linh 5h mai', 'Lan 5h mai Trang-Na 2ng', 'Lan-5h mai', 'Lan mai-5h ydc', 'Lan-mai 5h', 'Lan mai 26-12 5h', 'Lan 5h mai (t7 hoặc cn)', 'Lan 5h mai (mai/mốt)', 'Lan 5h mai (31/2)']) { const r = rr(t); assert.deepEqual([r.date, r.time, r.dayAsk, r.timeAsk, r.odd, r.oddDate], [D, '17:00', null, null, null, null], t); }
  // Một ngày hai buổi
  for (const [t, a, b] of [['Lan sáng mai chiều mai 3h', '03:00', '15:00'], ['Lan tối mai sáng mai 10h', '22:00', '10:00'], ['Lan tối mai 10h sáng', '10:00', '22:00']]) assert.deepEqual(rr(t).timeAsk?.options.map(o => o.value), [a, b], t);
});
test('"6 rưỡi", chữ thiếu dấu cách, "nay hoặc mai", "28 hoặc 29" (code-review 26/12)', () => {
  const D = '2026-12-26', S = '2026-12-27';
  for (const [t, date, time] of [['Lan 6 rưỡi ydc', null, '18:30'], ['Lan lúc 6 rưỡi ydc', null, '18:30'], ['Lan 6 ruoi ydc', null, '18:30'], ['Lan 6rưỡi ydc', null, '18:30'], ['Lan mai 6 rưỡi ydc', D, '18:30'], ['Lan chiều 6 rưỡi ydc', null, '18:30'], ['Lan 9 rưỡi sáng mai ydc', D, '09:30'], ['Lan tối 7 rưỡi mai ydc', D, '19:30'],
    ['Lan thứ7 5h', D, '17:00'], ['Lan thu7 5h', D, '17:00'], ['Lan mai5h ydc', D, '17:00'], ['Lan mai5h30 ydc', D, '17:30'], ['Lan 5hmai ydc', D, '17:00'], ['Lan ngày7 5h ydc', '2027-01-07', '17:00'], ['Lan mùng7 5h ydc', '2027-01-07', '17:00'], ['Lan tối7h ydc', null, '19:00'], ['Lan 7htối mai ydc', D, '19:00'], ['Lan ngàymai 5h', D, '17:00'], ['Lan tốimai 7h', D, '19:00'], ['Lan chủnhật 5h', S, '17:00'], ['Lan cn5h', S, '17:00']]) {
    const r = rr(t); assert.deepEqual([r.name, r.date, r.time, r.guests, r.dayAsk, r.timeAsk], ['Lan', date, time, null, null, null], t);
  }
  assert.deepEqual([rr('Lan 13 rưỡi').time, rr('Lan Mai5h').name, rr('Lan bầu 6 tháng rưỡi 5h').time], [null, 'Lan Mai', '17:00']);
  for (const [t, a, b] of [['Lan nay hoặc mai 5h', '2026-12-25', D], ['Lan mai hoặc nay 5h', D, '2026-12-25'], ['Lan hôm nay/ngày mai 5h', '2026-12-25', D], ['Lan nay/mai 5h', '2026-12-25', D], ['Lan 28 hoặc 29 5h', '2026-12-28', '2026-12-29'], ['Lan ydc 28 hay 29 5h', '2026-12-28', '2026-12-29'], ['Lan mai5h mốt', D, S]]) {
    assert.deepEqual(rr(t).dayAsk?.options.map(o => o.value), [a, b], t);
    for (const d of [a, b]) { const x = answer(t, 'dayAsk', d); assert.deepEqual([x.date, x.dayAsk, x.name, x.time], [d, null, 'Lan', '17:00'], `${t} → ${d}`); }
  }
  assert.equal(answer('Lan mai/mốt 5h', 'dayAsk', D).note, 'mốt', 'ngày không chọn ở lại ghi chú');
  assert.deepEqual(rr('Lan 5 hoặc 6 mai').timeAsk.options.map(o => o.value), ['17:00', '18:00']);
  assert.deepEqual([rr('Lan 5h mai ydc uống 2 hoặc 3 ly').dayAsk, rr('Lan 2 hoặc 3 khách 5h').either?.options], [null, [2, 3]]);
  // "mai5h": câu trả lời ở chữ "mai" còn khi thêm dấu cách ở cuối, mất khi gõ dính thêm vào nó
  const off = [{ start: 4, end: 7, as: { type: 'date', value: D } }];
  assert.deepEqual([moveOff(off, 'Lan mai5h mốt', 'Lan mai5h mốt ').length, moveOff(off, 'Lan mai 5h', 'Lan maix 5h').length], [1, 0]);
});
test('"ydc/yvv", số điện thoại +84, số nhà 45/3 (người kiểm thử 26/12)', () => {
  assert.deepEqual([read('Lan 5h ydc/yvv').serviceIds, read('Lan 5h ydc/yvv').name], [read('Lan 5h ydc+yvv').serviceIds, 'Lan']);
  assert.equal(read('Lan 5h ydc/yvv').serviceIds.length, 2);
  const t = 'Lan 5h ydc +84 901 234 567', r = rr(t); assert.deepEqual([r.serviceIds.length, r.guests, r.dayAsk, r.stray, r.phone.digits, t.slice(r.phone.start, r.phone.end)], [1, null, null, null, '+84901234567', '+84 901 234 567']); // số điện thoại của khách, không hỏi là gì (chủ 27/12)
  const h = rr('Lan 5h mai ydc 45/3 Trần Phú'); assert.deepEqual([h.dayAsk, h.oddDate, h.date], [null, null, '2026-12-26']);
  assert.ok(rr('Lan 5h mai ydc 31/2').dayAsk);
});
test('khách tên Thu, và các tên cũng là chữ ngày giờ (code-review 26/12)', () => {
  const D = '2026-12-26', THU = '2026-12-31';
  for (const t of ['Chị Thu', 'chị Thu', 'chi thu', 'C Thu', 'A Thu', 'Cô Thu', 'Chú Thu', 'Em Thu', 'Bé Thu', 'Ms Thu', 'Mr Thu', 'Anh Thu', 'Thu', 'thu', 'Lan Thu']) {
    for (const [rest, time, guests] of [['6 rưỡi ydc', '18:30', null], ['2 người 5h ydc', '17:00', 2], ['5 giờ ydc', '17:00', null], ['2ng 5h', '17:00', 2], ['5h ydc', '17:00', null]]) { const r = rr(`${t} ${rest}`); assert.deepEqual([r.name, r.date, r.time, r.guests, r.dayAsk], [t, null, time, guests, null], `${t} ${rest}`); }
    const q = `${t} 5 6h ydc`, r = rr(q); assert.deepEqual([r.dayAsk?.options.map(o => o.value), r.time], [[THU], '18:00'], q);
    const y = answer(q, 'dayAsk', THU), n = answer(q, 'dayAsk', null);
    assert.deepEqual([y.name, y.date, y.time, y.dayAsk], [t, THU, '18:00', null], q); assert.deepEqual([n.name, n.date, n.note, n.dayAsk], [t, null, '5', null], q);
  }
  for (const [t, name] of [['Lan thu 5 6h', 'Lan'], ['thu 5 Lan 6h', 'Lan'], ['Thu 5 Lan 6h', 'Lan'], ['Lan 6h thu 5', 'Lan'], ['Chị Thu thứ 5 6h', 'Chị Thu'], ['Chị Thu thu 5 6h', 'Chị Thu'], ['kl thu 5 6h', '']]) assert.deepEqual([rr(t).name, rr(t).date, rr(t).time, rr(t).dayAsk], [name, THU, '18:00', null], t);
  assert.deepEqual([rr('Chị Thu Ba 5h').name, rr('Chị Thu Ba 5h').date], ['Chị Thu Ba', null]);
  for (const n of ['Mai', 'Sáng', 'Sang', 'Trưa', 'Chiều', 'Tối', 'Nay', 'Mốt', 'Chi', 'Thu']) {
    assert.deepEqual([rr(`Chị ${n} 5h ydc`).name, rr(`Chị ${n} 5h ydc`).date, rr(`Chị ${n} 5h ydc`).time], [`Chị ${n}`, null, '17:00'], n);
    assert.deepEqual([rr(`Chị ${n} mai 5h ydc`).name, rr(`Chị ${n} mai 5h ydc`).date, rr(`Chị ${n} mai 5h ydc`).time], [`Chị ${n}`, D, '17:00'], `${n} mai`);
  }
  for (const n of ['Sáng', 'Tối', 'Mốt']) assert.deepEqual([rr(`Ms ${n} mai 5h ydc`).name, rr(`Ms ${n} mai 5h ydc`).date, rr(`Ms ${n} mai 5h ydc`).serviceIds.length], [`Ms ${n}`, D, 1], '"ms" cũng là một mã');
  assert.deepEqual([rr('Chị Chiều nay 5h').name, rr('Chị Tối nay 7h').name], ['Chị Chiều', 'Chị Tối']);
  assert.deepEqual(rr('Lan Mốt 5h').unclear?.options, ['date'], 'tên hay ngày: hỏi');
  assert.equal(rr('Lan mốt 5h').date, '2026-12-27');
});
test('giờ dính vào tên, mã, số khách; "5 hoặc 6 ydc" (code-review 26/12)', () => {
  for (const [t, name, time, guests] of [['Lan5h ydc', 'Lan', '17:00', null], ['Lan 5hydc', 'Lan', '17:00', null], ['Lan 5h30ydc', 'Lan', '17:30', null], ['Lan ydc5h', 'Lan', '17:00', null], ['Lan ydc5h30', 'Lan', '17:30', null], ['Lan 2ng5h ydc', 'Lan', '17:00', 2], ['Lan 5h2ng ydc', 'Lan', '17:00', 2], ['2kl5h ydc', '', '17:00', 2], ['Thảo5h ydc', 'Thảo', '17:00', null]]) { const r = rr(t); assert.deepEqual([r.name, r.time, r.guests, r.serviceIds.length], [name, time, guests, 1], t); }
  for (const [t, name, date, guests] of [['Lan mai2ng 5h ydc', 'Lan', '2026-12-26', 2], ['Lan mai 5hydc', 'Lan', '2026-12-26', null], ['Lan5g mai ydc', 'Lan', '2026-12-26', null], ['Lan5:00 mai ydc', 'Lan', '2026-12-26', null]]) assert.deepEqual([rr(t).name, rr(t).date, rr(t).guests, rr(t).time], [name, date, guests, '17:00'], t);
  assert.deepEqual([rr('Lan 5hVy ydc', {}).time, rr('Lan 5hTrang ydc').staffId !== null], ['17:00', true]);
  for (const t of ['Lan cb17x5h ydc', 'Lan a5:30 ydc', 'Lan x5hz9 ydc']) assert.ok(rr(t).odd, t);
  assert.ok(rr('Lan mai3x 5h ydc').dayAsk);
  for (const t of ['Lan2 5h', 'Linh 2k3 5h', 'Lan 5h ydc phòng7', 'Lan 5h ydc 2hop kem', 'Lan 5h ydc 50ml']) assert.deepEqual([rr(t).time, rr(t).timeAsk, rr(t).dayAsk, rr(t).odd, rr(t).oddDate], ['17:00', null, null, null, null], t);
  const m = rr('Lan mai 5 hoặc 6 ydc'); assert.deepEqual([m.guests, m.date, m.timeAsk.options.length], [null, '2026-12-26', 2]);
  assert.deepEqual([rr('Lan 5h 2hộp').time, rr('Lan 5h 2hộp').timeAsk, rr('Lan 5h cb17').time], ['17:00', null, '17:00']);
  const t = 'Lan 5 hoặc 6 ydc'; assert.deepEqual([rr(t).guests, rr(t).timeAsk.options.map(o => o.value), rr(t).serviceIds.length], [null, ['17:00', '18:00'], 1]);
  for (const h of ['17:00', '18:00']) { const x = answer(t, 'timeAsk', h); assert.deepEqual([x.time, x.guests, x.name, x.timeAsk, x.odd], [h, null, 'Lan', null, null], h); }
  assert.deepEqual([rr('Lan 5h 2 hoặc 3 ydc').either?.options, rr('Lan 5h 2 hoặc 3 ydc').serviceIds.length], [[2, 3], 1]);
});

// Chủ 28/12: "Chi Lily 2139 book nhung" không chọn nhân viên Nhung. Tên và số bịa
const EB = [{ id: 'n', name: 'Nhung' }, { id: 'c', name: 'Chi' }, { id: 't', name: 'Trang' }, { id: 'm', name: 'Mai' }];
const rb = (t, x) => readTitle(t, S, EB, { ...o, ...x });
test('"book" ngay trước tên nhân viên: chọn người đó, không vào tên khách; "Chi" đầu dòng vẫn là chị', () => {
  for (const t of ['Chi Lily 2139 book nhung', 'Chi Lily 2139 Book Nhung', 'Chi Lily 2139 book chị nhung']) {
    const r = rb(t);
    assert.deepEqual([r.staffId, r.name, r.phone.digits, r.phone.name, r.team, r.stray, r.unclear], ['n', 'Chi Lily 2139', '2139', 'Chi Lily', null, null, null], t);
  }
  const r = rb('Chi Lily 2139 book nhung 5h ydc');
  assert.deepEqual([r.staffId, r.time, r.serviceIds, r.phone.name], ['n', '17:00', ['s1'], 'Chi Lily']);
  for (const t of ['book nhung 5h ydc', 'book chị nhung 5h ydc']) assert.deepEqual([rb(t).staffId, rb(t).name, rb(t).time], ['n', '', '17:00'], t);
  assert.deepEqual([rb('Lan 5h ydc book nhung').staffId, rb('Lan 5h ydc book nhung').name], ['n', 'Lan']);
  assert.deepEqual(rb('Lan 2ng book nhung và trang').team, ['n', 't']);
  assert.equal(rb('Lan 5h book chi').staffId, 'c');
  assert.deepEqual(rb('Lan book chi nhung').unclear.options, ['both', 'staff']); // Chi và Nhung, hay chị Nhung: hỏi như cũ
});
test('số điện thoại đi cùng "book nhung": không khách, một khách, nhiều khách', () => {
  const typed = rb('Chi Lily 2139 book nhung').phone, kh = (id, name, phone) => ({ id, name, phone });
  const lily = kh('1', 'Chị Lily', '0900 002 139'), hoa = kh('2', 'Chị Hoa', '0900 213 900'), other = kh('3', 'Chị Lily', '0911 002 139');
  assert.equal(choose(typed, { rows: [] }).kind, 'none');
  assert.deepEqual([choose(typed, { rows: [lily] }).kind, choose(typed, { rows: [lily] }).customer], ['pick', lily]);
  assert.deepEqual(choose(typed, { rows: [hoa, lily] }).customer, lily);
  assert.equal(choose(typed, { rows: [lily, other] }).kind, 'ask');
  // khách đã chọn rồi: chữ còn lại không thành ghi chú
  const r = rb('Chị Lily book nhung', { customer: 'Chị Lily' });
  assert.deepEqual([r.staffId, r.extra], ['n', '']);
  assert.equal(withWord('Chị Lily book nhung', r.marks, 'staff', ''), 'Chị Lily');
});
test('"book" không đứng trước tên nhân viên: như cũ', () => {
  for (const t of ['Lan book', 'Lan book nhu', 'Lan book phòng', 'book Lan nhung']) assert.deepEqual([rb(t).name, rb(t).staffId], [t, null], t);
  assert.deepEqual([rb('Lan book mai 5h').name, rb('Lan book mai 5h').date, rb('Lan book mai 5h').staffId], ['Lan book', '2026-12-26', null]);
  const t = 'Lan book nhung', off = [{ start: 9, end: 14 }]; // bấm tắt "nhung"
  assert.deepEqual([rb(t, { off }).name, rb(t, { off }).staffId], [t, null]);
});
test('đổi hoặc bỏ nhân viên sau chữ "book"', () => {
  const t = 'Chi Lily 2139 book nhung 5h', { marks } = rb(t);
  assert.equal(withWord(t, marks, 'staff', 'Trang'), 'Chi Lily 2139 book Trang 5h');
  assert.equal(rb('Chi Lily 2139 book Trang 5h').staffId, 't');
  assert.equal(withWord(t, marks, 'staff', ''), 'Chi Lily 2139 5h');
});
