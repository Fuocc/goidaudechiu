import { Bed, CalendarDots, CalendarSlash, Clock, Copy, NoteBlank, User } from '@phosphor-icons/react';
import EditSheet from '../bookings/EditSheet';
import { quickActions } from './quickActions';

// Khay thao tác nhanh khi chạm giữ một dòng chưa tới hoặc một khách đã tới trên Home (#53, Figma B3 58755:1221 / B5 58755:1376).
// Cùng kiểu khay B4 trong Lịch nhóm (eb-qa-*). onPick: 'detail' | 'time' | 'note' | 'service' | 'staff' | 'cancel' | 'checkin' | 'status:completed'.
const ICONS = { time: Clock, note: NoteBlank, service: Bed, staff: User };

export default function QuickActionsSheet({ open, row, ended, services, onClose, onPick }) {
  const qa = row ? quickActions(row, services, { ended }) : null;
  const Row = ({ icon: Icon, label, intent, danger }) => (
    <button type="button" className={`eb-qa-row tap ${danger ? 'danger' : ''}`} onClick={() => onPick(intent)}>
      <Icon size={20} color="currentColor" /><span>{label}</span>
    </button>
  );
  return (
    <EditSheet open={open} onClose={onClose} label={row ? `Thao tác cho ${row.name}` : 'Thao tác'}
      actions={qa?.primary ? [{ key: qa.primaryIntent, label: qa.primary, primary: true, round: true }] : []}
      onAction={onPick}>
      {qa && (
        <div className="eb-qa ph-qa">
          <div className="eb-qa-tiles">
            <button type="button" className="eb-qa-tile tap" onClick={() => onPick('detail')}>
              <CalendarDots size={20} color="currentColor" /><span>Chi tiết lịch</span>
            </button>
            <button type="button" className="eb-qa-tile tap" disabled={!qa.canCopyLink}>
              <Copy size={20} color="currentColor" /><span>Sao chép link</span>
            </button>
          </div>
          <div className="eb-qa-grp">
            {qa.rows.slice(0, 2).map(r => <Row key={r.intent} icon={ICONS[r.intent]} {...r} />)}
          </div>
          <div className="eb-qa-grp">
            {qa.rows.slice(2).map(r => <Row key={r.intent} icon={ICONS[r.intent]} {...r} />)}
          </div>
          <div className="eb-qa-grp">
            <Row icon={CalendarSlash} label={qa.cancel.label} intent="cancel" danger />
          </div>
        </div>
      )}
    </EditSheet>
  );
}
