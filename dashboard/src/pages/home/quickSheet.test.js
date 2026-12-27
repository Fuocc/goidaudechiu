import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_MS, draftAlive, guestRow, peekAt, restAt } from './quickSheet.js';

const sheet = 728, peek = peekAt(728, 800);
const from = (stage, y, v = 0) => restAt({ stage, y, v, peek, sheet });

test('nấc giữa: còn thấy đúng 40% màn', () => assert.equal(sheet - peek, 320));
test('kéo từ trên: nhẹ thì về chỗ cũ, xuống một nấc, kéo tới đáy mới đóng', () => {
  assert.equal(from('full', 40), 'full');
  assert.equal(from('full', 150), 'peek');
  assert.equal(from('full', 30, 900), 'peek');
  assert.equal(from('full', 200, 3000), 'peek'); // vuốt mạnh cũng không nhảy qua nấc giữa
  assert.equal(from('full', 200, -600), 'full'); // đổi ý, hất lên
  assert.equal(from('full', 700), 'close');
});
test('kéo từ nấc giữa: xuống nữa là đóng, lên là mở hết', () => {
  assert.equal(from('peek', peek + 10), 'peek');
  assert.equal(from('peek', peek + 90), 'close');
  assert.equal(from('peek', peek + 10, 900), 'close');
  assert.equal(from('peek', peek - 90), 'full');
  assert.equal(from('peek', peek - 10, -900), 'full');
});
test('nháp hết hạn sau 5 phút, và chỉ của chi nhánh đó', () => {
  const d = { branch: 'b1', until: 1000 + DRAFT_MS };
  assert.equal(DRAFT_MS, 300000);
  assert.deepEqual([draftAlive(d, 'b1', 1000 + DRAFT_MS - 1), draftAlive(d, 'b1', 1000 + DRAFT_MS), draftAlive(d, 'b2', 1001), draftAlive(null, 'b1', 0)], [true, false, false, false]);
});

test('nháp còn sau khi trang tải lại: cất trong thẻ trình duyệt, hết 5 phút thì bỏ', async () => {
  const { keepDraft, keptDrafts } = await import('./quickSheet.js');
  const box = new Map(), store = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  const d = { title: { text: 'Lan 5h' }, note: 'x', branch: 'b1', until: 1000 };
  keepDraft(store, d);
  assert.deepEqual(keptDrafts(store, 999), [d]);
  assert.deepEqual(keptDrafts(store, 1000), []);
  assert.equal(box.size, 0);
  keepDraft(store, d); keepDraft(store, null);
  assert.deepEqual(keptDrafts(store, 1), []);
  store.setItem('yoi.quickDraft', '{hỏng');
  assert.deepEqual(keptDrafts(store, 1), []);
  assert.deepEqual(keptDrafts(null, 1), []);
  keepDraft({ setItem() { throw new Error('chặn'); } }, d); // trình duyệt chặn: chỉ mất phần cất
});

// ---- Bản thật: gửi gì, và máy chủ có lưu đúng không ----
test('gửi đi: khách nào chưa có dịch vụ thì là "Giữ chỗ"; không khác nhau thì không gửi danh sách riêng', async () => {
  const { guestServices } = await import('./quickSheet.js');
  assert.deepEqual(guestServices([['a', 'b'], [], ['c']], 3, 'gc'), [['a', 'b'], ['gc'], ['c']]);
  assert.deepEqual(guestServices([['a']], 2, 'gc'), [['a'], ['gc']]);
  assert.equal(guestServices(null, 2, 'gc'), undefined);
  assert.equal(guestServices([['a'], []], 2, undefined), undefined, 'không có dịch vụ Giữ chỗ → không gửi danh sách máy chủ sẽ từ chối');
});
test('lịch lưu xong có khớp với lúc bấm Tạo lịch không', async () => {
  const { savedAsAsked } = await import('./quickSheet.js');
  const row = (employee_id, services, status = 'confirmed') => ({ employee_id, status, service_list: services.map(service_id => ({ service_id })) });
  const ask = { guests: 2, staff: ['vy', null], services: [['a'], ['b', 'c']], arrived: false };
  assert.equal(savedAsAsked(ask, [row('vy', ['a']), row('mai', ['b', 'c'])]), true, 'khách để trống: ai cũng được');
  assert.equal(savedAsAsked(ask, [row('mai', ['a']), row('vy', ['b', 'c'])]), false);
  assert.equal(savedAsAsked(ask, [row('vy', ['a']), row('mai', ['a'])]), false, 'máy chủ cũ: mọi khách cùng dịch vụ');
  assert.equal(savedAsAsked(ask, [row('vy', ['a']), row('mai', ['c', 'b'])]), false, 'sai thứ tự');
  assert.equal(savedAsAsked(ask, row('vy', ['a'])), false, 'thiếu khách');
  assert.equal(savedAsAsked({ guests: 1, staff: ['vy'], services: [[]], arrived: true }, row('vy', ['gc'], 'arrived')), true);
  assert.equal(savedAsAsked({ guests: 1, staff: ['vy'], services: [['a']], arrived: true }, row('vy', ['a'])), false, 'chưa lưu "Đã tới"');
});
test('xem lại sau khi mất trả lời: thứ tự các khách trong nhóm không chắc, vẫn nhận ra là đúng', async () => {
  const { savedAsAsked } = await import('./quickSheet.js');
  const row = (employee_id, services, status = 'confirmed') => ({ employee_id, status, service_list: services.map(service_id => ({ service_id })) });
  assert.equal(savedAsAsked({ guests: 2, staff: ['vy', null], services: [['a'], ['b']], arrived: false }, [row('mai', ['b']), row('vy', ['a'])]), true);
  assert.equal(savedAsAsked({ guests: 2, staff: [null, 'vy'], services: [[], []], arrived: false }, [row('vy', ['a']), row('mai', ['a'])]), true, 'khách để trống không giành người của khách kia');
});
test('sau 22:15 Home đã sang ngày mai: khách lạ đang ở đây vẫn là hôm nay, bây giờ (duyệt mã 26/12)', async () => {
  const { startDay } = await import('./quickSheet.js');
  const late = { viewDate: '2026-12-27', homeDay: '2026-12-27', today: '2026-12-26', now: 22 * 60 + 32 };
  assert.equal(startDay({ ...late, here: true }), '2026-12-26');
  assert.equal(startDay({ ...late, here: true, time: '22:30' }), '2026-12-26');
  assert.equal(startDay({ ...late, here: true, time: '10:00' }), '2026-12-27', 'giờ của ngày mai');
  assert.equal(startDay({ ...late, here: false }), '2026-12-27', 'khách hẹn: ngày Home đang hiện');
  assert.equal(startDay({ ...late, here: true, viewDate: '2026-12-30' }), '2026-12-30', 'đang xem ngày khác');
  assert.equal(startDay({ here: true, viewDate: '2026-12-26', homeDay: '2026-12-26', today: '2026-12-26', now: 900 }), '2026-12-26');
});
test('lần gửi chưa rõ: cất trong thẻ theo từng khay, 24 giờ, đăng xuất là xóa cùng nháp; thẻ bị chặn thì nhớ tạm', async () => {
  const { SENT_MS: ms, forgetTab, keepDraft, sentMemo, signOuts } = await import('./quickSheet.js');
  const box = new Map(), store = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  let t = 0;
  const memo = sentMemo(() => store, () => t);
  memo.set('a', { at: 0, ask: 1 }); memo.set('b', { at: 100, ask: 2 });
  assert.deepEqual([memo.get('a').ask, memo.get('b').ask, memo.get('c')], [1, 2, null]);
  assert.equal(ms, 24 * 3600 * 1000, 'lâu hơn mọi khay hay thông báo còn gửi lại được, không phải 5 phút như nháp');
  t = 6 * 60 * 1000; assert.equal(memo.get('a').ask, 1);
  t = ms; assert.deepEqual([memo.get('a'), memo.get('b').ask], [null, 2]);
  memo.set('b', null); assert.equal(memo.get('b'), null);
  memo.set('a', { at: t, ask: 1 }); keepDraft(store, { until: 9 });
  const before = signOuts();
  forgetTab(store); assert.equal(box.size, 0);
  assert.notEqual(signOuts(), before, 'đăng xuất rồi vào lại bằng đúng người đó cũng là lượt khác');
  forgetTab(null);
  const blind = sentMemo(() => null, () => 0);
  blind.set('a', { at: 0, ask: 1 }); assert.equal(blind.get('a').ask, 1);
  blind.set('a', null); assert.equal(blind.get('a'), null);
});

test('nhiều nháp cùng chờ: mới nhất trước, lưu hay bỏ nháp nào thì chỉ mất nháp đó (người kiểm thử 26/12)', async () => {
  const { keepDraft, keptDrafts, putDraft, withoutDraft } = await import('./quickSheet.js');
  const box = new Map(), store = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  const a = { sid: 'a', until: 1000 }, b = { sid: 'b', until: 2000 }, a2 = { ...a, until: 3000 };
  assert.deepEqual(putDraft(putDraft([], a), b), [b, a]);
  assert.deepEqual(putDraft([b, a], a2), [a2, b]);
  assert.deepEqual(withoutDraft([b, a], 'b'), [a]);
  keepDraft(store, [b, a]);
  assert.deepEqual(keptDrafts(store, 1), [b, a]);
  assert.deepEqual(keptDrafts(store, 1500), [b], 'nháp hết giờ thì bỏ riêng nó');
  keepDraft(store, []); assert.equal(box.size, 0);
  keepDraft(store, a); assert.deepEqual(keptDrafts(store, 1), [a], 'nháp do bản trước cất');
  store.setItem('yoi.quickDraft', '{hỏng'); assert.deepEqual(keptDrafts(store, 1), []);
  assert.deepEqual(keptDrafts(null, 1), []);
});

test('dòng Khách: khách đã lưu kèm số điện thoại hoặc "Không có SĐT", tên chỉ gõ kèm "Khách lạ" (chủ 27/12)', () => {
  assert.deepEqual(guestRow({ name: 'Lan' }), ['Lan', 'Khách lạ']);
  assert.deepEqual(guestRow({ name: '' }), ['Khách lạ'], 'chưa gõ tên');
  assert.deepEqual(guestRow({ customer: { name: 'Chị Thuỷ', phone: '0900 000 001' }, name: 'C Thuỷ' }), ['Chị Thuỷ', '0900 000 001']);
  for (const phone of ['', '  ', null, undefined]) assert.deepEqual(guestRow({ customer: { name: 'Chị Thuỷ', phone }, name: 'Chị Thuỷ' }), ['Chị Thuỷ', 'Không có SĐT'], 'đã lưu mà chưa có số');
  for (const name of ['Khách lạ', 'Khách Lạ', 'KHÁCH LẠ', '  khách   lạ ', 'Khách Lạ'.normalize('NFD')]) for (const phone of ['0000000000', '0900 000 009', '', null]) assert.deepEqual(guestRow({ customer: { name, phone }, name }), ['Khách lạ'], `hồ sơ chung "${name}" không phải số của ai`);
  assert.deepEqual(guestRow({ customer: { name: 'Khách Lan', phone: '0900 000 009' } }), ['Khách Lan', '0900 000 009'], 'tên gần giống vẫn là khách riêng');
});
