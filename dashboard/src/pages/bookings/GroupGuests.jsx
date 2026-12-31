import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsSplit, CalendarDots, Copy, Clock, NoteBlank, Bed, User, DotsThreeVertical
} from '@phosphor-icons/react';
import { ActionsChevron, AddPlus, OpenCaret, StaffStar } from './figmaIcons';
import EditSheet from './EditSheet';
import Collapse from '../../components/motion/Collapse';
import Sweep from '../../components/motion/Sweep';
import { getInitial } from '../../utils/format';
import { primaryAction, screenStatus, staffTone, vnd } from './editBooking';
import { bottomAction, menuAtOpen } from './serviceEnd';
import { groupTotal, guestTap } from './groupView';
import ServiceRows from './ServiceRows';
import { copyServices, pasteServices, pasteLabel, copyLabel } from './serviceClip';
import { phoneToast } from '../../components/phoneToast';
import '../../styles/service-editor.css';

// Một khối khách trong "Lịch nhóm" (Figma G1): tiêu đề kiểu E4 (tên ›, ⋮, thu gọn), dịch vụ, nhân viên.
// Bấm tên / nhân viên → mở lịch của khách đó (E3); bấm một dịch vụ → mở thẳng Chọn dịch vụ của khách đó, cuộn tới
// dịch vụ ấy; ⋮ → khay thao tác nhanh (B4). Kéo đổi thứ tự dịch vụ dùng đúng danh sách của Chỉnh lịch (ServiceRows, #39):
// thứ tự mới hiện ngay trong lúc lưu (onSaveServices), lưu xong (hay không lưu) thì theo dữ liệu thật.
// sweepOf(khóa, giá trị): chỗ vừa được điền bằng gõ tắt, màu chạy qua như Chỉnh lịch (useSweep).
function GuestBlock({ guest, onOpen, onMenu, onSaveServices, sweepOf }) {
  const [open, setOpen] = useState(true);
  const [order, setOrder] = useState(null);
  const bodyId = useId();
  const byId = id => guest.rows.find(r => r.id === id)?.service;
  const ids = order || guest.rows.map(r => r.id);
  const reorderTo = next => {
    setOrder(next);
    Promise.resolve(onSaveServices?.(guest.booking, next)).finally(() => setOrder(null));
  };
  const toggle = () => setOpen(o => !o);
  const { staff } = guest, staffGlow = sweepOf(`${guest.id}:staff`, guest.booking.employee_id);
  return (
    <div className="eb-sec eb-guest" data-guest={guest.id}>
      <div className="se-head tap" role="button" tabIndex={0} aria-expanded={open} aria-controls={bodyId}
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
      <Collapse id={bodyId} open={open} innerClass="eb-guest-body">
        <ServiceRows ids={ids} byId={byId} startTime={String(guest.booking.start_time || '').slice(0, 5)}
          onChange={reorderTo} onTapRow={id => onOpen('service', id)} showTimes sweepOf={id => sweepOf(`${guest.id}:service:${id}`, id)} />
        <div className="eb-gstaff tap" role="button" tabIndex={0} onClick={() => onOpen('staff')}
          onKeyDown={e => { if (e.key === 'Enter') onOpen('staff'); }}>
          {staff.name ? (
            <>
              <span className="eb-av ring" style={{ background: staffTone(guest.booking.employee_id || staff.name).bg, color: staffTone(guest.booking.employee_id || staff.name).fg }}>
                <span>{getInitial(staff.name, '?', { upper: true })}</span>
              </span>
              <span className="eb-staff-nm sweep-text">{staffGlow ? <Sweep key={staffGlow.run} text={staff.name} delay={staffGlow.delay} /> : staff.name}</span>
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
      </Collapse>
    </div>
  );
}

// Phần thân "Lịch nhóm": các khối khách, "Tổng tiền của nhóm", "Thêm vào nhóm".
// Kéo đổi thứ tự dịch vụ trong từng khách (ServiceRows, như Chỉnh lịch), lưu ngay qua onSaveServices.
// Không kéo sang khách khác (bỏ 30/11); chép / dán dịch vụ giữa các khách dùng menu ⋮ (B4).
export function GroupSections({ guests, onOpenGuest, onAddGuest, onPickServices, onPickStaff, onSaveServices, onLeaveGroup, sweepOf }) {
  const [menu, setMenu] = useState(null); // khách đang mở khay B4, kèm ended chốt lúc mở
  const [menuOpen, setMenuOpen] = useState(false);
  const [clip, setClip] = useState(null); // dịch vụ đã chép (B4), còn khi Lịch nhóm còn mở
  // Khay B4 gắn vào gốc màn (.eb), không nằm trong tấm trắng: nếu không, thanh nút dưới cùng của màn đè lên nút của khay
  const [host, setHost] = useState(null);
  useEffect(() => { setHost(document.querySelector('.eb')); }, []);
  const openMenu = g => { setMenu({ ...g, ...menuAtOpen(g.booking) }); setMenuOpen(true); };
  // Chọn dịch vụ: mở thẳng danh sách dịch vụ ngay trên Lịch nhóm, không qua lịch của khách
  // Dịch vụ / nhân viên của một khách: mở thẳng màn chọn; việc khác: mở lịch của khách
  const open = (booking, intent, focusId = null) => {
    const to = guestTap(intent);
    if (to === 'services' && onPickServices) onPickServices(booking, focusId);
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
    // Tách khỏi nhóm: khách rời nhóm, giữ mọi thứ khác (owner 30/11)
    if (intent === 'split') { setTimeout(() => onLeaveGroup?.(g.booking, g.name), 200); return; }
    setTimeout(() => open(g.booking, intent), 200);
  };
  return (
    <>
      {guests.map(g => (
        <GuestBlock key={g.id} guest={g} onOpen={(intent, focusId) => open(g.booking, intent, focusId)}
          onMenu={() => openMenu(g)} onSaveServices={onSaveServices} sweepOf={sweepOf} />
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
function GuestActionsSheet({ open, guest, clip, onClose, onPick }) {
  const status = screenStatus(guest?.booking.status);
  const a = primaryAction(status, guest?.total || 0);
  // Khách này chưa hết giờ dịch vụ → chưa có "Thanh toán" (chủ chốt 27/12)
  const cta = status === 'booked' ? { ...a, label: 'Khách này đã tới' } : bottomAction(a, !guest || guest.ended);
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
              <Copy size={20} color="currentColor" /><span>{copyLabel(guest)}</span>
            </button>
            <button type="button" className="eb-qa-tile tap" disabled={!canPaste} onClick={() => onPick('paste')}>
              <CalendarDots size={20} color="currentColor" /><span>{pasteLabel(clip)}</span>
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
