import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PULL, pullAxis, pullBack, pullHead, pullIcon, pullSplit, pullTo } from './pullRefresh.js';

test('kéo có sức ghì: luôn đi chậm hơn ngón tay, càng xa càng nặng, không quá max', () => {
  assert.equal(pullTo(0), 0);
  assert.equal(pullTo(-40), 0, 'không bao giờ đẩy màn lên');
  let last = 0, step = Infinity;
  for (let dy = 20; dy <= 800; dy += 20) {
    const y = pullTo(dy);
    assert.ok(y > last && y < dy && y < PULL.max && y - last < step);
    step = y - last; last = y;
  }
});
test('kéo khoảng 130px là đủ để tải lại, kéo ngắn thì chưa', () => {
  assert.ok(pullTo(90) < PULL.trigger);
  assert.ok(pullTo(135) >= PULL.trigger);
});
test('bắt lại giữa chừng: màn đứng đúng chỗ đang ở', () => {
  for (const y of [1, 20, 56, 90, 140]) assert.ok(Math.abs(pullTo(pullBack(y)) - y) < 0.001);
  assert.equal(pullBack(0), 0);
});
test('chỉ nhận khi kéo thẳng xuống: cuộn lên, vuốt ngang, chéo về ngang thì không', () => {
  const at = (dx, dy) => pullAxis({ dx, dy });
  assert.equal(at(0, 0), null);
  assert.equal(at(0, 3), 'pull');
  assert.equal(at(4, 10), 'pull');
  assert.equal(at(0, -3), 'no');
  assert.equal(at(12, 4), 'no');
  assert.equal(at(-12, 4), 'no');
});
test('hình tròn rõ dần, tới mốc thì hiện hẳn', () => {
  assert.equal(pullIcon(5).opacity, 0);
  const mid = pullIcon(35);
  assert.ok(mid.opacity > 0 && mid.opacity < 1 && !mid.ready);
  assert.deepEqual([pullIcon(PULL.trigger).opacity, pullIcon(PULL.trigger).scale, pullIcon(PULL.trigger).ready], [1, 1, true]);
});
// Chrome chỉ báo ngón tay đi sau khoảng 15px: kéo chậm thì cú báo đầu tiên tới sau 300 ms, trước đây bị coi là đang giữ và bỏ luôn (chủ 28/12)
test('kéo chậm vẫn là kéo, đặt tay bao lâu cũng vậy', () => {
  for (const rested of [40, 350, 1200]) assert.equal(pullAxis({ dx: 1, dy: 15, rested }), 'pull');
});
test('trang đang cuộn xuống một chút: cú kéo cuộn trang về trước, phần còn lại mới kéo màn xuống', () => {
  assert.ok(PULL.near >= 56, 'thanh địa chỉ của Chrome cao 56: Home ít lịch vẫn cuộn được chừng đó');
  assert.deepEqual([pullSplit(0, 40), pullSplit(56, 40), pullSplit(56, 56), pullSplit(56, 90)], [{ scroll: 0, pull: 40 }, { scroll: 16, pull: 0 }, { scroll: 0, pull: 0 }, { scroll: 0, pull: 34 }]);
  assert.deepEqual(pullSplit(56, -10), { scroll: 66, pull: 0 }, 'đưa tay ngược lên thì cuộn tiếp');
});
// Chủ 29/12: vuốt lên lúc màn còn nảy về thì thân ló ra phía trên đầu trang
test('trang cuộn lúc màn còn đang hạ: đầu trang luôn che mép trên của thân, không hở, không ra ngoài màn', () => {
  const H = 72;
  for (let y = 0; y <= PULL.max; y += 5) {
    assert.equal(pullHead(y, 0), y, 'kéo bình thường: đi cùng thân như trước');
    assert.equal(pullHead(y, -30), y, 'iPhone nảy quá đầu trang');
    for (let s = 0; s <= 400; s += 7) {
      const head = pullHead(y, s), sheet = H + y - s;
      assert.ok(head >= 0 && sheet <= head + H, `y=${y} s=${s}: không hở dưới đầu trang`);
      assert.ok(head === 0 || sheet >= head, `y=${y} s=${s}: thân không ló ra phía trên`);
    }
  }
});
test('Home: đầu trang được đánh dấu là dính, phía trên có nền che cao bằng mức kéo tối đa', () => {
  assert.match(read('../pages/home/PhoneHome.jsx'), /<header className="ph-top" data-pull="move" data-pull-sticky>/);
  const cover = read('../styles/pull-refresh.css').match(/\.ph-home > \.ph-top::before \{ height: calc\(var\(--safe-area-top\) \+ (\d+)px\); \}/);
  assert.ok(+cover[1] >= PULL.max);
});
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
test('Home, Thông báo và các màn chọn: ở đầu trang trình duyệt không được giành cú kéo xuống', () => {
  const css = read('../styles/pull-refresh.css');
  const rule = sel => css.split('\n').find(l => l.includes(sel) && l.includes('touch-action')) || '';
  for (const sel of ['.ph-home[data-pull-top] {', '.ph-home[data-pull-top] .ph-week', '.nt[data-pull-top] .nt-list', '.nt[data-pull-top] .nt-state', '.ss[data-pull-top] .ss-scroll']) assert.match(rule(sel), /touch-action: (pan-x )?pan-down;/, sel);
  assert.match(read('../hooks/usePullRefresh.js'), /toggleAttribute\('data-pull-top', scrolled\(\) <= near\)/);
});
test('kéo xuống: hình mèo giữ nguyên cỡ, phần hở phía trên là sọc cùng màu, cao hơn quãng kéo xa nhất', () => {
  const hook = read('../hooks/usePullRefresh.js'), css = read('../styles/select-screen.css'), screen = read('../pages/bookings/SelectScreen.jsx');
  assert.ok(!/data-pull="art"/.test(hook + css + screen + read('../styles/pull-refresh.css')));
  assert.match(screen, /className="ss-stripes" style=\{\{ backgroundColor: tint/);
  const [, w, h] = css.match(/\.ss-stripes \{[^}]*aspect-ratio: (\d+) \/ (\d+)/);
  assert.ok(360 * h / w >= PULL.max, 'máy hẹp nhất 360px vẫn kín');
  assert.ok(!/\.ss-hero::before/.test(css), 'không còn nền trắng phía trên');
  for (const f of ['CustomerPickerScreen', 'ServicePickerSheet', 'StaffPickerScreen', 'TimePickerScreen', 'CreateCustomerScreen']) assert.match(read(`../pages/bookings/${f}.jsx`), /art=\{art\} tint="#[0-9a-f]{6}"/, f);
});
test('chỉ Home, Thông báo và các màn chọn kéo được khi trang đã cuộn xuống một chút; trang danh sách kiểu cũ thì không (chủ 27/12)', () => {
  const hook = read('../hooks/usePullRefresh.js'), args = p => read(p).match(/ usePullRefresh\((.*)\);/)[1];
  assert.match(hook, /usePullRefresh\(active, frameRef, scrollRef, load, near = 0\)/);
  assert.match(hook, /if \(from > near\) return;/);
  assert.ok(!/PULL\.near/.test(hook.replace(/\/\*\*[^]*?\*\//g, '')));
  for (const p of ['../pages/home/PhoneHome.jsx', '../components/sidebar/NotificationScreen.jsx', '../pages/bookings/SelectScreen.jsx']) assert.match(args(p), /onRefresh, PULL\.near$/, p);
  assert.match(args('../components/PullRefresh.jsx'), /onRefresh$/);
});
