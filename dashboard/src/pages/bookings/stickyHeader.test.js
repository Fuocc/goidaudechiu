import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fullHeight, isLowScreen } from '../../utils/keyboardView.js';

// Hình sọc đầu trang đứng yên khi cuộn (chủ 27/12), như màn Thông báo: đầu trang nằm ngoài phần cuộn, tấm trắng bo góc bọc ngoài phần cuộn
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const rules = f => { const css = read(f).replace(/\/\*[\s\S]*?\*\//g, ''); return sel => css.split(`\n${sel} {`)[1]?.split('}')[0] ?? ''; };
const eb = rules('../../styles/edit-booking.css'), ss = rules('../../styles/select-screen.css'), nt = rules('../../styles/notifications.css');

// Thẻ có className này đóng trước khi phần cuộn mở = đầu trang không nằm trong phần cuộn
const closedBefore = (jsx, head, scroll) => {
  const start = jsx.indexOf(`<div className="${head}"`), end = jsx.indexOf(`<div className="${scroll}"`);
  assert.ok(start > 0 && end > start, `${head} đứng trước ${scroll}`);
  const between = jsx.slice(start, end);
  return between.match(/<\/div>/g).length >= between.match(/<div\b/g).length;
};

test('Chỉnh lịch, Lịch nhóm, các màn chọn và Thông báo: đầu trang nằm ngoài phần cuộn', () => {
  assert.ok(closedBefore(read('./EditBookingScreen.jsx'), 'eb-hero', 'eb-body'));
  assert.ok(closedBefore(read('./SelectScreen.jsx'), 'ss-hero', 'ss-sheet'));
  assert.ok(closedBefore(read('../../components/sidebar/NotificationScreen.jsx'), 'nt-top', 'nt-body'));
});

test('màn đứng cao cố định, đầu trang không co lại, chỉ phần dưới cuộn', () => {
  for (const [name, screen, head] of [['eb', eb('.eb'), eb('.eb-hero')], ['ss', ss('.ss'), ss('.ss-hero')], ['nt', nt('.nt'), nt('.nt-top')]]) {
    assert.match(screen, /position: fixed; inset: 0;[\s\S]*flex-direction: column/, name);
    assert.match(head, /flex(-shrink: 0|: none)/, name);
  }
  for (const box of ['.eb-body', '.eb-scroll']) assert.match(eb(box), /flex: 1; min-height: 0;/, box);
  assert.match(eb('.eb-scroll'), /overflow-y: auto/);
});

// Phần cuộn vừa bo góc vừa có nền trắng thì Chrome bỏ vẽ hình phía sau: hai góc thành đen khi cuộn (pm 27/12)
test('Chỉnh lịch: khung ngoài bo góc và cắt nội dung như các màn chọn; phần cuộn bên trong không bo góc, không nền', () => {
  const jsx = read('./EditBookingScreen.jsx');
  assert.match(jsx, /<div className="eb-body">\s*<div className="eb-scroll" ref=\{scrollRef\}/);
  const body = eb('.eb-body');
  assert.match(body, /background: #fff; border-radius: 20px 20px 0 0/);
  assert.match(body, /overflow: hidden/);
  assert.match(body, /z-index: 1/, 'nằm trên phần hình thò xuống');
  for (const [name, inner] of [['eb-scroll', eb('.eb-scroll')], ['eb-sheet', eb('.eb-sheet')], ['ss-scroll', ss('.ss-scroll')]]) assert.ok(!/border-radius|box-shadow|background/.test(inner), name);
});

test('Chọn giờ: giờ đang chọn cuộn vào phần còn thấy, không tính phần nằm sau nút dưới cùng', () => {
  assert.match(read('./TimePickerScreen.jsx'), /\(sc\.clientHeight - foot\) \* 0\.4/);
});

test('vuốt trên hình đầu trang hoặc lịch ngắn không cuộn Home phía sau', () => {
  assert.match(eb('.eb-hero'), /touch-action: none/);
  assert.match(ss('.ss-hero'), /touch-action: none/);
  assert.match(eb('.eb-scroll'), /overscroll-behavior: contain/);
  assert.match(eb('.eb-sheet'), /min-height: calc\(100% \+ 1px\)/, 'luôn có chỗ cuộn nên contain có tác dụng');
  for (const [name, list, after] of [['ss', ss('.ss-scroll'), ss('.ss-scroll::after')], ['nt', nt('.nt-list'), nt('.nt-list::after')]]) {
    assert.match(list, /position: (relative|absolute)/, name);
    assert.match(list, /overscroll-behavior: contain/, name);
    assert.match(after, /position: absolute;.*height: calc\(100% \+ 1px\)/, name);
  }
  for (const bar of [ss('.ss-head'), ss('.ss-foot'), nt('.nt-top')]) assert.match(bar, /touch-action: none/);
});

test('màn thấp (máy nằm ngang): đầu trang gọn còn 72; bàn phím mở trên máy đứng thì không đổi', () => {
  assert.match(eb('.eb[data-low] .eb-hero'), /flex-direction: row;.*height: calc\(72px/);
  const upright = fullHeight(null, { width: 360, view: 640, typing: false });
  assert.equal(isLowScreen(upright.full), false);
  assert.equal(isLowScreen(fullHeight(upright, { width: 360, view: 340, typing: true }).full), false, 'đang gõ');
  assert.equal(isLowScreen(fullHeight(upright, { width: 640, view: 360, typing: true }).full), true, 'xoay ngang');
  assert.equal(isLowScreen(fullHeight(null, { width: 667, view: 375, typing: false }).full), true);
  assert.equal(isLowScreen(568), false, 'iPhone nhỏ nhất, để đứng');
});
