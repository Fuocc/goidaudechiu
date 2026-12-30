import { useEffect } from 'react';
import { DotsSixVertical } from '@phosphor-icons/react';
import Roll from '../../components/motion/Roll';
import Sweep from '../../components/motion/Sweep';
import { installTapRipple } from '../../components/motion/tapRipple';
import { useRowDrag } from '../../components/motion/useRowDrag';
import { vnd } from './editBooking';
import { isPlaceholder, rowTimes } from './serviceList';
import '../../styles/service-editor.css';
import { serviceColor } from '../../utils/serviceColor';

const hm12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// Danh sách dịch vụ kéo đổi thứ tự được (#38, Figma khung kéo 58693:717). Dùng chung cho Chỉnh lịch
// (ServiceListEditor) và từng khách trong Lịch nhóm (#39): giữ 400ms để nhấc lên, kéo đổi thứ tự, buông → onChange (useRowDrag);
// bấm một dịch vụ → onTapRow(id). showTimes: mọi dòng hiện giờ bắt đầu.
// sweepOf(id): dòng vừa được điền bằng gõ tắt, màu chạy qua tên (useSweep); fresh = dòng vừa mới có, hiện dần.
export default function ServiceRows({ ids, byId, startTime, onChange, onTapRow, showTimes = false, sweepOf }) {
  useEffect(() => { installTapRipple(); }, []);
  const { list, down, liftId } = useRowDrag({ ids, onDrop: onChange, onTap: onTapRow });

  const times = startTime && startTime.includes(':') ? rowTimes(ids, byId, startTime) : [];
  const timeOf = id => times.find(t => t.id === id);

  return (
    <div className="se-rows" {...list}>
      {ids.map(id => {
        const s = byId(id) || { name: '', duration_minutes: 0, price: 0 };
        const t = timeOf(id);
        const held = liftId === id, sweep = sweepOf?.(id);
        const detail = showTimes || isPlaceholder(s) || held
          ? `${t ? hm12(t.start) : ''}${t ? ' - ' : ''}${s.duration_minutes} phút`
          : `${s.duration_minutes} phút`;
        return (
          <div key={id} data-id={id} className={`se-row tap ${held ? 'lifted' : ''} ${sweep?.fresh ? 'sweep-new' : ''}`}
            onPointerDown={e => down(e, id)}>
            <div className="se-l">
              <span className="se-sq" style={{ background: serviceColor(s) }} />
              <div>
                <div className={`se-nm${sweepOf ? ' sweep-text' : ''}`}>{sweep ? <Sweep key={sweep.run} text={s.name} delay={sweep.delay} /> : s.name}</div>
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
  );
}
