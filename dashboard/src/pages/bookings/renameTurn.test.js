// Tên gõ tay phải đợi tới lượt lưu: lúc đó lịch đã sang khách khác thì không được đổi nhầm hồ sơ của người kia.
// Chạy đúng handlePhoneAutoSave + autoSaveContact của Bookings.jsx với hàng đợi lưu thật
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { undoPayload } from './autoSave.js';
import { fillCustomer } from './detailCustomer.js';
import { contactSave } from './contactSave.js';
import { createOwnSaves } from './ownSaves.js';
import * as resend from './resend.js';
import { createSaveQueue } from './saveQueue.js';

const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
const bodyOf = name => `${src.split(`const ${name} = `)[1].split('\n  };')[0]}\n  }`;
const a = { id: 'c1', name: 'Chị Huynh', phone: '1' }, b = { id: 'c2', name: 'Chị Huỳnh Hai', phone: '2' };
const linkedTo = c => ({ id: 'b1', customer_id: c?.id || null, customers: c, temporary_name: c ? null : 'Chị Huynh', notes: '' });

function page(open) {
  const sent = [], said = [], waits = [];
  const deps = {
    ...resend, contactSave, detailGroupMode: false, detailModal: open, getGroupMembers: x => [x], signedInUser: () => 'u', autoSaves: createSaveQueue(), ownSaves: createOwnSaves(),
    readAgain: async () => [], refuseResend: () => 'changed', within: (_ms, go) => go(), bookingsRef: { current: [open] }, latestDetailRef: { current: open },
    updateBooking: (_id, p) => { sent.push(p); return new Promise(go => { waits.push(() => go({})); }); },
    showBookings() {}, setDetailModal() {}, setDetailEdit() {}, loadBookings() {}, undoAutoSave() {}, autoSaveProblem: () => '', undoToast: text => said.push(text), phoneToast: Object.assign(text => said.push(text), { dismiss() {} })
  };
  const save = new Function(...Object.keys(deps), `const autoSaveContact = ${bodyOf('autoSaveContact')}; return ${bodyOf('handlePhoneAutoSave')};`)(...Object.values(deps));
  const typing = from => ({ kept: () => true, now: () => '', attempt: { start: resend.seenValues([from], 'contact') } });
  const tick = async () => { for (let i = 0; i < 20; i++) await null; };
  return { save, typing, sent, said, land: async () => { await tick(); waits.shift()?.(); await tick(); }, latest: deps.latestDetailRef };
}

test('a name typed while another customer is still being linked renames nobody', async () => {
  const p = page(linkedTo(a));
  const pick = p.save({ customer: b }, linkedTo(a)), name = p.save({ name: 'Chị Huỳnh' }, linkedTo(a), p.typing(linkedTo(a)));
  await p.land(); await p.land();
  assert.deepEqual([await pick, await name], [true, 'other_customer']); // màn bỏ chữ khỏi ô, để rời ô lần nữa không đổi tên người kia
  assert.deepEqual(p.sent.map(x => [x.customer_id, x.customer_update]), [['c2', undefined]]);
  assert.match(p.said.at(-1), /chưa lưu tên "Chị Huỳnh"/);
});

test('a guest without a profile, linked while the name waits: that customer is not renamed', async () => {
  const p = page(linkedTo(null));
  p.save({ customer: b }, linkedTo(null));
  const name = p.save({ name: 'Chị Huỳnh' }, linkedTo(null), p.typing(linkedTo(null)));
  await p.land(); await p.land();
  assert.equal(await name, 'other_customer');
  assert.equal(p.sent.length, 1);
});

test('a reopened booking: typing began on the old customer, the pick landed before the line was left', async () => {
  const p = page(linkedTo(a));
  p.save({ customer: b }, linkedTo(a)); // rồi quay lại, mở lại lịch: màn mới còn hiện khách cũ
  const typed = p.typing(linkedTo(a));
  await p.land();
  const name = p.save({ name: 'Chị Huỳnh' }, linkedTo(b), typed); // màn đã nhận khách mới
  await p.land();
  assert.equal(await name, 'other_customer');
  assert.equal(p.sent.length, 1);
});

test('the same customer still gets renamed, also twice in a row', async () => {
  const p = page(linkedTo(a));
  const typed = p.typing(linkedTo(a));
  const one = p.save({ name: 'Chị Huỳnh' }, linkedTo(a), typed), two = p.save({ name: 'Chị Huỳnh Mai' }, linkedTo(a), typed);
  await p.land(); await p.land();
  assert.deepEqual([await one, await two], [true, true]);
  assert.ok(p.sent.every(x => x.customer_id === 'c1' && !x.customer_update));
  assert.deepEqual(p.sent.map(x => x.temporary_name), ['Chị Huỳnh', 'Chị Huỳnh Mai']);
});

test('naming a guest who has just been made a walk-in still works', async () => {
  const p = page(linkedTo(a));
  p.save({ walkIn: true }, linkedTo(a));
  const name = p.save({ name: 'Hoa' }, linkedTo(a), p.typing(linkedTo(a)));
  await p.land(); await p.land();
  assert.equal(await name, true);
  assert.deepEqual([p.sent[1].customer_id, p.sent[1].temporary_name, p.sent[1].customer_update], [null, 'Hoa', undefined]);
});

test('"Hoàn tác" of a rename, pressed after another customer was linked, leaves that customer alone', () => {
  const at = c => ({ ...linkedTo(c), service_id: 's', service_list: [{ service_id: 's' }], start_time: '16:00:00', end_time: '17:00:00' });
  const renamed = { ...at(a), temporary_name: 'Chị Huỳnh' };
  assert.equal(undoPayload(at(a), renamed, at(b)), null);
  assert.equal(undoPayload(at(a), renamed, renamed).temporary_name, null);
});

const hoa = { id: 'c1', name: 'Chị Hoa', phone: '0913', email: 'h@x.vn', habits: 'dị ứng dầu tràm' };
const lan = { id: 'c2', name: 'Chị Lan', phone: '0988', email: '', habits: 'thích nước ấm' };
const form = (c, own) => ({ customer_id: c.id, customer_name: own || c.name, customer_phone: c.phone, customer_email: c.email, customer_habits: c.habits, notes: '' });
const desktopSave = (detailModal, detailEdit) => new Function('detailModal', 'detailEdit', 'buildPlacementUpdate', `return (${bodyOf('buildDetailUpdate')})()`)(detailModal, detailEdit, () => ({}));
// Chạy đúng handleSelectSuggestion / handleGenericSearch của Bookings.jsx trên một form
const onForm = (name, start, ...args) => onBooking(null, name, start, ...args);
const onBooking = (detailModal, name, start, ...args) => {
  let now = start;
  const set = f => { now = typeof f === 'function' ? f(now) : f; }, skip = () => {};
  const deps = { loadPicked: skip, setDetailEdit: set, setBookForm: set, detailEdit: start, bookForm: start, detailModal, setCustomerView: skip, setDetailCustomerView: skip, setSearchSuggestions: skip,
    searchTimeoutRef: {}, searchSeqRef: {}, normalize: String, setTimeout: skip, clearTimeout: skip };
  new Function(...Object.keys(deps), `return ${bodyOf(name)}`)(...Object.values(deps))(...args);
  return now;
};

test('desktop: a new name is only the booking\'s own; the customer keeps hers, phone and habits still go to the profile (owner 30/12)', () => {
  const save = (edit, own = null) => desktopSave({ customers: hoa, customer_id: 'c1', temporary_name: own }, { ...form(hoa, own), ...edit });
  const pick = p => [p.customer_id, p.temporary_name, p.customer_update];
  assert.deepEqual(pick(save({})), ['c1', null, undefined]);
  assert.deepEqual(pick(save({ customer_name: 'Bạn chị Hoa' })), ['c1', 'Bạn chị Hoa', undefined]);
  assert.deepEqual(pick(save({ notes: 'x' }, 'Bạn chị Hoa')), ['c1', 'Bạn chị Hoa', undefined]);
  assert.deepEqual(pick(save({ customer_name: 'Chị Hoa' }, 'Bạn chị Hoa')), ['c1', null, undefined]);
  const p = save({ customer_name: 'Bạn chị Hoa', customer_phone: '0977' });
  assert.equal(p.temporary_name, 'Bạn chị Hoa');
  assert.deepEqual(p.customer_update, { name: 'Chị Hoa', phone: '0977', email: 'h@x.vn', habits: 'dị ứng dầu tràm', only: ['phone'] });
});

test('desktop: picking another customer never copies phone, email or habits from one profile to the other', () => {
  const booking = { customers: lan, customer_id: 'c2', temporary_name: null };
  const picked = onForm('handleSelectSuggestion', form(lan), 'customer', hoa, true);
  assert.deepEqual([picked.customer_phone, picked.customer_email, picked.customer_habits], [hoa.phone, hoa.email, hoa.habits]);
  const p = desktopSave(booking, picked);
  assert.deepEqual([p.customer_id, p.temporary_name, p.customer_update], ['c1', null, undefined]);
  // sửa thật thông tin của khách vừa chọn: chỉ đúng ô đó đi vào hồ sơ của chính khách ấy
  assert.deepEqual(desktopSave(booking, { ...picked, customer_phone: '0977' }).customer_update, { name: 'Chị Hoa', phone: '0977', email: hoa.email, habits: hoa.habits, only: ['phone'] });
  // khách khác mà không biết hồ sơ: không gửi gì
  assert.equal(desktopSave(booking, { ...form(lan), customer_id: 'c9' }).customer_update, undefined);
  // lịch chưa gắn ai: chọn khách cũng vậy
  const walk = desktopSave({ customers: null }, onForm('handleSelectSuggestion', { customer_id: '', customer_name: 'Khách lạ', customer_phone: '', customer_email: '', customer_habits: '' }, 'customer', hoa, true));
  assert.deepEqual([walk.temporary_name, walk.customer_update], [null, undefined]);
});

test('desktop: a search result without a field never empties that field in the profile', () => {
  const booking = { customers: hoa, customer_id: 'c1', temporary_name: null };
  const thin = { id: 'c1', name: 'Chị Hoa', phone: '0913' }; // hàm tìm trong máy chủ có thể không trả email, thói quen
  const again = onBooking(booking, 'handleSelectSuggestion', form(hoa), 'customer', thin, true);
  assert.equal(again.customer_habits, hoa.habits);
  assert.equal(desktopSave(booking, again).customer_update, undefined);
  assert.deepEqual(desktopSave(booking, { ...again, customer_habits: 'mới' }).customer_update.only, ['habits']);
  const other = onBooking({ customers: lan }, 'handleSelectSuggestion', form(lan), 'customer', thin, true);
  assert.deepEqual([other.customer_habits, desktopSave({ customers: lan }, other).customer_update], ['', undefined]);
  assert.deepEqual(desktopSave({ customers: lan }, { ...other, customer_phone: '0977', customer_habits: 'gõ' }).customer_update.only, ['phone']);
  // tải đủ hồ sơ rồi: ô mở khóa với bản đang lưu, sửa thì gửi
  const full = fillCustomer(other, 'c1', hoa);
  assert.deepEqual([full.customer_habits, desktopSave({ customers: lan }, full).customer_update], [hoa.habits, undefined]);
  assert.deepEqual(desktopSave({ customers: lan }, { ...full, customer_habits: 'mới' }).customer_update.only, ['habits']);
});

test('desktop: searching again or adding a new customer drops the last pick\'s email and habits', () => {
  for (const isDetail of [true, false]) {
    const typed = onForm('handleGenericSearch', form(hoa), 'customer', 'Chị Mới', isDetail);
    assert.deepEqual([typed.customer_id, typed.customer_phone, typed.customer_email, typed.customer_habits], ['', '', '', '']);
    const fresh = onForm('handleSelectSuggestion', { ...form(hoa), customer_name: 'Chị Mới' }, 'customer', 'new', isDetail);
    assert.deepEqual([fresh.customer_id, fresh.customer_name, fresh.customer_email, fresh.customer_habits], ['', 'Chị Mới', '', '']);
  }
});

test('"Nhân bản" copies the name staff see, the booking\'s own name too (30/12)', () => {
  assert.match(bodyOf('handleDuplicate'), /customer_name: detailEdit\.customer_name,/);
});

test('desktop: emptying the start and leaving it keeps the end only when the service is still the saved one', () => {
  const saved = { service_id: 's60', start_time: '15:00:00', end_time: '16:00:00' };
  const change = (edit, value) => {
    let now = null;
    const deps = { detailModal: saved, detailEdit: { service_ids: ['s60'], ...edit }, detailDuration: e => (e.service_id === 's90' ? 90 : 60), sameList: (x, y) => String(x) === String(y), initialServiceIds: () => ['s60'],
      calculateEndTime: (t, d) => `${t}+${d}`, setDetailEdit: v => { now = v; }, scheduleDetailAvailabilityCheck() {} };
    new Function(...Object.keys(deps), `return ${bodyOf('handleTimeChange')}`)(...Object.values(deps))('start_time', value);
    return now.end_time;
  };
  assert.equal(change({ service_id: 's90', end_time: '--:--' }, '15:00'), '15:00+90'); // máy tính chọn dịch vụ khác: chỉ đổi service_id
  assert.equal(change({ service_id: 's60', end_time: '--:--' }, '15:00'), '16:00');
  assert.equal(change({ service_id: 's60', end_time: '16:00' }, '17:00'), '17:00+60');
});
