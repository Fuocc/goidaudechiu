import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Nút bút chì trên ảnh khách ở "Thêm khách hàng mới" (Figma Avatar picker 58758:1460): ô trắng đặc, không viền, không mờ
const css = fs.readFileSync(new URL('../../styles/select-screen.css', import.meta.url), 'utf8');
const rule = sel => Object.fromEntries((css.split(`\n${sel} {`)[1]?.split('}')[0] ?? '').split(';').map(d => d.split(/:(.*)/s).slice(0, 2).map(x => x?.trim())).filter(d => d[0]));
const px = v => parseFloat(v);

test('ô 32, bo 10, trắng đặc, bóng nhẹ, bút chì 16 màu #1C1917', () => {
  const b = rule('.cf-edit.tap');
  assert.deepEqual([b.width, b.height, b['border-radius'], b.border, b.background, b['box-shadow'], b.color],
    ['32px', '32px', '10px', '0', '#fff', '0 1px 4px rgba(0, 0, 0, .14)', '#1c1917']);
  assert.ok(!Object.keys(b).some(k => k.includes('backdrop-filter') || k === 'opacity'));
  assert.match(fs.readFileSync(new URL('./CreateCustomerScreen.jsx', import.meta.url), 'utf8'), /className="cf-edit tap"[^]*?<Pencil size=\{16\} color="currentColor" \/>/);
});

test('ở máy 360 và 412, ô và bóng (5px mỗi phía) nằm trọn trong vùng cuộn, không đè ô Họ Tên', () => {
  const b = rule('.cf-edit.tap'), av = rule('.cf-av'), head = rule('.cf-head');
  const left = px(rule('.cf .ss-scroll').padding.split(' ')[1]) + px(head.padding.split(' ')[1]);
  const right = left + px(av.width) - px(b.right) + 5;
  for (const width of [360, 412]) assert.ok(right <= width, `${right} > ${width}`);
  assert.ok(-px(b.bottom) + 5 <= px(head['margin-bottom']));
  assert.equal(av.overflow, undefined);
});

test('các ô nhập thẳng hàng với tiêu đề, ảnh và nút: cách mép 24, rộng 327 ở máy 375 (Figma Fields 58758:1633)', () => {
  const scroll = px(rule('.cf .ss-scroll').padding.split(' ')[1]);
  const inset = sel => scroll + px((rule(sel).padding ?? '0 0').split(' ')[1]);
  assert.equal(inset('.cf-head'), 24);
  assert.equal(inset('.cf-fields'), 24);
  assert.equal(375 - 2 * inset('.cf-fields'), 327);
  // Máy 360: chữ mẫu "ví dụ: +84 968683368" rộng nhất 170.2 (Inter 16px, đo từ file font) vẫn nằm trọn cạnh ô mã quốc gia
  const [box, gap] = [px(rule('.cf-cc').width), px(rule('.cf-ph').gap)];
  assert.ok(360 - 2 * inset('.cf-fields') - box - gap - 2 * 15 - 2 >= 170.2);
});
