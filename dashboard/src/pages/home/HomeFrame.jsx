import { useId, useState } from 'react';
import { CaretUp } from '@phosphor-icons/react';
import Roll from '../../components/motion/Roll';
import Collapse from '../../components/motion/Collapse';
import { barsDelay, pulseDelay } from './homeLoading';
import './phoneHome.css';

// Các phần dùng chung của Home (PhoneHome) và khung Home lúc mở app (BootHome): ngày lớn, mục, vạch xám đang tải
const WEEKDAY = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const onKey = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } };
export const tapProps = (fn, label) => ({ role: 'button', tabIndex: 0, onClick: fn, onKeyDown: onKey(fn), 'aria-label': label });

export function DayHead({ date, other = false, onPick }) {
  const d = new Date(`${date}T00:00:00`);
  return (
    <div className="ph-day">
      <button type="button" className="ph-big tap" aria-label="Chọn ngày" onClick={onPick}>
        <Roll text={String(d.getDate())} /><span className={`ph-dot${other ? ' other' : ''}`} />
      </button>
      <button type="button" className="ph-wd tap" aria-label="Chọn ngày" onClick={onPick}>
        <b>{WEEKDAY[d.getDay()]}</b><span>{d.getDate()} Tháng {d.getMonth() + 1}</span>
      </button>
    </div>
  );
}

// Một mục thu gọn được: bấm cả hàng tiêu đề; mũi tên lên = đang mở (docs/ui-motion.md)
export function Section({ id, title, count, startClosed = false, children }) {
  const [open, setOpen] = useState(!startClosed);
  const bodyId = useId();
  return (
    <section className={`ph-sec${open ? '' : ' closed'}`} data-m={`sec:${id}`}>
      <div className="ph-sechead tap" {...tapProps(() => setOpen(o => !o))} aria-expanded={open} aria-controls={bodyId}>
        <span>{title}{count != null && <Roll text={String(count)} className="ph-count" />}</span>
        <CaretUp size={16} color="#78716C" className="ph-caret" />
      </div>
      <Collapse id={bodyId} open={open} className="ph-secbody" innerClass="ph-secin">{children}</Collapse>
    </section>
  );
}

// Vạch xám đang tải, nằm đúng chỗ các dòng thật: hàng lịch 56 có vạch chấm, hàng người 48 dưới một dòng tên khách (staff).
// Tải nhanh dưới 150ms thì chưa kịp hiện. Nhịp nhấp nháy theo đồng hồ chung nên khung mở app nối sang Home không giật.
// still: tải lỗi, không còn chờ gì nên vạch đứng yên
export function Bars({ staff = false, still = false, rows = 5 }) {
  const [style] = useState(() => ({ animationDelay: `${barsDelay()}ms`, '--pulse': `${pulseDelay()}ms` }));
  const bar = <div className="ph-sk"><i /><i /><i /></div>;
  return (
    <div className={`ph-bars ${staff ? 'staff' : 'ph-upcoming'}${still ? ' still' : ''}`} style={style} aria-hidden="true">
      {staff && <div className="ph-sk ph-skname"><i /></div>}
      {Array.from({ length: rows }, (_, i) => (staff
        ? <div key={i}>{bar}</div>
        : <div key={i} className="ph-baritem">{i > 0 && <div className="ph-divider" />}{bar}</div>))}
    </div>
  );
}
