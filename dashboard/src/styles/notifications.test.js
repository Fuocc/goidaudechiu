import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const rule = (text, selector) => text.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';

test('nút lọc đang bật giữ viền 1px #f5f5f4 như Figma N5', () => {
  const text = css('./notifications.css');
  assert.match(rule(text, '.nt .nt-f'), /border: 1px solid #f5f5f4/);
  assert.doesNotMatch(rule(text, '.nt .nt-f.on'), /border/);
});

test('thông báo B2 trên cùng không có bóng (Figma B2); các lớp xếp phía sau vẫn có (B2b)', () => {
  const text = css('./utils.css');
  assert.match(rule(text, '.Toastify__toast.b2-toast'), /box-shadow: none !important/);
  assert.match(rule(text, '.Toastify__toast.b2-toast:not([data-depth="0"])'), /box-shadow: 0 6px 16px rgba\(0, 0, 0, \.12\)/);
});
