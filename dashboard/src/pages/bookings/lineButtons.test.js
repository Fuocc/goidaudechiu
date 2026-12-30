// Nút dưới cùng và dòng tên có mã: chạy đúng đoạn code của màn Chỉnh lịch
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { statusChange } from './editBooking.js';

const jsx = fs.readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8');
const take = (name, own) => new Function(...Object.keys(own), `return ${jsx.split(`const ${name} = `)[1].split('\n  };')[0]}\n  };`)(...Object.values(own));

function press(status, codesNow, sent = null) {
  const did = [];
  const changeStatus = take('changeStatus', {
    busy: false, status, statusChange, codesNow, sentName: { current: sent }, askers: {}, afterPrompts() {},
    commitName: () => { did.push('ask'); }, saveEdits: async () => true, onStatus: async (to) => { did.push(to); }
  });
  return async (to) => { await changeStatus(to); return did; };
}
const left = { lit: [{ start: 10, end: 13 }], hold: false }; // "yvv tbc" còn trong ô sau khi đóng câu hỏi

test('"Thanh toán" after a closed question asks again, and pays nothing', async () => {
  assert.deepEqual(await press('arrived', left)('completed'), ['ask']);
});
test('"Khách đã tới" after a closed question asks again, and checks nobody in', async () => {
  assert.deepEqual(await press('booked', left)('arrived'), ['ask']);
});
test('digits with a leftover word count as an unsaved line too', async () => {
  assert.deepEqual(await press('arrived', { lit: [], hold: true })('completed'), ['ask']);
});
test('no codes in the line, or none left: both buttons work as before', async () => {
  for (const codes of [null, { lit: [], hold: false }]) {
    assert.deepEqual(await press('arrived', codes)('completed'), ['completed']);
    assert.deepEqual(await press('booked', codes)('arrived'), ['arrived']);
  }
});
test('while the line is being saved neither button does anything', async () => {
  assert.deepEqual(await press('arrived', null, { placed: Promise.resolve(true) })('completed'), []);
});

function placing(answers) {
  const did = [];
  const place = take('place', {
    setSending: () => {}, busyNow: { current: false }, mounted: { current: true }, wait: async () => {}, askers: {}, lookup: () => null, employees: [],
    applyCodes: e => e, saveNow: { current: async () => { did.push('save'); return answers.length > 1 ? answers.shift() : answers[0]; } }, afterPrompts: () => { did.push('after'); }
  });
  return { place, did };
}
test('another save that holds the screen too long: says "not sent" instead of dropping the codes', async () => {
  assert.equal(await placing([undefined]).place({}, {}), null);
  assert.equal(await placing([undefined, undefined, true]).place({}, {}), true);
  assert.equal(await placing([false]).place({}, {}), false);
});
