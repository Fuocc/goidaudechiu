import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupDiff, seenValues, seenList, resendState, mergeSaved } from './resend.js';
import { autoSaveChanged, autoSaveGroupChanged, autoSaveNewer } from './autoSaveProblem.js';

const hoa = { id: 'c1', name: 'Chị Hoa' }, lan = { id: 'c2', name: 'Chị Lan' };
const g1 = { id: 'g1', notes: 'cũ', customer_id: 'c1', customers: hoa, temporary_name: null };
const g2 = { id: 'g2', notes: null, customer_id: null, customers: null, temporary_name: 'Bé Na' };
const note = (rows, seen = seenValues([g1], 'notes')) => resendState({ kind: 'notes', seen, rows, payload: { notes: 'mới' } });

test('ghi chú còn như lúc bắt đầu gõ → gửi lại; đã là chữ mới → coi như đã lưu; khác hẳn → không gửi', () => {
  assert.equal(note([g1]), 'send');
  assert.equal(note([{ ...g1, start_time: '20:00' }]), 'send'); // chỉ đổi giờ thì không sao
  assert.equal(note([{ ...g1, notes: 'mới' }]), 'saved');
  assert.equal(note([{ ...g1, notes: 'máy khác' }]), 'changed');
  assert.equal(note([{ ...g1, notes: '' }]), 'changed');
  assert.equal(note([]), 'changed');
});

test('trống "" và null là một', () => {
  assert.equal(resendState({ kind: 'notes', seen: seenValues([g2], 'notes'), rows: [{ ...g2, notes: '' }], payload: { notes: 'x' } }), 'send');
});

test('cả nhóm: xét từng khách; có khách mới vào hoặc rời nhóm thì không gửi', () => {
  const seen = seenValues([g1, g2], 'notes');
  assert.equal(note([g1, g2], seen), 'send');
  assert.equal(note([{ ...g1, notes: 'mới' }, g2], seen), 'send'); // lưu dở
  assert.equal(note([g1, { ...g2, notes: 'dị ứng' }], seen), 'changed');
  assert.equal(note([g1], seen), 'changed');
  assert.equal(note([g1, g2, { id: 'g3', notes: '' }], seen), 'changed');
});

test('tên khách: máy khác đã gắn khách khác, hoặc đổi tên hồ sơ → không gửi, không đổi nhầm hồ sơ người khác', () => {
  const seen = seenValues([g1], 'contact');
  const payload = { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' } };
  const state = rows => resendState({ kind: 'contact', seen, rows, payload });
  assert.equal(state([g1]), 'send');
  assert.equal(state([{ ...g1, notes: 'khác' }]), 'send');
  assert.equal(state([{ ...g1, customer_id: 'c2', customers: lan }]), 'changed');
  assert.equal(state([{ ...g1, customers: { ...hoa, name: 'Hoa Lê' } }]), 'changed');
  assert.equal(state([{ ...g1, temporary_name: 'Bạn chị Hoa' }]), 'changed');
  assert.equal(state([{ ...g1, customers: { ...hoa, name: 'Hoa Mai' } }]), 'saved');
  assert.equal(resendState({ kind: 'contact', seen: seenValues([g2], 'contact'), rows: [{ ...g2, temporary_name: 'Bé Nam' }], payload: { customer_id: null, temporary_name: 'Bé Nam' } }), 'saved');
});

test('lời báo khi máy khác đã sửa: giữ chữ vừa gõ', () => {
  assert.equal(autoSaveChanged({ notes: 'ít dầu' }, 'Bé Na'), 'Ghi chú của Bé Na vừa được sửa ở nơi khác nên chưa lưu: “ít dầu”');
  assert.equal(autoSaveChanged({ name: 'Hoa Mai' }, ''), 'Tên khách vừa được sửa ở nơi khác nên chưa lưu: “Hoa Mai”');
  assert.equal(autoSaveChanged({ notes: '' }, 'A'), 'Ghi chú của A vừa được sửa ở nơi khác nên chưa lưu');
});

test('bản đã gửi trước đó (quá giờ nhưng máy chủ có lưu) là của mình, không phải của máy khác', () => {
  const seen = seenValues([g1], 'notes');
  const longer = rows => resendState({ kind: 'notes', seen, sent: [{ notes: 'ít' }], rows, payload: { notes: 'ít dầu' } });
  assert.equal(longer([{ ...g1, notes: 'ít' }]), 'send');
  assert.equal(longer([{ ...g1, notes: 'ít hơn' }]), 'changed');
  const rename = { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' } };
  assert.equal(resendState({ kind: 'contact', seen: seenValues([g1], 'contact'), sent: [rename], rows: [{ ...g1, customers: { ...hoa, name: 'Hoa Mai' } }],
    payload: { ...rename, customer_update: { name: 'Hoa Mai Lan' } } }), 'send');
});

test('khách có tên riêng: hồ sơ khách đặt đổi tên thì không tính là khách đó đã sửa', () => {
  const own = { id: 'g3', customer_id: 'c1', customers: hoa, temporary_name: 'Bé Na' };
  const payload = { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' }, scope: 'group' };
  const renamed = { ...hoa, name: 'Hoa Mai' };
  const state = rows => resendState({ kind: 'contact', seen: seenValues([g1, own], 'contact'), sent: [payload], rows, payload });
  assert.equal(state([{ ...g1, customers: renamed }, { ...own, customers: renamed }]), 'send');
  assert.equal(state([{ ...g1, customers: renamed }, { ...own, customers: renamed, temporary_name: null }]), 'saved');
  assert.equal(state([g1, { ...own, temporary_name: 'Bé Nam' }]), 'changed');
});

test('không gửi thì chỉ nhận đúng ô đó từ máy chủ, các ô khác giữ nguyên', () => {
  const row = { ...g1, notes: 'máy khác', start_time: '20:00', customer_id: 'c2', customers: lan };
  assert.deepEqual(mergeSaved('notes', g1, row), { ...g1, notes: 'máy khác' });
  assert.deepEqual(mergeSaved('contact', g1, row), { ...g1, customer_id: 'c2', customers: lan, temporary_name: null });
});

test('đang gõ tiếp thì báo bản mới là gì, chữ vẫn ở trong ô', () => {
  assert.equal(autoSaveNewer({ notes: 'x' }, 'Bé Na', 'máy khác'), 'Ghi chú của Bé Na vừa được sửa ở nơi khác thành “máy khác”. Chữ bạn đang gõ vẫn còn trong ô');
  assert.equal(autoSaveNewer({ notes: 'x' }, '', ''), 'Ghi chú vừa được xóa ở nơi khác. Chữ bạn đang gõ vẫn còn trong ô');
  assert.equal(autoSaveNewer({ name: 'x' }, 'A', 'B'), 'Tên khách của A vừa được sửa ở nơi khác thành “B”. Chữ bạn đang gõ vẫn còn trong ô');
});

test('gửi kèm giá trị lúc bắt đầu gõ để máy chủ so ngay trước khi ghi', () => {
  assert.deepEqual(seenList([g1, g2], 'notes'), [{ id: 'g1', notes: 'cũ' }, { id: 'g2', notes: '' }]);
  assert.deepEqual(seenList([g1, g2], 'contact'), [
    { id: 'g1', customer_id: 'c1', temporary_name: '', customer_name: 'Chị Hoa' }, { id: 'g2', customer_id: '', temporary_name: 'Bé Na', customer_name: '' }
  ]);
});

test('cả nhóm: chỉ ra đúng khách nào đã đổi, ai mới vào, có ai rời', () => {
  const seen = seenValues([g1, g2], 'notes');
  const diff = (rows, sent) => groupDiff({ kind: 'notes', seen, sent, rows, payload: { notes: 'mới' } });
  assert.deepEqual(diff([g1, { ...g2, notes: 'dị ứng' }]), { changed: ['g2'], joined: [], left: false });
  assert.deepEqual(diff([{ ...g1, notes: 'mới' }, g2, { id: 'g3', notes: 'có thai' }]), { changed: [], joined: ['g3'], left: false });
  assert.deepEqual(diff([g1]), { changed: [], joined: [], left: true });
  assert.deepEqual(diff([{ ...g1, notes: 'đã gửi' }, g2], [{ notes: 'đã gửi' }]), { changed: [], joined: [], left: false });
});

test('thông báo cả nhóm: nêu tên khách có ghi chú mới và ghi lại nguyên văn; giữ chữ vừa gõ', () => {
  const say = (o) => autoSaveGroupChanged({ notes: 'x' }, { changes: [], moved: false, text: 'nhẹ tay', kept: true, ...o });
  assert.equal(say({ changes: [{ name: 'Bé Na', value: 'dị ứng dầu' }] }),
    'Ghi chú của Bé Na vừa được sửa ở nơi khác thành “dị ứng dầu”. Chưa lưu cho cả nhóm: “nhẹ tay”. Muốn lưu thì sửa tiếp trong ô');
  assert.equal(say({ changes: [{ name: 'Bé Na', value: '' }], kept: false }), 'Ghi chú của Bé Na vừa được xóa ở nơi khác. Chưa lưu cho cả nhóm: “nhẹ tay”');
  assert.equal(say({ changes: [{ name: 'Bé Na', value: 'a' }, { name: 'Chị Hoa', value: '' }] }),
    'Ghi chú của 2 khách vừa được sửa ở nơi khác (Bé Na: “a”, Chị Hoa: đã xóa). Chưa lưu cho cả nhóm: “nhẹ tay”. Muốn lưu thì sửa tiếp trong ô');
  assert.equal(say({ moved: true, kept: false }), 'Nhóm vừa có khách vào hoặc rời. Chưa lưu cho cả nhóm: “nhẹ tay”');
  assert.equal(say({ moved: true, changes: [{ name: 'Bé Tí', value: 'có thai' }], kept: false }),
    'Nhóm vừa có khách vào hoặc rời. Ghi chú của Bé Tí ở nơi khác là “có thai”. Chưa lưu cho cả nhóm: “nhẹ tay”');
  assert.equal(autoSaveGroupChanged({ name: 'x' }, { changes: [{ name: 'Bé Na', value: 'Bé Nam' }], text: 'Hoa Mai', kept: false }),
    'Tên khách của Bé Na vừa được sửa ở nơi khác thành “Bé Nam”. Chưa lưu cho cả nhóm: “Hoa Mai”');
});
