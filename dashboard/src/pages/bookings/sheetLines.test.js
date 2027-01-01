import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';

// Chấm đầu dòng trong các khay cảnh báo (chủ 1/1: không thấy chấm)
let vite, html;
before(async () => {
  vite = await createServer({ root: new URL('../../..', import.meta.url).pathname, server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error' });
  const React = (await import('react')).default, { renderToStaticMarkup } = await import('react-dom/server');
  const { SheetLines } = await vite.ssrLoadModule('/src/pages/bookings/EditSheet.jsx');
  html = lines => renderToStaticMarkup(React.createElement(SheetLines, { lines }));
});
after(() => vite?.close());
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('mỗi vấn đề một dòng, chấm do app vẽ nên không tùy trình duyệt', () => {
  assert.equal(html([{ lead: 'Hết giường', value: '' }, { lead: 'Trễ', value: '5 phút' }]),
    '<ul role="list"><li><span class="ebs-lead">Hết giường</span></li><li><span class="ebs-lead">Trễ</span> <b>5 phút</b></li></ul>');
  const css = read('../../styles/edit-booking.css');
  assert.match(css, /\.ebs-text li::before \{ content: '•'; position: absolute;/);
  assert.match(css, /\.ebs-text ul \{[^}]*list-style: none;/, 'không thành hai chấm');
});
test('khay nào liệt kê vấn đề cũng dùng chung SheetLines, kể cả nhóm', () => {
  for (const f of ['./EditBookingScreen.jsx', '../home/HomeCheckIn.jsx']) {
    const src = read(f);
    assert.equal(src.match(/<SheetLines /g).length, 2, f);
    assert.ok(!/<ul/.test(src), f);
  }
});
