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

test('đầu trang đứng yên khi cuộn (chủ 27/12): nền kín cả vùng tai thỏ, góc bo khớp thân, trên mọi lớp của thân và dưới các khay', () => {
  const top = rule('.ph-top'), corner = rule('.ph-top::after');
  assert.match(top, /position: sticky; top: var\(--safe-area-top\)/);
  assert.match(top, /background: var\(--ph-s100\)/);
  assert.match(rule('.ph-top::before'), /bottom: 100%; height: var\(--safe-area-top\); background: inherit/);
  const layer = px('.ph-top', 'z-index')[0];
  assert.ok(layer > px('.ph-fx', 'z-index')[0], 'mèo check-in và dòng đang rời đi chạy bên dưới');
  assert.ok(layer < 1000, 'khay và thông báo vẫn nằm trên');
  assert.match(corner, /top: 100%/);
  assert.match(corner, /pointer-events: none/);
  assert.equal(px('.ph-top::after', 'height')[0], px('.ph-sheet', 'border-radius')[0]);
  assert.deepEqual(px('.ph-top::after', 'border-radius'), px('.ph-sheet', 'border-radius'));
  assert.ok(!/overflow/.test(rule('.ph-home')), 'khung bao mà cắt hoặc cuộn thì đầu trang không dính được nữa');
});

test('dải ngày: ô ngày nào cũng rộng bằng nhau, không theo số (chủ 1/1); máy hẹp thì vừa 1/7 màn', () => {
  assert.match(rule('.ph-wday'), /width: 100%; max-width: 52px;/);
  assert.equal(px('.ph-wday', 'padding')[1], 0, 'không còn rộng theo chữ');
});
