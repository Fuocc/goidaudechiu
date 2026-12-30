import { useEffect, useRef, useState } from 'react';
import { edgeSpeed, scrollEdges, setHolding } from './dragAssist.js';

const HOLD_MS = 400;
const GLIDE_MS = 200; // vừa cuộn trong khoảng này = trang còn đang trôi
const moved = (list, from, to) => { const next = list.slice(); next.splice(to, 0, next.splice(from, 1)[0]); return next; };

/**
 * Giữ 400ms để nhấc một dòng lên, kéo đổi thứ tự, buông → onDrop(thứ tự mới, { from, to }). Một cách kéo cho cả app (chủ 30/11):
 * dịch vụ trong Chỉnh lịch / Lịch nhóm (ServiceRows) và người rảnh trên Home (chủ 30/12).
 * ids theo đúng thứ tự các dòng; mỗi dòng có data-id và onPointerDown = down(e, id); khung chứa đúng các dòng đó nhận {...list}.
 *   onTap(id)   chạm rồi buông trước khi nhấc (Home không truyền: dòng tự nhận click, để bàn phím và trình đọc màn hình dùng được)
 * Trình duyệt giành lại ngón tay (pointercancel: trang bắt đầu cuộn, cuộc gọi tới…) → dòng về chỗ cũ, không gọi onDrop.
 * Chạm lúc trang còn đang trôi chỉ để dừng trang, không nhấc: Chrome không cho chặn cuộn của lần chạm đó.
 *   canLift()   hỏi lại đúng lúc sắp nhấc: false thì thôi
 *   onLift(id)  vừa nhấc lên;  onEnd() vừa buông, gọi trước onDrop
 *   page        danh sách nằm thẳng trên trang: { edges() → { top, bottom } }. Cả trang cuộn, và trong lúc kéo thì kéo để tải lại / vuốt sang Chat không nhận ngón tay
 */
export function useRowDrag({ ids, onDrop, onTap, onLift, onEnd, canLift, page = null, gap = 4 }) {
  const [liftId, setLiftId] = useState(null);
  const rowsRef = useRef(null);
  const pend = useRef(null);
  const drag = useRef(null);
  const droppedAt = useRef(-1e9);
  const scrolledAt = useRef(-1e9);
  const latest = useRef({});
  latest.current = { ids, onDrop, onLift, onEnd, canLift, page };

  // Đang kéo thì chặn trình duyệt tự cuộn theo ngón tay (đăng ký sẵn, không thụ động, để iOS / Android tôn trọng);
  // trang chỉ cuộn khi dòng đang kéo tới gần mép trên / dưới (tick bên dưới)
  useEffect(() => {
    const stop = (e) => {
      if (!drag.current) return;
      if (e.cancelable === false) { giveUp.current(); return; } // trang đã cuộn theo ngón tay rồi
      e.preventDefault();
      if (latest.current.page) e.stopPropagation();
    };
    // Tới sau pointerdown. Không thụ động: nếu thụ động thì lần chạm nào Chrome cũng báo là không chặn được
    const start = (e) => { if (e.cancelable === false) cancelPend(); };
    const scrolled = (e) => {
      const el = pend.current?.el || rowsRef.current;
      if (!el || !e.target?.contains?.(el)) return; // chỗ khác cuộn
      scrolledAt.current = performance.now();
      cancelPend(); // trang còn chạy dưới ngón tay
    };
    document.addEventListener('touchmove', stop, { passive: false, capture: true });
    document.addEventListener('touchstart', start, { passive: false, capture: true });
    document.addEventListener('scroll', scrolled, { passive: true, capture: true });
    return () => {
      document.removeEventListener('touchmove', stop, { capture: true });
      document.removeEventListener('touchstart', start, { capture: true });
      document.removeEventListener('scroll', scrolled, { capture: true });
      if (drag.current) cancelAnimationFrame(drag.current.raf);
      clearTimeout(pend.current?.timer);
      setHolding(false);
    };
  }, []);

  const cancelPend = () => {
    if (!pend.current) return;
    clearTimeout(pend.current.timer);
    pend.current.el.classList.remove('charge');
    pend.current = null;
    if (!drag.current) setHolding(false);
  };

  const down = (e, id) => {
    if (drag.current || e.button) return;
    if (performance.now() - scrolledAt.current < GLIDE_MS) return;
    const el = e.currentTarget;
    el.classList.add('charge');
    setHolding(true);
    pend.current = { id, el, x: e.clientX, y: e.clientY, timer: 0 };
    // Buông tay ở ngoài danh sách trước khi nhấc → bỏ giữ
    const off = () => { window.removeEventListener('pointerup', off); window.removeEventListener('pointercancel', off); if (!drag.current) cancelPend(); };
    window.addEventListener('pointerup', off);
    window.addEventListener('pointercancel', off);
    if (ids.length > 1) pend.current.timer = setTimeout(() => lift(e.pointerId, e.clientY), HOLD_MS);
  };

  const lift = (pointerId, y) => {
    const p = pend.current; pend.current = null;
    if (!p) return;
    p.el.classList.remove('charge');
    if (latest.current.canLift?.() === false) { setHolding(false); return; }
    const rows = [...rowsRef.current.children];
    const from = rows.indexOf(p.el);
    const scroller = page ? document.scrollingElement : p.el.closest('.eb-scroll');
    const d = { id: p.id, el: p.el, from, to: from, y0: y, y, rows, h: p.el.offsetHeight + gap, scroller, st0: scroller?.scrollTop || 0, raf: 0 };
    drag.current = d;
    // Gần mép trên / dưới → tự cuộn; dòng đang kéo vẫn nằm dưới ngón tay (cộng phần đã cuộn)
    const tick = () => {
      if (drag.current !== d) return;
      if (d.scroller) {
        const { top, bottom } = latest.current.page?.edges() || scrollEdges(d.scroller);
        const v = edgeSpeed(d.y, top, bottom);
        if (v) { d.scroller.scrollTop += v; place(d); }
      }
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
    latest.current.onLift?.(p.id);
    setLiftId(p.id);
    try { rowsRef.current.setPointerCapture(pointerId); } catch { /* không sao */ }
    // Máy không giữ được ngón tay cho danh sách mà buông ở ngoài: vẫn phải thả dòng xuống
    const lost = (e) => {
      window.removeEventListener('pointerup', lost, true);
      window.removeEventListener('pointercancel', lost, true);
      setTimeout(() => { if (drag.current === d) finish(e, e.type !== 'pointercancel'); }, 0);
    };
    window.addEventListener('pointerup', lost, true);
    window.addEventListener('pointercancel', lost, true);
    try { navigator.vibrate?.(8); } catch { /* không sao */ }
  };

  const onPointerMove = (e) => {
    if (pend.current && Math.hypot(e.clientX - pend.current.x, e.clientY - pend.current.y) > 8) cancelPend();
    const d = drag.current; if (!d) return;
    d.y = e.clientY;
    place(d);
  };

  // Đặt dòng đang kéo theo ngón tay và cho các dòng khác nhường chỗ
  const place = (d) => {
    const dy = d.y - d.y0 + ((d.scroller?.scrollTop || 0) - d.st0);
    d.el.style.transform = `translateY(${dy}px) scale(1.02)`;
    const to = Math.max(0, Math.min(d.rows.length - 1, d.from + Math.round(dy / d.h)));
    if (to !== d.to) {
      d.to = to;
      d.rows.forEach((r, i) => {
        if (r === d.el) return;
        const shift = (i > d.from && i <= to) ? -d.h : (i < d.from && i >= to) ? d.h : 0;
        r.style.transition = 'transform .26s cubic-bezier(.3,.75,.1,1)';
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
      try { navigator.vibrate?.(4); } catch { /* không sao */ }
    }
  };

  const onPointerUp = (e) => {
    const d = drag.current;
    if (pend.current && !d) { const id = pend.current.id; cancelPend(); onTap?.(id); return; }
    finish(e, true);
  };

  // keep = false: thả dòng về chỗ cũ, coi như chưa kéo
  const finish = (e, keep) => {
    cancelPend();
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    droppedAt.current = performance.now();
    if (page) e?.stopPropagation();
    cancelAnimationFrame(d.raf);
    setHolding(false);
    // FLIP: ghi vị trí đang thấy (còn transform lúc kéo) TRƯỚC khi gỡ transform, để dòng thả ra
    // trượt tiếp từ chỗ ngón tay buông chứ không giật về chỗ cũ rồi mới trượt xuống
    const before = new Map(d.rows.map(r => [r.dataset.id, r.getBoundingClientRect().top]));
    d.rows.forEach(r => { r.style.transition = 'none'; r.style.transform = ''; });
    latest.current.onEnd?.();
    if (keep) latest.current.onDrop(moved(latest.current.ids, d.from, d.to), { from: d.from, to: d.to });
    requestAnimationFrame(() => {
      [...(rowsRef.current?.children || [])].forEach(r => {
        if (!before.has(r.dataset.id)) return; // vừa hiện thêm lúc buông
        const dy = before.get(r.dataset.id) - r.getBoundingClientRect().top;
        r.style.transition = '';
        const held = r.dataset.id === d.id;
        if (dy || held) {
          r.animate([{ transform: `translateY(${dy}px)${held ? ' scale(1.02)' : ''}` }, { transform: 'none' }],
            { duration: 320, easing: 'cubic-bezier(.3,.75,.1,1)' });
        }
      });
      setTimeout(() => setLiftId(null), 200);
    });
  };

  const giveUp = useRef(null);
  giveUp.current = () => finish(null, false);

  return {
    liftId, down,
    list: {
      ref: rowsRef, onPointerMove, onPointerUp,
      onPointerCancel: e => finish(e, false),
      onContextMenu: e => e.preventDefault(),
      // Buông tay sau khi kéo không phải là bấm vào dòng
      onClickCapture: (e) => { if (performance.now() - droppedAt.current < 350) { e.preventDefault(); e.stopPropagation(); } }
    }
  };
}
