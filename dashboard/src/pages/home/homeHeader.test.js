import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Đầu trang Home (Figma H3 58706:833): mọi thứ nằm trên lề 24 mỗi bên. Tính từ chính các con số trong CSS.
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const css = read('./phoneHome.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = sel => css.split(`\n${sel} {`)[1]?.split('}')[0] ?? '';
const px = (sel, prop) => (rule(sel).match(new RegExp(`(?:^|[;\\s])${prop}:([^;]+)`))?.[1] ?? '').trim().split(/\s+/).map(v => parseFloat(v) || 0);

test('nút chi nhánh: ảnh, tên và mũi tên chung một nút, bắt đầu 12px trước ảnh, cao 48, bo 10', () => {
  const button = read('./PhoneHome.jsx').match(/<button ref=\{branchBtn\}[\s\S]*?<\/button>/)[0];
  for (const part of ['ph-branch-img', 'ph-branch-name', 'ph-caret-slot']) assert.ok(button.includes(part), part);
  assert.equal(read('./PhoneHome.jsx').match(/setPickBranch\(true\)/g).length, 1, 'chỉ một chỗ bấm');
  assert.equal(button.match(/\btap\b/g).length, 1, 'chỉ một vệt chạm');
  assert.deepEqual([px('.ph-branch', 'height'), px('.ph-branch', 'padding'), px('.ph-branch', 'border-radius')], [[48], [0, 12], [10]]);
});

test('lề 24: ảnh chi nhánh, số ngày lớn, ảnh tài khoản, thứ / ngày', () => {
  const top = px('.ph-top', 'padding')[0];
  assert.equal(top + px('.ph-branch', 'padding')[1], 24);
  assert.equal(top + px('.ph-icons', 'padding-right')[0], 24);
  assert.equal(2 * top + px('.ph-branch', 'height')[0], 72);
  assert.equal(px('.ph-day', 'padding')[1] + px('.ph-big, .ph-wd', 'padding')[1], 24);
  assert.equal(px('.ph-sheet', 'border')[0], 0, 'viền thân không đẩy nội dung vào');
});

test('ảnh tài khoản 35 nhưng vùng chạm 48; khung chờ chừa đúng 35 nên chuông không nhảy', () => {
  assert.equal(px('.ph-icon', 'width')[0], 48);
  assert.equal(px('.ph-acct', 'width')[0], 35);
  for (const sel of ['.ph-acct', '.ph-acct img', '.ph-branch-img']) assert.equal(px(sel, 'border-radius')[0], 8.75, sel);
  assert.equal(48 + 2 * px('.ph-acct-btn', 'margin')[1], 35);
  assert.equal(px('.ph-acct-gap', 'width')[0], 35);
});
