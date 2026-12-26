import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catAt, catFrame, revealDelays, timeline } from './checkInMotion.js';
import { changedBy, checkInText, dayKey, freezeRows, landing, mergeCheckedIn, needsBars } from './checkInLanding.js';

// Check-in từ Home (docs/booking-rules.md › "Check-in from Home", chủ chốt 25/12)
const at = (t, mode) => catFrame(t, mode);

test('mèo: ô nét đứt mờ thành xanh, mắt nhìn tên, nhìn xuống, rồi mới bay', () => {
  assert.equal(at(0).green, 0);
  assert.equal(at(170).green, 1);
  assert.ok(at(200).ears > 0.5);
  assert.ok(at(390).eyes[0].cx > 9.5, 'nhìn sang tên');
  assert.ok(at(530).eyes[0].cy > 15.5, 'nhìn xuống');
  assert.equal(at(489).fly, 0);
  assert.ok(at(720).fly > 0.4 && at(720).fly < 0.6);
  assert.equal(at(950).fly, 1);
});

test('đáp xuống: hết tai, hết mắt, dấu ✓ hiện, rồi mờ thành ảnh', () => {
  assert.ok(at(1140).ears < 0.01);
  assert.ok(at(1050).eyes[0].rx < 0.02);
  assert.equal(at(1010).check, 0);
  assert.equal(at(1240).check, 1);
  assert.equal(at(1480).opacity, 1);
  assert.equal(at(1700).opacity, 0);
});

test('bay nhẹ như bản đã duyệt: lệch tối đa 4px, giãn 5%', () => {
  const all = Array.from({ length: 200 }, (_, i) => at(490 + i * 2.3));
  assert.ok(Math.max(...all.map(f => f.sway)) <= 4.001 && Math.max(...all.map(f => f.sway)) > 3.9);
  assert.ok(Math.max(...all.map(f => f.scaleY)) <= 1.0501);
  assert.ok(at(1000).scaleY === 1, 'đáp không bẹp');
});

test('khách không hiện ở đâu: không bay, thành ✓ tại chỗ rồi dòng mới khép', () => {
  const T = timeline('place');
  for (let t = 0; t <= T.end; t += 10) assert.equal(at(t, 'place').fly, 0);
  assert.equal(at(T.swap, 'place').check, 1);
  assert.ok(timeline('row').swap === 480 && T.swap > timeline('row').swap);
  assert.ok(T.toast >= T.swap);
});

test('nhóm: khách khác hiện dần sau +200, +340, rồi mỗi khách +140; tổng không quá 700', () => {
  assert.deepEqual(revealDelays(1), [880]);
  assert.deepEqual(revealDelays(4), [880, 1080, 1220, 1360]);
  const many = revealDelays(10);
  assert.equal(many.length, 10);
  assert.equal(many.at(-1), 1580);
  assert.ok(many.every((d, i) => !i || d > many[i - 1]));
});

const row = (id) => ({ booking: { id } });
const sections = { unassigned: [{ rows: [row('c')] }], serving: [{ rows: [row('x')] }, { rows: [row('b'), row('a')] }] };

test('chỗ đáp: khách đầu tiên từ trên xuống; các khách khác theo thứ tự trên màn', () => {
  assert.deepEqual(landing(sections, ['a']), { at: 'staff', ids: ['a'] });
  assert.deepEqual(landing(sections, ['a', 'b', 'c']), { at: 'unassigned', ids: ['c', 'b', 'a'] });
  assert.deepEqual(landing(sections, ['a', 'zz']), { at: 'staff', ids: ['a'] });
  assert.deepEqual(landing(sections, ['zz']), { at: null, ids: [] });
});

test('đang check-in: tải lại dữ liệu giữa chừng không làm dòng nhảy; bỏ giữ thì theo dữ liệu mới', () => {
  const old = { id: 'a', status: 'confirmed' };
  const fresh = [{ id: 'a', status: 'arrived' }, { id: 'b', status: 'confirmed' }];
  assert.deepEqual(freezeRows(fresh, { a: old }), [old, fresh[1]]);
  assert.equal(freezeRows(fresh, {}), fresh);
});

test('lịch vừa check-in thay lịch cũ, giữ hồ sơ khách mà trả lời check-in không có', () => {
  const list = [{ id: 'a', status: 'confirmed', customers: { name: 'Lan' } }, { id: 'b' }];
  const next = mergeCheckedIn(list, [{ id: 'a', status: 'arrived', start_time: '15:00' }, { id: 'zz' }]);
  assert.deepEqual(next, [{ id: 'a', status: 'arrived', start_time: '15:00', customers: { name: 'Lan' } }, { id: 'b' }]);
});

test('thông báo sau check-in', () => {
  assert.equal(checkInText('Chị Lan', 1), 'Đã check-in Chị Lan');
  assert.equal(checkInText('Chị Hoa', 3), 'Đã check-in nhóm Chị Hoa (3 người)');
});

test('khung chờ ở Home: chỉ khi ngày + chi nhánh đang xem chưa tải; tải lại đúng ngày đó thì giữ các dòng', () => {
  const today = dayKey('2026-12-25', 'b1');
  assert.equal(needsBars(null, today), true);
  assert.equal(needsBars(today, today), false);
  assert.equal(needsBars(today, dayKey('2026-12-26', 'b1')), true);
  assert.equal(needsBars(today, dayKey('2026-12-25', 'b2')), true);
  assert.equal(dayKey('2026-12-25', ''), '2026-12-25|');
});

// Chủ chốt 26/12: mèo luôn bay tới đúng chỗ của khách, khuất thì bay ra ngoài màn; không cuộn trang, không mờ sớm.
// Màn cao 740, thanh nổi "+" bắt đầu ở 640.
const flight = (to) => Array.from({ length: 173 }, (_, i) => ({ t: i * 10, f: at(i * 10), p: catAt([30, 200], to, at(i * 10)) }));

test('dòng thấp, nằm dưới thanh nổi: mèo đáp đúng chỗ, không bị kéo lên trên thanh', () => {
  for (const { t, f, p } of flight([30, 690])) {
    if (t >= 950) assert.deepEqual(p, [30, 690], `${t} ms`);
    if (t >= 170 && t <= 1480) assert.equal(f.opacity, 1, `không mờ sớm, ${t} ms`);
  }
});

test('dòng ngoài màn (dưới hoặc đã cuộn qua phía trên): mèo bay hẳn ra tới đúng chỗ, không dừng ở mép', () => {
  assert.deepEqual(flight([30, 1500]).at(-1).p, [30, 1500]);
  assert.deepEqual(flight([30, -300]).at(-1).p, [30, -300]);
  const down = flight([30, 1500]).filter(x => x.t >= 570).map(x => x.p[1]);
  assert.ok(down.every((y, i) => !i || y >= down[i - 1]), 'bay một mạch, không khựng');
  assert.ok(flight([30, 1500]).some(x => x.p[1] > 740 && x.f.opacity === 1), 'còn rõ lúc ra khỏi màn');
});

test('mèo chỉ đáp vào khách mà lần check-in này đã đổi, không vào khách đã tới từ trước hay vừa được máy khác check-in', () => {
  const before = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(changedBy(before, [{ id: 'a' }]).map(b => b.id), ['a']);
  assert.deepEqual(changedBy(before, [{ id: 'b' }, { id: 'a' }, { id: 'z' }]).map(b => b.id), ['a', 'b']);
  assert.deepEqual(changedBy(before, []).map(b => b.id), ['a', 'b'], 'máy chủ không kèm lịch → coi như tất cả');
});
