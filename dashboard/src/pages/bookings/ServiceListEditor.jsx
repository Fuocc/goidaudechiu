import { useEffect, useRef, useState } from 'react';
import { DotsSixVertical } from '@phosphor-icons/react';
import { ActionsChevron, AddPlus, OpenCaret } from './figmaIcons';
import Roll from '../../components/motion/Roll';
import { installTapRipple } from '../../components/motion/tapRipple';
import { edgeSpeed, scrollEdges, setHolding } from '../../components/motion/dragAssist';
import { setCollapsed } from '../../components/motion/collapse';
import { vnd } from './editBooking';
import { isPlaceholder, reorder, rowTimes } from './serviceList';
import '../../styles/service-editor.css';
import { serviceColor } from '../../utils/serviceColor';

const hm12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const HOLD_MS = 400;

// Phần "Dịch vụ" trong Chỉnh lịch trên điện thoại (#38, Figma Edit Booking + khung kéo 58693:717).
// Bấm cả hàng tiêu đề để thu gọn; bấm chữ "Dịch vụ" hoặc một dịch vụ để mở Chọn dịch vụ;
// giữ 400ms để nhấc dịch vụ lên và kéo đổi thứ tự. showTimes: mọi dòng hiện giờ bắt đầu (lịch đã hoàn thành, Figma E5).
export default function ServiceListEditor({ ids, byId, startTime, onChange, onOpenPicker, showTimes = false }) {
  const [open, setOpen] = useState(true);
  const [liftId, setLiftId] = useState(null);
  const bodyRef = useRef(null);
  const rowsRef = useRef(null);
  const pend = useRef(null);
  const drag = useRef(null);

  useEffect(() => { installTapRipple(); }, []);
  // Đang kéo thì chặn trình duyệt tự cuộn theo ngón tay (đăng ký sẵn, không thụ động, để iOS / Android tôn trọng);
  // trang chỉ cuộn khi dòng đang kéo tới gần mép trên / dưới (tick bên dưới)
  useEffect(() => {
    const stop = (e) => { if (drag.current) e.preventDefault(); };
    document.addEventListener('touchmove', stop, { passive: false });
    return () => {
      document.removeEventListener('touchmove', stop);
      if (drag.current) cancelAnimationFrame(drag.current.raf);
      setHolding(false);
    };
  }, []);

  const times = startTime && startTime.includes(':') ? rowTimes(ids, byId, startTime) : [];
  const timeOf = id => times.find(t => t.id === id);
  const onlyPlaceholder = ids.length === 1 && isPlaceholder(byId(ids[0]));

  const toggle = () => {
    setCollapsed(bodyRef.current, open);
    setOpen(o => !o);
  };

  const cancelPend = () => {
    if (!pend.current) return;
    clearTimeout(pend.current.timer);
    pend.current.el.classList.remove('charge');
    pend.current = null;
    if (!drag.current) setHolding(false);
  };

  const onPointerDown = (e, id) => {
    if (drag.current) return;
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
    const rows = [...rowsRef.current.children];
    const from = rows.indexOf(p.el);
    const scroller = p.el.closest('.eb-scroll');
    const d = { id: p.id, el: p.el, from, to: from, y0: y, y, rows, h: p.el.offsetHeight + 4, scroller, st0: scroller?.scrollTop || 0, raf: 0 };
    drag.current = d;
    // Gần mép trên / dưới → tự cuộn; dòng đang kéo vẫn nằm dưới ngón tay (cộng phần đã cuộn)
    const tick = () => {
      if (drag.current !== d) return;
      if (d.scroller) {
        const { top, bottom } = scrollEdges(d.scroller);
        const v = edgeSpeed(d.y, top, bottom);
        if (v) { d.scroller.scrollTop += v; place(d); }
      }
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
    setLiftId(p.id);
    try { rowsRef.current.setPointerCapture(pointerId); } catch { /* không sao */ }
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

  const onPointerUp = () => {
    const d = drag.current;
    if (pend.current && !d) { const id = pend.current.id; cancelPend(); onOpenPicker(id); return; }
    cancelPend();
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.raf);
    setHolding(false);
    // FLIP: ghi vị trí đang thấy (còn transform lúc kéo) TRƯỚC khi gỡ transform, để dòng thả ra
    // trượt tiếp từ chỗ ngón tay buông chứ không giật về chỗ cũ rồi mới trượt xuống
    const before = new Map(d.rows.map(r => [r.dataset.id, r.getBoundingClientRect().top]));
    d.rows.forEach(r => { r.style.transition = 'none'; r.style.transform = ''; });
    onChange(reorder(ids, d.from, d.to));
    requestAnimationFrame(() => {
      [...rowsRef.current.children].forEach(r => {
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

  return (
    <div className="se">
      <div className="se-head tap" role="button" tabIndex={0} aria-expanded={open}
        onClick={e => { if (!e.target.closest('.se-title')) toggle(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
        <button type="button" className="se-title tap" onClick={() => onOpenPicker(null)}>
          Dịch vụ <OpenCaret />
        </button>
        <span className={`se-chev ${open ? '' : 'shut'}`}><ActionsChevron /></span>
      </div>
      <div className="se-body" ref={bodyRef}>
        <div className="se-rows" ref={rowsRef} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={() => { cancelPend(); onPointerUp(); }} onContextMenu={e => e.preventDefault()}>
          {ids.map(id => {
            const s = byId(id) || { name: '', duration_minutes: 0, price: 0 };
            const t = timeOf(id);
            const held = liftId === id;
            const detail = showTimes || isPlaceholder(s) || held
              ? `${t ? hm12(t.start) : ''}${t ? ' - ' : ''}${s.duration_minutes} phút`
              : `${s.duration_minutes} phút`;
            return (
              <div key={id} data-id={id} className={`se-row tap ${held ? 'lifted' : ''}`}
                onPointerDown={e => onPointerDown(e, id)}>
                <div className="se-l">
                  <span className="se-sq" style={{ background: serviceColor(s) }} />
                  <div>
                    <div className="se-nm">{s.name}</div>
                    <div className="se-dt"><Roll text={detail} /></div>
                  </div>
                </div>
                <div className="se-r">
                  <span className="se-pr">{isPlaceholder(s) ? 'Mặc định' : vnd(s.price)}</span>
                  <span className="se-dg"><DotsSixVertical size={24} color="#44403C" /></span>
                </div>
              </div>
            );
          })}
        </div>
        <button type="button" className="se-add tap" onClick={() => onOpenPicker(null)}>
          <AddPlus /> <Roll text={onlyPlaceholder ? 'Chọn dịch vụ' : 'Thêm dịch vụ'} />
        </button>
      </div>
    </div>
  );
}
