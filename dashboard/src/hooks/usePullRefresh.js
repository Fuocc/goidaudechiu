import { useEffect, useRef } from 'react';
import { phoneToast } from '../components/phoneToast';
import { runSpring } from '../components/motion/spring';
import { PULL, pullAxis, pullBack, pullHead, pullIcon, pullSplit, pullTo } from '../utils/pullRefresh';
import { within } from '../utils/timeLimit';

const LOAD_MS = 15000;
// Máy hiểu touch-action: pan-down: ở đầu trang, kéo xuống luôn là của mình, kể cả khi trình duyệt không cho chặn
const DOWN_ONLY = !!globalThis.CSS?.supports?.('touch-action', 'pan-down');
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Kéo xuống ở đầu trang để tải lại, dùng chung cho Home, Thông báo và các màn "Chọn …" (docs/ui-motion.md).
 * Đầu trang và nội dung cùng đi xuống theo ngón tay, buông ra thì nảy về ngay, không đợi tải xong. Vạch mảnh ở mép dưới đầu trang báo đang tải / đã xong.
 * frameRef = khung của màn, có [data-pull-frame]. Trong khung:
 *   [data-pull="move"] đi xuống;  [data-pull="stay"] và .ss-foot đứng yên dù nằm trong phần đi xuống;
 *   [data-pull-sticky] (đặt thêm trên phần "move") dính ở đầu trang khi cuộn: trang cuộn tới đâu thì bớt hạ tới đó;
 *   [data-pull="off"] không kéo được từ đây;  <PullIcon /> và <PullLine />.
 * scrollRef = phần cuộn; bỏ trống = cả trang cuộn (Home).
 * near = trang mới cuộn xuống chừng này (px) thì vẫn kéo được. Home, Thông báo và các màn "Chọn …" truyền PULL.near; bỏ trống = phải ở đúng đầu trang (các trang danh sách kiểu cũ giữ như trước).
 * Khung có data-pull-top khi đang ở đầu trang: pull-refresh.css không cho trình duyệt giành cú kéo xuống.
 * load() → Promise. Lỗi thì báo và giữ nguyên nội dung cũ. Đang tải mà kéo nữa thì không tải thêm.
 */
export function usePullRefresh(active, frameRef, scrollRef, load, near = 0) {
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const frame = frameRef.current;
    if (!active || !frame) return undefined;
    return createPull(frame, () => (scrollRef ? scrollRef.current : document.scrollingElement), () => latest.current(), near);
  }, [active, frameRef, scrollRef, near]);
}

export function createPull(frame, scroller, load, near = 0) {
  const scrolled = () => scroller()?.scrollTop ?? 0;
  const own = el => el.closest('[data-pull-frame]') === frame;
  const all = sel => [...frame.querySelectorAll(sel)].filter(own);
  let parts = null, y = 0, g = null, stop = null, busy = false, gone = false, ate = -1e9, timer = 0;

  const place = (v) => {
    y = v;
    parts ??= { move: all('[data-pull="move"]'), stay: all('[data-pull="stay"], .ss-foot'), icon: all('.pr-icon')[0] };
    const head = v && parts.move.some(el => el.hasAttribute('data-pull-sticky')) ? pullHead(v, scrolled()) : v;
    parts.move.forEach((el) => {
      const at = el.hasAttribute('data-pull-sticky') ? head : v;
      el.style.transform = at ? `translateY(${at}px)` : '';
    });
    parts.stay.forEach((el) => { el.style.transform = v ? `translateY(${-v}px)` : ''; });
    if (parts.icon) {
      const i = pullIcon(head);
      parts.icon.style.opacity = i.opacity;
      parts.icon.style.transform = `translateY(${-head / 2}px) translateY(-50%) scale(${i.scale})`;
      parts.icon.firstElementChild.style.transform = reduced() ? '' : `rotate(${i.turn}deg)`;
      parts.icon.classList.toggle('ready', i.ready);
    }
    if (!v) parts = null;
  };
  const release = (v = 0) => {
    stop?.();
    stop = null;
    if (!y) return;
    if (reduced()) { place(0); return; }
    stop = runSpring({ from: y, v, to: 0, onFrame: at => place(Math.max(0, at)), onDone: () => { stop = null; } });
  };

  const line = (state) => { const el = all('.pr-line')[0]; if (el) el.dataset.s = state; };
  const run = async () => {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    line('');
    void frame.offsetWidth; // vạch của lần trước còn đang mờ: về đầu rồi mới chạy
    line('run');
    frame.setAttribute('aria-busy', 'true');
    let ok = true;
    try { await within(LOAD_MS, load); } catch (err) { ok = false; console.warn('[kéo để tải lại]', err?.message); }
    busy = false;
    if (gone) return; // đã rời màn: không báo gì nữa
    frame.removeAttribute('aria-busy');
    line(ok ? 'done' : 'fail');
    timer = setTimeout(() => line(''), 800);
    if (!ok) phoneToast('Không tải lại được, thử lại nhé', { toastId: 'pull-refresh-failed' });
  };

  const down = (e) => {
    if (e.touches.length > 1) { if (g) release(); g = null; return; }
    const t = e.target, box = t.closest('[role="dialog"]');
    if (!own(t) || (box && box !== frame && frame.contains(box)) || t.closest('[data-pull="off"], [data-pull="stay"], .ss-foot')) return;
    if (t === document.activeElement && t.matches('input, textarea')) return; // đang chọn chữ trong ô
    const from = Math.max(0, scrolled());
    if (from > near) return;
    stop?.(); // bắt lại giữa lúc đang nảy về
    stop = null;
    const p = e.touches[0];
    g = { x: p.clientX, y: p.clientY, from, base: pullBack(y), on: false, v: 0, last: p.clientY, lastAt: performance.now() };
  };
  const move = (e) => {
    if (!g) return;
    const p = e.touches[0], now = performance.now();
    if (!g.on) {
      const axis = pullAxis({ dx: p.clientX - g.x, dy: p.clientY - g.y });
      if (!axis) return;
      if (axis === 'no' || (!e.cancelable && !DOWN_ONLY)) { g = null; release(); return; }
      if (e.cancelable) e.preventDefault(); // chặn từ cú nhích đầu tiên, không thì trình duyệt giành lấy để cuộn hoặc tự tải lại trang
      if (p.clientY - g.y < PULL.slop) return;
      g.on = true;
      g.y = p.clientY;
    }
    if (e.cancelable) e.preventDefault();
    const before = y;
    const { scroll, pull } = pullSplit(g.from, p.clientY - g.y);
    if (g.from) { const el = scroller(); if (el) el.scrollTop = scroll; }
    place(pullTo(g.base + (g.from ? pull : p.clientY - g.y)));
    g.v = ((y - before) / Math.max(1, now - g.lastAt)) * 1000;
    g.lastAt = now;
  };
  const up = (e) => {
    if (!g) return;
    const { on, v, lastAt } = g;
    g = null;
    if (on) ate = performance.now();
    const far = on && e.type === 'touchend' && y >= PULL.trigger;
    release(performance.now() - lastAt > 80 ? 0 : v);
    if (far) run();
  };
  // Kéo xong thì cú nhấc tay không phải là bấm vào dòng bên dưới
  const eat = (e) => { if (performance.now() - ate < 350) { e.preventDefault(); e.stopPropagation(); } };

  const atTop = () => {
    frame.toggleAttribute('data-pull-top', scrolled() <= near);
    if (y) place(y); // trang cuộn lúc màn còn đang hạ: đầu trang theo kịp ngay
  };
  atTop();
  document.addEventListener('scroll', atTop, { passive: true, capture: true });
  frame.addEventListener('touchstart', down, { passive: true });
  frame.addEventListener('touchmove', move, { passive: false });
  frame.addEventListener('touchend', up);
  frame.addEventListener('touchcancel', up);
  frame.addEventListener('click', eat, true);
  return () => {
    gone = true;
    clearTimeout(timer);
    stop?.();
    if (y) place(0);
    line('');
    frame.removeAttribute('aria-busy');
    document.removeEventListener('scroll', atTop, { capture: true });
    frame.removeAttribute('data-pull-top');
    frame.removeEventListener('touchstart', down);
    frame.removeEventListener('touchmove', move);
    frame.removeEventListener('touchend', up);
    frame.removeEventListener('touchcancel', up);
    frame.removeEventListener('click', eat, true);
  };
}
