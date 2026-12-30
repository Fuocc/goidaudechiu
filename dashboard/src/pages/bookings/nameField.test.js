// Dòng tên của Chỉnh lịch dùng đúng ô gõ của "Lịch mới" (chủ 30/12): một ô cho cả hai, không có bản thứ hai
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LINE, ROOM } from '../home/titleGlide.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const screen = read('./EditBookingScreen.jsx'), quick = read('../home/QuickCreateSheet.jsx'), field = read('../home/TitleField.jsx');
const css = read('../home/titleField.css'), eb = read('../../styles/edit-booking.css'), sheet = read('../home/quickCreate.css'), phone = read('../../styles/phone-match.css');
const rule = (text, sel) => text.split('\n').find(l => l.startsWith(`${sel} {`)) || '';
const px = (text, sel, prop) => Number(new RegExp(`[ {;]${prop}: (-?[\\d.]+)px`).exec(rule(text, sel))?.[1]);

test('hai nơi cùng dùng TitleField; Chỉnh lịch không tự vẽ chữ sáng nữa', () => {
  for (const jsx of [screen, quick]) assert.equal(jsx.match(/<TitleField /g).length, 1);
  const own = screen.split('<div className="eb-name line tap"')[1].split('</div>\n            )}')[0];
  assert.ok(!/<mark|<textarea/.test(own));
  assert.ok(!/mark\.vague/.test(phone));
});
test('Lịch nhóm giữ dòng tên thường như cũ', () => {
  const group = screen.split('{group ? (\n              <label className="eb-name tap"')[1].split('</label>')[0];
  assert.match(group, /className="eb-name-in"/);
  assert.ok(!/TitleField/.test(group));
});
test('kiểu chữ và viên sáng nằm một chỗ, ô nhập trong suốt ở cả hai màn', () => {
  assert.match(field, /import '\.\/titleField\.css';/);
  assert.ok(!/\.qc-(pill|under|name)\b/.test(sheet), 'không còn bản thứ hai trong quickCreate.css');
  assert.match(css, /:is\(\.qc, \.eb\) \.qc-name > textarea \{ color: transparent;/);
  assert.match(css, /:is\(\.qc, \.eb\) \.qc-grow > textarea \{ position: absolute;/);
  assert.equal(px(css, '.qc-name', 'line-height'), LINE);
  assert.equal(px(css, '.qc-under .first', 'margin-left'), ROOM);
});
test('tên một dòng: khung vẫn cao 48 và chữ vẫn ở giữa, nên không nhảy so với trước và so với Lịch nhóm', () => {
  const pad = px(eb, '.eb-name.line', 'padding-block');
  assert.equal(LINE + 2 * pad, px(eb, '.eb-name', 'min-height'));
  assert.equal(pad + LINE / 2, 9.5 + 29 / 2);
  assert.match(rule(eb, '.eb-name.line > .qc-name'), /margin: 0;/); // bỏ lề âm của "Lịch mới"
});
test('ô trống ở Chỉnh lịch không hiện câu mẫu của "Lịch mới"', () => {
  assert.match(field, /examples !== undefined && <Examples/);
  assert.match(quick, /examples=\{/);
  assert.ok(!/examples/.test(screen));
});
test('bấm lại chữ sáng: tắt, bấm nữa thì sáng; số điện thoại không tắt được', () => {
  const body = screen.split('const toggleName = ')[1].split('\n  };')[0];
  let off = [];
  const run = codesNow => new Function('nameOff', 'codesNow', 'setNameOff', `return ${body}\n  };`)(off, codesNow, (v) => { off = v; });
  const codes = { lit: [{ start: 10, end: 13 }], extra: [{ start: 14, end: 17, word: 'xyz' }] };
  run(codes)(11);
  assert.deepEqual(off, [{ start: 10, end: 13, as: { type: 'name' } }]);
  run({ lit: [], extra: [] })(10);
  assert.deepEqual(off, []);
  run(codes)(14);
  assert.deepEqual(off, [{ start: 14, end: 17, as: { type: 'name' } }]);
  off = [];
  run(codes)(2);
  assert.deepEqual(off, []);
});
