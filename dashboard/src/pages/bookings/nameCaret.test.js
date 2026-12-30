import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carryRange } from './nameCaret.js';

// "|" là con trỏ, "[...]" là phần đang chọn
const at = (marked) => { const a = marked.search(/[|[]/), text = marked.replace(/[|[\]]/g, ''); return [text, a, marked.includes('[') ? marked.indexOf(']') - 1 : a]; };
const show = (text, [a, b]) => (a === b ? `${text.slice(0, a)}|${text.slice(a)}` : `${text.slice(0, a)}[${text.slice(a, b)}]${text.slice(b)}`);
const go = (from, next) => { const [old, a, b] = at(from); return show(next, carryRange(old, next, a, b)); };

test('chọn cả tên lúc khách đang lưu: vẫn chọn cả tên, chữ gõ tiếp thay hết', () => {
  assert.equal(go('[huynh 1245]', 'Chị Huỳnh'), '[Chị Huỳnh]');
  assert.equal(go('[huynh 1245] ', 'Chị Huỳnh'), '[Chị Huỳnh]');
  assert.equal(go('[Chị Lan]', 'Chị Huỳnh'), '[Chị Huỳnh]');
});
test('con trỏ hay phần chọn ở giữa tên đứng yên tại đúng chữ đó', () => {
  assert.equal(go('Chị Hu|ỳnh 1245', 'Chị Huỳnh'), 'Chị Hu|ỳnh');
  assert.equal(go('hu|ynh 1245', 'Chị Huỳnh'), 'Chị Hu|ỳnh');
  assert.equal(go('[huynh] 1245', 'Chị Huỳnh'), 'Chị [Huỳnh]');
  assert.equal(go('1245 lan| anh', 'Chị Lan Anh'), 'Chị Lan| Anh');
  assert.equal(go('|huynh 1245', 'Chị Huỳnh'), '|Chị Huỳnh');
  assert.equal(go('huynh 1245|', 'Chị Huỳnh'), 'Chị Huỳnh|', 'cuối dòng vẫn là cuối dòng, như trước');
});
test('chữ ở đó không còn trong tên mới: đứng cạnh chữ còn lại, không chọn nhầm chữ khác', () => {
  assert.equal(go('lan [1245]', 'Chị Lan Anh'), 'Chị Lan Anh|');
  assert.equal(go('lan 12|45 yvn', 'Chị Lan Anh'), 'Chị Lan| Anh');
  assert.equal(go('la|n', 'Chị Huỳnh'), 'Ch|ị Huỳnh');
});
test('chỉ đặt lại con trỏ khi ô đang được gõ và chữ không phải do người gõ', () => {
  const body = readFileSync(new URL('./nameCaret.js', import.meta.url), 'utf8').split('export function useNameCaret(ref, text) {')[1].replace(/\}\s*$/, '');
  const run = (value, text, focus = true) => { const set = [], el = { value, selectionStart: 0, selectionEnd: value.length, selectionDirection: 'none', setSelectionRange: (...x) => set.push(x) }; let effect;
    new Function('ref', 'text', 'document', 'useLayoutEffect', 'carryRange', body)({ current: el }, text, { activeElement: focus ? el : null }, f => { effect = f; }, carryRange); el.value = text; effect(); return set; };
  assert.deepEqual(run('huynh 1245', 'Chị Huỳnh'), [[0, 9, 'none']]);
  assert.deepEqual(run('Bé Ni', 'Bé Ni'), [], 'người vừa gõ');
  assert.deepEqual(run('Bé\nNi', 'Bé Ni'), [], 'dán nhiều dòng: TitleField tự lo');
  assert.deepEqual(run('huynh 1245', 'Chị Huỳnh', false), [], 'đã rời ô');
  assert.match(readFileSync(new URL('./EditBookingScreen.jsx', import.meta.url), 'utf8'), /useNameCaret\(nameRef, nameText\)/);
});
