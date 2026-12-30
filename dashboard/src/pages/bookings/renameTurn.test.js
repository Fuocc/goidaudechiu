// Tên gõ tay phải đợi tới lượt lưu: lúc đó lịch đã sang khách khác thì không được đổi nhầm hồ sơ của người kia.
// Chạy đúng handlePhoneAutoSave + autoSaveContact của Bookings.jsx với hàng đợi lưu thật
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { undoPayload } from './autoSave.js';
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
  assert.deepEqual(p.sent.map(x => x.customer_update.name), ['Chị Huỳnh', 'Chị Huỳnh Mai']);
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
  const renamed = { ...a, name: 'Chị Huỳnh' };
  assert.equal(undoPayload(at(a), at(renamed), at(b)), null);
  assert.equal(undoPayload(at(a), at(renamed), at(renamed)).customer_update.name, 'Chị Huynh');
});
