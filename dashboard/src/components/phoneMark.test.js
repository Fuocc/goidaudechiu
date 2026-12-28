import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
// Nền sáng rộng hơn mấy số 3px mỗi bên: nằm trên thì che một phần ba số bên cạnh (chủ 28/12)
test('nền sáng nằm dưới cả số điện thoại, không che số bên cạnh', () => {
  const css = read('../styles/phone-match.css'), rule = sel => css.split('\n').find(l => l.startsWith(`${sel} {`)) || '';
  assert.match(read('./PhoneMark.jsx'), /<span className="pm-num">\{before\}\{hit && .*\}\{after\}<\/span>/, 'khung bọc cả số, không chỉ phần sáng');
  assert.match(rule('.pm-num'), /isolation: isolate/);
  assert.ok(!/isolation|z-index|opacity|transform/.test(rule('.pm-hit')), 'phần sáng mà thành lớp riêng thì nền lại nằm trên số bên cạnh');
  assert.match(rule('.pm-hit::before'), /z-index: -1/);
});
test('mấy số đang bay dừng phía trên số điện thoại, không đè lên', () => {
  assert.match(read('../pages/bookings/nameMorph.js'), /to\.top - to\.height - LAND_GAP - snap\.from\.top/);
});
