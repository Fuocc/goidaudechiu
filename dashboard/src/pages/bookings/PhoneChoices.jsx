import { useRef } from 'react';
import { ArrowClockwise, Plus } from '@phosphor-icons/react';
import Collapse from '../../components/motion/Collapse';
import PhoneMark from '../../components/PhoneMark';
import { getInitial } from '../../utils/format';
import { staffTone } from './editBooking';

// Nhiều khách có số vừa gõ: danh sách ngắn mở ngay dưới dòng khách. offer = { digits, rows, say, again } hoặc null.
// say = một câu ở trên (quá nhiều khách, hoặc chưa tìm được); again = có nút "Tìm lại".
// Bấm không làm mất bàn phím trước khi chọn; onPick(null) = khách mới
export default function PhoneChoices({ offer, onPick, onAgain }) {
  const last = useRef(null); // giữ nội dung tới khi đóng xong
  if (offer) last.current = offer;
  const shown = last.current;
  return (
    <Collapse open={!!offer} innerClass="eb-choices">
      {shown?.say && <p className="eb-choice-say" role="status">{shown.say}</p>}
      {shown?.again && (
        <button type="button" className="eb-choice tap" onPointerDown={e => e.preventDefault()} onClick={() => offer && onAgain()}>
          <span className="eb-choice-av new"><ArrowClockwise size={14} /></span><span className="eb-choice-nm">Tìm lại</span>
        </button>
      )}
      {shown?.rows.map((c) => {
        const tone = staffTone(c.id);
        return (
          <button key={c.id} type="button" className="eb-choice tap" onPointerDown={e => e.preventDefault()} onClick={() => offer && onPick(c)}>
            <span className="eb-choice-av" style={{ background: tone.bg, color: tone.fg }}>{getInitial(c.name, '?', { upper: true })}</span>
            <span className="eb-choice-nm">{c.name}</span>
            <span className="eb-choice-ph"><PhoneMark phone={c.phone} digits={shown.digits} /></span>
          </button>
        );
      })}
      {shown && (
        <button type="button" className="eb-choice tap" onPointerDown={e => e.preventDefault()} onClick={() => offer && onPick(null)}>
          <span className="eb-choice-av new"><Plus size={14} /></span><span className="eb-choice-nm">Khách mới</span>
        </button>
      )}
    </Collapse>
  );
}
