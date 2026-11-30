import { useRef, useState } from 'react';
import {
  CalendarDots, Copy, Clock, NoteBlank, Bed, User, CalendarSlash, DotsThreeVertical
} from '@phosphor-icons/react';
import { ActionsChevron, AddPlus, OpenCaret, StaffStar } from './figmaIcons';
import EditSheet from './EditSheet';
import { setCollapsed } from '../../components/motion/collapse';
import { getInitial } from '../../utils/format';
import { serviceColor } from '../../utils/serviceColor';
import { primaryAction, screenStatus, staffTone, vnd } from './editBooking';
import { groupTotal, guestTap } from './groupView';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Một khối khách trong "Lịch nhóm" (Figma G1): tiêu đề kiểu E4 (tên ›, ⋮, thu gọn), dịch vụ, nhân viên.
// Bấm tên / nhân viên → mở lịch của khách đó (E3); bấm dịch vụ → mở thẳng danh sách dịch vụ của khách đó;
// ⋮ → khay thao tác nhanh (B4).
function GuestBlock({ guest, onOpen, onMenu }) {
  const [open, setOpen] = useState(true);
  const bodyRef = useRef(null);
  const toggle = () => {
    setCollapsed(bodyRef.current, open);
    setOpen(o => !o);
  };
  const { staff } = guest;
  return (
    <div className="eb-sec eb-guest">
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
        {guest.rows.map(r => (
          <div key={r.id} className="se-row tap" role="button" tabIndex={0} onClick={() => onOpen('service')}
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
        ))}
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
export function GroupSections({ guests, onOpenGuest, onAddGuest, onPickServices, onPickStaff }) {
  const [menu, setMenu] = useState(null); // khách đang mở khay B4
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = g => { setMenu(g); setMenuOpen(true); };
  // Chọn dịch vụ: mở thẳng danh sách dịch vụ ngay trên Lịch nhóm, không qua lịch của khách
  // Dịch vụ / nhân viên của một khách: mở thẳng màn chọn; việc khác: mở lịch của khách
  const open = (booking, intent) => {
    const to = guestTap(intent);
    if (to === 'services' && onPickServices) onPickServices(booking);
    else if (to === 'staff' && onPickStaff) onPickStaff(booking);
    else onOpenGuest(booking, intent);
  };
  const go = (intent) => { setMenuOpen(false); const g = menu; setTimeout(() => open(g.booking, intent), 200); };
  return (
    <>
      {guests.map(g => (
        <GuestBlock key={g.id} guest={g} onOpen={intent => open(g.booking, intent)} onMenu={() => openMenu(g)} />
      ))}
      <div className="eb-total">
        <span className="eb-total-l">Tổng tiền của nhóm</span>
        <span className="eb-total-v">{vnd(groupTotal(guests))}</span>
      </div>
      <div className="eb-add-wrap eb-add-guest">
        <button type="button" className="eb-add tap" onClick={onAddGuest}><AddPlus /> Thêm vào nhóm</button>
      </div>
      <GuestActionsSheet open={menuOpen} guest={menu} onClose={() => setMenuOpen(false)} onPick={go} />
    </>
  );
}

// Khay thao tác nhanh cho một khách trong nhóm (Figma B4). Mỗi việc mở lịch của khách đó (E3)
// ở đúng chỗ cần sửa; hủy / báo đã tới chạy luôn trên lịch đó (máy chủ vẫn hỏi cả nhóm hay chỉ khách này).
// Chưa có: "Sao chép link", "Tách khỏi nhóm" (để ticket sau).
function GuestActionsSheet({ open, guest, onClose, onPick }) {
  const status = screenStatus(guest?.booking.status);
  const a = primaryAction(status, guest?.total || 0);
  const cta = status === 'booked' ? { ...a, label: 'Khách này đã tới' } : a;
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
            <button type="button" className="eb-qa-tile tap" onClick={() => onPick('details')}>
              <CalendarDots size={20} color="#57534E" /><span>Chi tiết lịch</span>
            </button>
            <button type="button" className="eb-qa-tile tap" disabled aria-disabled="true" title="Sắp có">
              <Copy size={20} color="#57534E" /><span>Sao chép link</span>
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
          {status !== 'cancelled' && (
            <div className="eb-qa-grp">
              <Row icon={ic(CalendarSlash)} label="Hủy lịch" intent="status:cancelled" danger />
            </div>
          )}
        </div>
      )}
    </EditSheet>
  );
}
