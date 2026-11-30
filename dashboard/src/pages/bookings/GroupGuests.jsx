import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsSplit, CalendarDots, Copy, Clock, NoteBlank, Bed, User, DotsThreeVertical
} from '@phosphor-icons/react';
import { ActionsChevron, AddPlus, OpenCaret, StaffStar } from './figmaIcons';
import EditSheet from './EditSheet';
import { setCollapsed } from '../../components/motion/collapse';
import { getInitial } from '../../utils/format';
import { serviceColor } from '../../utils/serviceColor';
import { primaryAction, screenStatus, staffTone, vnd } from './editBooking';
import { groupTotal, guestTap } from './groupView';
import { canDrag, dropSpot } from './groupDrag';
import { reorder } from './serviceList';
import { copyServices, pasteServices } from './serviceClip';
import { phoneToast } from '../../components/phoneToast';
import { edgeSpeed, scrollEdges, setHolding } from '../../components/motion/dragAssist';
import '../../styles/service-editor.css';

const HOLD_MS = 400;
const APP = 'cubic-bezier(.3,.75,.1,1)';
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* không sao */ } };

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Một khối khách trong "Lịch nhóm" (Figma G1): tiêu đề kiểu E4 (tên ›, ⋮, thu gọn), dịch vụ, nhân viên.
// Bấm tên / nhân viên → mở lịch của khách đó (E3); bấm dịch vụ → mở thẳng danh sách dịch vụ của khách đó;
// ⋮ → khay thao tác nhanh (B4).
// Khi đang kéo đổi thứ tự (#39): spot = vị trí mới trong khối này ({ at, move }), dragging = id dịch vụ đang kéo,
// settled = đã thả, đang lưu (giữ thứ tự mới, hiện lại dòng).
function GuestBlock({ guest, onOpen, onMenu, secRef, spot, dragging, settled, onRowDown, wasDrag }) {
  const [open, setOpen] = useState(true);
  const bodyRef = useRef(null);
  // Đổi thứ tự trong chính khách này: dòng đang kéo để trống ở chỗ mới, các dòng khác trượt (FLIP)
  const shownRows = spot?.move
    ? reorder(guest.rows, guest.rows.findIndex(r => r.id === dragging), spot.at)
    : guest.rows;
  const tops = useRef(new Map());
  useLayoutEffect(() => {
    const box = bodyRef.current?.querySelector('[data-rows]');
    if (!box) return;
    // Chỉ các dòng dịch vụ (có data-id); vùng thả có hiệu ứng riêng.
    // Đo vị trí trong khối (offsetTop), không theo màn hình: cuộn trang hay thanh nút hiện / ẩn
    // làm khối vẽ lại cũng không khiến các dòng trượt theo.
    const rows = [...box.querySelectorAll(':scope > [data-id]')];
    const now = new Map(rows.map(el => [el.dataset.id, el.offsetTop - box.offsetTop]));
    if (!reduced()) {
      rows.forEach(el => {
        const was = tops.current.get(el.dataset.id);
        const dy = was === undefined ? 0 : was - now.get(el.dataset.id);
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: APP });
      });
    }
    tops.current = now;
  });
  const toggle = () => {
    setCollapsed(bodyRef.current, open);
    setOpen(o => !o);
  };
  const { staff } = guest;
  return (
    <div className="eb-sec eb-guest" ref={secRef} data-guest={guest.id}>
      <div className="se-head tap" role="button" tabIndex={0} aria-expanded={open}
        onClick={e => { if (!e.target.closest('.se-title, .eb-more')) toggle(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
        <button type="button" className="se-title tap" onClick={() => onOpen('details')}>
          {guest.name} <OpenCaret />
        </button>
        <span className="eb-guest-acts">
          <button type="button" className="eb-more tap" aria-label={`Thao tác cho ${guest.name}`} onClick={onMenu}>
            <DotsThreeVertical size={20} color="#78716C" />
          </button>
          <span className={`se-chev ${open ? '' : 'shut'}`}><ActionsChevron /></span>
        </span>
      </div>
      <div className="eb-guest-body" ref={bodyRef}>
        <div className="eb-grows" data-rows>
          {shownRows.map((r, i) => {
            const hole = spot?.move && r.id === dragging && !settled;
            return (
              <div key={r.id} data-id={r.id} className={`se-row tap ${hole ? 'eb-hole' : ''}`} role="button" tabIndex={0}
                onPointerDown={e => onRowDown?.(e, r)}
                onClick={() => { if (!wasDrag?.()) onOpen('service'); }}
                onContextMenu={e => e.preventDefault()}
                onKeyDown={e => { if (e.key === 'Enter') onOpen('service'); }}>
                <div className="se-l">
                  <span className="se-sq" style={{ background: serviceColor(r.service) }} />
                  <div>
                    <div className="se-nm">{r.service.name}</div>
                    <div className="se-dt">{r.detail}</div>
                  </div>
                </div>
                <div className="se-r"><span className="se-pr">{r.price}</span></div>
              </div>
            );
          })}
        </div>
        <div className="eb-gstaff tap" role="button" tabIndex={0} onClick={() => onOpen('staff')}
          onKeyDown={e => { if (e.key === 'Enter') onOpen('staff'); }}>
          {staff.name ? (
            <>
              <span className="eb-av ring" style={{ background: staffTone(guest.booking.employee_id || staff.name).bg, color: staffTone(guest.booking.employee_id || staff.name).fg }}>
                <span>{getInitial(staff.name, '?', { upper: true })}</span>
              </span>
              <span className="eb-staff-nm">{staff.name}</span>
              <span className="eb-staff-t">{staff.start} — <b>{staff.end}</b></span>
            </>
          ) : (
            <>
              <StaffStar />
              <span className="eb-staff-nm">Nhân viên trống</span>
              <span className="eb-staff-def">{staff.value}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Phần thân "Lịch nhóm": các khối khách, "Tổng tiền của nhóm", "Thêm vào nhóm".
// Kéo dịch vụ (#39): giữ 400ms một dịch vụ để nhấc lên, kéo trong chính khách đó để đổi thứ tự, lưu ngay qua
// onSaveServices. Không kéo sang khách khác (bỏ 30/11); chép / dán dịch vụ giữa các khách dùng menu ⋮ (B4).
export function GroupSections({ guests, onOpenGuest, onAddGuest, onPickServices, onPickStaff, onSaveServices }) {
  const [menu, setMenu] = useState(null); // khách đang mở khay B4
  const [menuOpen, setMenuOpen] = useState(false);
  const [clip, setClip] = useState(null); // dịch vụ đã chép (B4), còn khi Lịch nhóm còn mở
  // Khay B4 gắn vào gốc màn (.eb), không nằm trong tấm trắng: nếu không, thanh nút dưới cùng của màn đè lên nút của khay
  const [host, setHost] = useState(null);
  useEffect(() => { setHost(document.querySelector('.eb')); }, []);
  const [drag, setDrag] = useState(null); // { from, id, spot, settled } khi đang kéo / vừa thả
  const secs = useRef(new Map());
  const pend = useRef(null);
  const live = useRef(null);
  const dragged = useRef(0);
  const guestsRef = useRef(guests);
  guestsRef.current = guests;

  // Vừa kéo xong thì bỏ qua cú bấm đi kèm (không mở Chọn dịch vụ)
  const wasDrag = () => Date.now() - dragged.current < 400;

  // Đang kéo thì chặn cuộn của trình duyệt (đăng ký sẵn, không thụ động, để iOS / Android tôn trọng)
  useEffect(() => {
    const stop = (e) => { if (live.current) e.preventDefault(); };
    document.addEventListener('touchmove', stop, { passive: false });
    return () => document.removeEventListener('touchmove', stop);
  }, []);
  useEffect(() => () => { clearTimeout(pend.current?.timer); live.current?.end?.(); setHolding(false); }, []);

  const geometry = () => guestsRef.current.map(g => {
    const el = secs.current.get(g.id);
    const r = el?.getBoundingClientRect() || { top: 0, bottom: -1 };
    // Vị trí bố cục (offsetTop), không theo transform: dòng đang trượt (FLIP) không làm chỗ thả nhảy qua lại.
    // Khe 4px giữa hai dòng tính cho dòng trên.
    const box = el?.querySelector('[data-rows]');
    const top0 = box ? box.getBoundingClientRect().top - box.offsetTop : 0;
    const items = [...(box?.querySelectorAll(':scope > [data-id]') || [])];
    const rows = items.map((x, i) => ({
      top: top0 + x.offsetTop,
      bottom: top0 + (items[i + 1] ? items[i + 1].offsetTop : x.offsetTop + x.offsetHeight)
    }));
    return { id: g.id, top: r.top, bottom: r.bottom, rows };
  });

  const onRowDown = (e, guest, row) => {
    if (live.current || !canDrag(row.service) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.currentTarget;
    el.classList.add('charge');
    setHolding(true);
    const p = { el, x: e.clientX, y: e.clientY, timer: 0 };
    pend.current = p;
    const cancel = (lifting) => {
      if (lifting !== true) setHolding(false);
      clearTimeout(p.timer); el.classList.remove('charge');
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', cancel);
      window.removeEventListener('pointercancel', cancel);
      if (pend.current === p) pend.current = null;
    };
    const move = (ev) => { if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 8) cancel(); else { p.x2 = ev.clientX; p.y2 = ev.clientY; } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', cancel);
    window.addEventListener('pointercancel', cancel);
    p.timer = setTimeout(() => { cancel(true); lift(el, guest, row, p.y2 ?? p.y); }, HOLD_MS);
  };

  const lift = (el, guest, row, y) => {
    const rect = el.getBoundingClientRect();
    // Bản nổi đi theo ngón tay; gắn trong màn (để giữ kiểu chữ), bù lại gốc toạ độ nếu màn đang có transform
    const host = el.closest('.eb') || document.body;
    const ghost = el.cloneNode(true);
    ghost.className = 'se-row eb-ghost';
    ghost.querySelectorAll('.tap-ripple').forEach(d => d.remove()); // vệt chạm không đi theo bản nổi
    ghost.style.width = `${rect.width}px`;
    host.appendChild(ghost);
    const o = ghost.getBoundingClientRect();
    const base = { x: rect.left - o.left, y: rect.top - o.top };
    const scroller = el.closest('.eb-scroll');
    const s = { from: guest.id, id: row.id, rows0: guest.rows.map(r => r.id), ghost, base, y0: y, y, spot: null, rect, scroller, raf: 0 };
    live.current = s;
    const place = () => { ghost.style.transform = `translate(${base.x}px, ${base.y + s.y - s.y0}px) scale(1.02)`; };
    place();
    buzz(8);
    setDrag({ from: guest.id, id: row.id, spot: null });

    const tick = () => {
      if (live.current !== s) return;
      // Gần mép trên / dưới vùng cuộn → tự cuộn để kéo tới khách ở xa
      if (scroller) {
        const { top, bottom } = scrollEdges(scroller);
        const v = edgeSpeed(s.y, top, bottom);
        if (v) scroller.scrollTop += v;
      }
      const spot = dropSpot(s.y, geometry(), s.from);
      const same = (a, b) => (a === b) || (a && b && a.id === b.id && a.at === b.at && !!a.move === !!b.move);
      if (!same(spot, s.spot)) {
        s.spot = spot;
        if (spot) buzz(4);
        setDrag({ from: s.from, id: s.id, spot });
      }
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);

    const onMove = (ev) => { s.y = ev.clientY; place(); };
    const onUp = () => finish(false);
    const onCancel = () => finish(true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    s.end = () => {
      cancelAnimationFrame(s.raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const finish = (cancelled) => {
      s.end();
      live.current = null;
      setHolding(false);
      dragged.current = Date.now();
      const spot = cancelled ? null : s.spot;
      const gone = () => ghost.remove();
      const from = s.rows0.indexOf(s.id);
      if (!spot || spot.at === from) {
        // Không đổi chỗ → bản nổi bay về chỗ cũ rồi biến mất
        setDrag(null);
        const back = el.isConnected ? el.getBoundingClientRect() : rect;
        const a = ghost.animate([{ transform: ghost.style.transform, opacity: 1 },
          { transform: `translate(${base.x + back.left - rect.left}px, ${base.y + back.top - rect.top}px) scale(1)`, opacity: 1 }],
        { duration: reduced() ? 1 : 320, easing: APP });
        a.onfinish = gone;
        return;
      }
      // Bản nổi trượt vào chỗ trống ở vị trí mới; dòng hiện lại ở đó và giữ thứ tự mới trong lúc lưu
      const hole = secs.current.get(s.from)?.querySelector(`[data-rows] > [data-id="${s.id}"]`);
      const to = hole ? hole.getBoundingClientRect() : rect;
      const a = ghost.animate([{ transform: ghost.style.transform },
        { transform: `translate(${base.x + to.left - rect.left}px, ${base.y + to.top - rect.top}px) scale(1)` }],
      { duration: reduced() ? 1 : 260, easing: APP });
      a.onfinish = () => { gone(); setDrag(d => (d && d.id === s.id ? { ...d, settled: true } : d)); };
      Promise.resolve(drop(s.from, s.id, spot)).finally(() => {
        // Lưu xong (hay không lưu): danh sách theo dữ liệu thật
        const clear = () => setDrag(d => (d && d.id === s.id ? null : d));
        if (a.playState === 'finished') clear(); else a.addEventListener('finish', clear);
      });
    };
  };

  const drop = (fromId, serviceId, spot) => {
    const target = guestsRef.current.find(g => g.id === spot.id);
    if (!target) return;
    const ids = target.rows.map(r => r.id);
    const from = ids.indexOf(serviceId);
    if (from < 0 || from === spot.at) return undefined;
    return onSaveServices?.(target.booking, reorder(ids, from, spot.at));
  };
  const openMenu = g => { setMenu(g); setMenuOpen(true); };
  // Chọn dịch vụ: mở thẳng danh sách dịch vụ ngay trên Lịch nhóm, không qua lịch của khách
  // Dịch vụ / nhân viên của một khách: mở thẳng màn chọn; việc khác: mở lịch của khách
  const open = (booking, intent) => {
    const to = guestTap(intent);
    if (to === 'services' && onPickServices) onPickServices(booking);
    else if (to === 'staff' && onPickStaff) onPickStaff(booking);
    else onOpenGuest(booking, intent);
  };
  const go = (intent) => {
    setMenuOpen(false);
    const g = menu;
    if (intent === 'copy') {
      const c = copyServices(g);
      if (c) { setClip(c); phoneToast(`Đã chép ${c.ids.length} dịch vụ của ${g.name}`); }
      return;
    }
    if (intent === 'paste') {
      const ids = pasteServices(clip, g);
      // Lưu ngay cho riêng khách này, kèm "Hoàn tác" (như chọn dịch vụ)
      if (ids) setTimeout(() => onSaveServices?.(g.booking, ids), 200);
      return;
    }
    if (intent === 'split') { phoneToast('Tách khỏi nhóm sẽ có ở bản sau'); return; }
    setTimeout(() => open(g.booking, intent), 200);
  };
  return (
    <>
      {guests.map(g => (
        <GuestBlock key={g.id} guest={g} onOpen={intent => open(g.booking, intent)} onMenu={() => openMenu(g)}
          secRef={el => { if (el) secs.current.set(g.id, el); else secs.current.delete(g.id); }}
          spot={drag?.spot?.id === g.id ? drag.spot : null} dragging={drag?.id} settled={!!drag?.settled}
          onRowDown={(e, r) => onRowDown(e, g, r)} wasDrag={wasDrag} />
      ))}
      <div className="eb-total">
        <span className="eb-total-l">Tổng tiền của nhóm</span>
        <span className="eb-total-v">{vnd(groupTotal(guests))}</span>
      </div>
      <div className="eb-add-wrap eb-add-guest">
        <button type="button" className="eb-add tap" onClick={onAddGuest}><AddPlus /> Thêm vào nhóm</button>
      </div>
      {host && createPortal(
        <GuestActionsSheet open={menuOpen} guest={menu} clip={clip} onClose={() => setMenuOpen(false)} onPick={go} />, host)}
    </>
  );
}

// Khay thao tác nhanh cho một khách trong nhóm (Figma B4 58755:1305): chép / dán dịch vụ, giờ, ghi chú,
// dịch vụ, nhân viên, tách khỏi nhóm, và "Khách này đã tới". Dán thay cả danh sách của khách này (#39).
// Chưa có: "Tách khỏi nhóm" (báo sắp có).
function GuestActionsSheet({ open, guest, clip, onClose, onPick }) {
  const status = screenStatus(guest?.booking.status);
  const a = primaryAction(status, guest?.total || 0);
  const cta = status === 'booked' ? { ...a, label: 'Khách này đã tới' } : a;
  const canCopy = !!copyServices(guest);
  const canPaste = !!pasteServices(clip, guest);
  const Row = ({ icon, label, intent, danger }) => (
    <button type="button" className={`eb-qa-row tap ${danger ? 'danger' : ''}`} onClick={() => onPick(intent)}>
      {icon}<span>{label}</span>
    </button>
  );
  const ic = (C) => <C size={20} color="currentColor" />;
  return (
    <EditSheet open={open} onClose={onClose} label={guest ? `Thao tác cho ${guest.name}` : 'Thao tác'}
      actions={cta.to ? [{ key: 'go', label: cta.label, primary: true, round: true, disabled: cta.disabled }] : []}
      onAction={() => onPick(`status:${cta.to}`)}>
      {guest && (
        <div className="eb-qa">
          <div className="eb-qa-tiles">
            <button type="button" className="eb-qa-tile tap" disabled={!canCopy} onClick={() => onPick('copy')}>
              <Copy size={20} color="currentColor" /><span>Sao chép dịch vụ</span>
            </button>
            <button type="button" className="eb-qa-tile tap" disabled={!canPaste} onClick={() => onPick('paste')}>
              <CalendarDots size={20} color="currentColor" /><span>Dán để thay đổi dịch vụ</span>
            </button>
          </div>
          <div className="eb-qa-grp">
            <Row icon={ic(Clock)} label="Thay đổi thời gian" intent="time" />
            <Row icon={ic(NoteBlank)} label="Thêm ghi chú" intent="note" />
          </div>
          <div className="eb-qa-grp">
            <Row icon={ic(Bed)} label="Chọn dịch vụ" intent="service" />
            <Row icon={ic(User)} label="Chọn nhân viên" intent="staff" />
          </div>
          <div className="eb-qa-grp">
            <Row icon={ic(ArrowsSplit)} label="Tách khỏi nhóm" intent="split" danger />
          </div>
        </div>
      )}
    </EditSheet>
  );
}
