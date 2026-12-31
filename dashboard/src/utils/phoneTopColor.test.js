import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOP_LEVEL, applyToDocument, createTopColor, isSolid } from './phoneTopColor.js';

const HOME = 'rgb(245, 245, 244)', CREAM = 'rgb(248, 243, 236)', WHITE = 'rgb(255, 255, 255)', CHAT = 'rgb(244, 242, 240)';
const setup = () => {
  const applied = [];
  return { applied, now: () => applied.at(-1), show: createTopColor(c => applied.push(c)) };
};

test('mở Chỉnh lịch rồi màn chọn trên Home, đóng lần lượt → màu trở về đúng màn bên dưới', () => {
  const { show, now } = setup();
  const home = show(HOME, TOP_LEVEL.home);
  assert.equal(now(), HOME);
  const edit = show(CREAM, TOP_LEVEL.edit);
  assert.equal(now(), CREAM);
  const picker = show(WHITE, TOP_LEVEL.picker);
  assert.equal(now(), WHITE);
  picker();
  assert.equal(now(), CREAM);
  edit();
  assert.equal(now(), HOME);
  home();
  assert.equal(now(), null, 'hết màn → màu mặc định');
});

test('màn dưới đóng trước hoặc gắn sau → vẫn theo màn trên cùng', () => {
  const { show, now } = setup();
  const picker = show(WHITE, TOP_LEVEL.picker); // mở kèm việc: màn chọn (con) gắn trước Chỉnh lịch (cha)
  const edit = show(CREAM, TOP_LEVEL.edit);
  assert.equal(now(), WHITE);
  const chat = show(CHAT, TOP_LEVEL.chat);
  edit();
  assert.equal(now(), CHAT);
  chat();
  assert.equal(now(), WHITE);
  picker();
  assert.equal(now(), null);
});

test('trang (gắn sau) không đè màu Home; rời Home → màu của trang', () => {
  const { show, now } = setup();
  const home = show(HOME, TOP_LEVEL.home);
  show(WHITE, TOP_LEVEL.page);
  assert.equal(now(), HOME);
  home();
  assert.equal(now(), WHITE);
});

test('gỡ hai lần, hai màn cùng màu, nền trong suốt → không đổi màu thừa', () => {
  const { show, applied } = setup();
  const a = show(WHITE, TOP_LEVEL.picker);
  const b = show(WHITE, TOP_LEVEL.picker); // hai màn chọn chồng nhau
  a(); a();
  show('rgba(0, 0, 0, 0)', TOP_LEVEL.chat)();
  assert.deepEqual(applied, [WHITE]);
  b();
  assert.deepEqual(applied, [WHITE, null]);
  assert.equal(isSolid('rgba(68, 64, 60, 0.5)'), false);
  assert.equal(isSolid('transparent'), false);
  assert.equal(isSolid(WHITE), true);
});

test('đặt theme-color + nền body; hết màn → trả lại như cũ', () => {
  const meta = { content: '#f5f5f4' };
  const doc = { querySelector: () => meta, body: { style: { backgroundColor: '' } } };
  const apply = applyToDocument(doc);
  apply(CREAM);
  assert.equal(meta.content, CREAM);
  assert.equal(doc.body.style.backgroundColor, CREAM);
  apply(null);
  assert.equal(meta.content, '#f5f5f4');
  assert.equal(doc.body.style.backgroundColor, '');
});

test('index.html dùng đúng màu đầu trang Home; máy tính giữ màu cũ', () => {
  const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const home = read('src/pages/home/phoneHome.css').match(/--ph-s100: (#\w+)/)[1];
  const html = read('index.html');
  assert.match(html, new RegExp(`<meta name="theme-color" content="${home}" />`));
  assert.match(html, /<meta name="theme-color" media="\(min-width: 769px\)" content="#333333" \/>/);
  assert.match(html, /viewport-fit=cover/);
});

// App đã cài trên Android: Chrome tô dải sau thanh vuốt bằng một màu cố định trong manifest, trang không đổi được khi đang chạy.
// Đáy Home và các màn chính đều trắng → manifest trắng. Thanh trạng thái phía trên vẫn theo <meta name="theme-color">.
test('dải sau thanh vuốt (manifest) cùng màu đáy trang Home', () => {
  const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const hex = c => c.toLowerCase().replace(/^#(\w)(\w)(\w)$/, '#$1$1$2$2$3$3');
  const sheet = hex(read('src/pages/home/phoneHome.css').match(/^\.ph-sheet \{[^}]*?background: (#\w+)/m)[1]);
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.equal(manifest.theme_color, sheet);
  assert.equal(manifest.background_color, sheet);
  assert.equal(manifest.display, 'standalone'); // không dùng fullscreen: nhân viên cần giờ và pin
});
