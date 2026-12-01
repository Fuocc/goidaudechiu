// Chạy: npm test (node --test). Logic thuần của phần Dịch vụ trong Chỉnh lịch (#38):
// chọn / bỏ chọn, sắp lại thứ tự, Giữ chỗ, chân trang "Đã chọn n", tìm theo tên hoặc mã, dòng tóm tắt khi lưu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPlaceholder, togglePick, applyPicks, resetToPlaceholder, reorder,
  summarize, rowTimes, matchesQuery, countByCategory, changeLines,
  initialServiceIds, sameList, serviceLookup
} from './serviceList.js';

const S = [
  { id: 'hold', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 'g1', name: 'Ý vội vàng', duration_minutes: 30, price: 89000, category: 'Gội đầu', shortcodes: ['yvv', 'gdn'] },
  { id: 'g2', name: 'Ý dễ chịu', duration_minutes: 60, price: 199000, category: 'Gội đầu', shortcodes: ['ydc'] },
  { id: 'm3', name: 'Tẩy tế bào chết da đầu', duration_minutes: 15, price: 49000, category: 'Massage', shortcodes: ['ttbc'] }
];
const byId = id => S.find(s => s.id === id);

test('Giữ chỗ nhận theo tên, không phân biệt hoa thường', () => {
  assert.equal(isPlaceholder(byId('hold')), true);
  assert.equal(isPlaceholder({ name: 'GIỮ CHỖ' }), true);
  assert.equal(isPlaceholder(byId('g1')), false);
});

test('bấm dịch vụ: chưa chọn → thêm cuối, đã chọn → bỏ', () => {
  assert.deepEqual(togglePick(['g2'], 'g1'), ['g2', 'g1']);
  assert.deepEqual(togglePick(['g2', 'g1'], 'g2'), ['g1']);
});

test('lưu lựa chọn: giữ thứ tự cũ, thêm dịch vụ mới vào cuối, bỏ dịch vụ đã bỏ chọn', () => {
  assert.deepEqual(applyPicks(['g2', 'm3'], ['m3', 'g1'], byId), ['m3', 'g1']);
  assert.deepEqual(applyPicks(['g2', 'm3'], ['g1', 'g2', 'm3'], byId), ['g2', 'm3', 'g1']);
});

test('chọn dịch vụ thật thì bỏ Giữ chỗ', () => {
  assert.deepEqual(applyPicks(['hold'], ['g1'], byId), ['g1']);
});

test('không chọn gì thì không đổi danh sách (danh sách rỗng bị từ chối)', () => {
  assert.equal(applyPicks(['g2'], [], byId), null);
});

test('Giữ chỗ 75 phút: về một dòng Giữ chỗ', () => {
  assert.deepEqual(resetToPlaceholder(S), ['hold']);
  assert.equal(resetToPlaceholder(S.filter(s => s.id !== 'hold')), null);
});

test('kéo thả: chuyển một dịch vụ sang vị trí mới', () => {
  assert.deepEqual(reorder(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(reorder(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(reorder(['a', 'b', 'c'], 1, 1), ['a', 'b', 'c']);
});

test('chân trang và tổng: số dịch vụ, tổng tiền, tổng thời lượng', () => {
  assert.deepEqual(summarize(['g2', 'm3'], byId), { count: 2, price: 248000, minutes: 75 });
  assert.deepEqual(summarize([], byId), { count: 0, price: 0, minutes: 0 });
});

test('giờ từng dòng: dịch vụ sau bắt đầu khi dịch vụ trước xong', () => {
  assert.deepEqual(rowTimes(['g2', 'm3'], byId, '15:20'), [
    { id: 'g2', start: '15:20', end: '16:20' },
    { id: 'm3', start: '16:20', end: '16:35' }
  ]);
});

test('tìm theo tên không dấu, hoặc theo đầu mã', () => {
  assert.equal(matchesQuery(byId('g2'), 'de chiu'), true);
  assert.equal(matchesQuery(byId('g1'), 'YVV'), true);
  assert.equal(matchesQuery(byId('m3'), 'ttb'), true);
  assert.equal(matchesQuery(byId('g1'), 'ydc'), false);
  assert.equal(matchesQuery(byId('g1'), '  '), true);
});

test('số trên mỗi nhóm chỉ đếm dịch vụ tìm thấy', () => {
  const list = S.filter(s => s.id !== 'hold');
  assert.deepEqual(countByCategory(list, ''), { 'Gội đầu': 2, Massage: 1 });
  assert.deepEqual(countByCategory(list, 'ydc'), { 'Gội đầu': 1, Massage: 0 });
});

test('dòng tóm tắt khi lưu: thêm, bỏ, đổi thứ tự, đổi sang Giữ chỗ', () => {
  const names = id => byId(id).name;
  assert.deepEqual(changeLines(['g2', 'm3'], ['g2', 'm3'], byId), []);
  assert.deepEqual(changeLines(['g2'], ['g2', 'g1'], byId), [{ kind: 'add', text: 'Thêm dịch vụ: Ý vội vàng' }]);
  assert.deepEqual(changeLines(['g2', 'm3'], ['m3'], byId), [{ kind: 'remove', text: 'Bỏ dịch vụ: Ý dễ chịu' }]);
  assert.deepEqual(changeLines(['g2', 'm3'], ['m3', 'g2'], byId), [{ kind: 'order', text: `Đổi thứ tự dịch vụ: ${names('m3')}, ${names('g2')}` }]);
  assert.deepEqual(changeLines(['g2', 'm3'], ['hold'], byId), [
    { kind: 'placeholder', text: 'Đổi sang Giữ chỗ 75 phút' },
    { kind: 'remove', text: 'Bỏ dịch vụ: Ý dễ chịu' },
    { kind: 'remove', text: 'Bỏ dịch vụ: Tẩy tế bào chết da đầu' }
  ]);
});

test('danh sách ban đầu của lịch: theo service_list, lịch cũ chỉ có service_id thì một dòng', () => {
  assert.deepEqual(initialServiceIds({ service_id: 'g2', service_list: [{ service_id: 'g2' }, { service_id: 'm3' }] }), ['g2', 'm3']);
  assert.deepEqual(initialServiceIds({ service_id: 'g2', service_list: [] }), ['g2']);
  assert.deepEqual(initialServiceIds({ services: { id: 'g1' } }), ['g1']);
  assert.deepEqual(initialServiceIds({}), []);
});

test('so sánh hai danh sách theo cả thứ tự', () => {
  assert.equal(sameList(['a', 'b'], ['a', 'b']), true);
  assert.equal(sameList(['a', 'b'], ['b', 'a']), false);
  assert.equal(sameList(['a'], ['a', 'b']), false);
});

test('tra dịch vụ: thực đơn trước, dịch vụ đã ngưng thì lấy theo bản lưu trong lịch', () => {
  const lookup = serviceLookup([{ id: 'g1', name: 'Ý vội vàng', duration_minutes: 30, price: 89000 }],
    { service_list: [{ service_id: 'old', name: 'Dịch vụ cũ', duration_minutes: 45, price: 100000, color: '#abc' }] });
  assert.equal(lookup('g1').name, 'Ý vội vàng');
  assert.deepEqual(lookup('old'), { id: 'old', name: 'Dịch vụ cũ', duration_minutes: 45, price: 100000, color: '#abc', shortcodes: [] });
  assert.equal(lookup('nope'), undefined);
});

test('đóng màn Chọn dịch vụ (Lưu hoặc ‹) lưu những gì đã đổi, kể cả bỏ chọn', async () => {
  const { closePicks } = await import('./serviceList.js');
  const by = id => S.find(s => s.id === id);
  const ids = S.filter(s => s.id !== 'hold').map(s => s.id);
  const [a, b] = ids;
  assert.deepEqual(closePicks([a, b], [a], by), { kind: 'save', ids: [a] });          // bỏ một dịch vụ
  assert.deepEqual(closePicks([a, b], [a, b], by), { kind: 'none' });                 // không đổi
  assert.deepEqual(closePicks([a, b], [b, a], by), { kind: 'none' });                 // cùng các dịch vụ (thứ tự giữ nguyên)
  assert.deepEqual(closePicks([a], [], by), { kind: 'placeholder' });                 // bỏ hết → Giữ chỗ (chủ chốt 30/11)
  assert.deepEqual(closePicks(['hold'], [], by), { kind: 'none' });                   // đang Giữ chỗ, không chọn gì
  assert.deepEqual(closePicks(['hold'], [a], by), { kind: 'save', ids: [a] });
});

// #41 — nhãn dịch vụ trên thẻ lịch, danh sách và thông báo
import { cardServiceLabel, serviceNames } from './serviceList.js';

const two = {
  services: { name: 'Ý dễ chịu' },
  service_list: [
    { service_id: 'a', name: 'Ý dễ chịu', shortcodes: ['ydc', 'y60'] },
    { service_id: 'b', name: 'Massage cổ vai gáy', shortcodes: ['mcv'] }
  ]
};

test('thẻ lịch 2+ dịch vụ → mã đầu tiên của từng dịch vụ, cách bằng ", "', () => {
  assert.equal(cardServiceLabel(two), 'ydc, mcv');
});

test('thẻ lịch: dịch vụ không có mã → dùng tên của dịch vụ đó', () => {
  const b = { service_list: [two.service_list[0], { service_id: 'c', name: 'Gội thảo dược', shortcodes: [] }] };
  assert.equal(cardServiceLabel(b), 'ydc, Gội thảo dược');
});

test('thẻ lịch 1 dịch vụ → giữ tên đầy đủ như trước; lịch cũ không có service_list → tên dịch vụ', () => {
  assert.equal(cardServiceLabel({ service_list: [two.service_list[0]] }), 'Ý dễ chịu');
  assert.equal(cardServiceLabel({ services: { name: 'Ý dễ chịu' } }), 'Ý dễ chịu');
  assert.equal(cardServiceLabel({}), '');
});

test('serviceNames: tên mọi dịch vụ theo thứ tự; lịch cũ → tên dịch vụ đó', () => {
  assert.equal(serviceNames(two), 'Ý dễ chịu, Massage cổ vai gáy');
  assert.equal(serviceNames({ services: { name: 'Ý dễ chịu' } }), 'Ý dễ chịu');
  assert.equal(serviceNames({}), '');
});
