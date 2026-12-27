import { useLayoutEffect, useRef, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import SelectScreen from './SelectScreen';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { staffPickerRows, staffTone } from './editBooking';
import { normalize } from './serviceList';
import { getInitial } from '../../utils/format';
import art from '../../assets/edit-booking/sheet-staff.webp';

// Màn "Chọn nhân viên" (Figma Select S2): tìm theo tên, người bận ghi "Bận tới …".
// Bấm một người: chọn rồi đóng. Người đang được gán có dấu tích xanh; bấm lại thì bỏ gán (về Nhân viên trống).
// confirm (check-in): app đang hỏi ai phục vụ → bấm người có dấu tích là xác nhận người đó, không bỏ gán.
// rows = null: đang tải người rảnh / bận → màn mở ngay với các vạch chờ.
// onClose(undefined) = đóng không đổi; onClose(id | '') = gán nhân viên mới.
export default function StaffPickerScreen({ open, rows, current, confirm = false, onClose }) {
  const [q, setQ] = useState('');
  const scrollRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return;
    setQ('');
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open]);

  const needle = normalize(q).trim();
  const list = staffPickerRows(rows || []).filter(r => !needle || normalize(r.name).includes(needle));
  const choose = id => onClose(id === current && !confirm ? '' : id);

  useBackClose(open, () => onClose(undefined), LEVEL.picker);
  return (
    <SelectScreen open={open} art={art} title="Chọn nhân viên" onBack={() => onClose(undefined)} scrollRef={scrollRef}
      search={{ value: q, onChange: setQ, placeholder: 'Tìm kiếm tên nhân viên' }}
      footer={(
        <div className="ss-foot">
          <button type="button" className="ss-btn tap" onClick={() => onClose(undefined)}>Đóng</button>
        </div>
      )}>
      <div className="ss-people">
        {list.map(r => {
          const tone = staffTone(r.id);
          const on = r.id === current;
          return (
            <button key={r.id} type="button" className={`ss-person tap ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => choose(r.id)}>
              <span className="ss-av" style={{ background: tone.bg, color: tone.fg }}>{getInitial(r.name, '?', { upper: true })}</span>
              <span className="ss-person-t">
                <span className="ss-nm">{r.name}</span>
                {on
                  ? <Check size={20} color="#25836B" aria-label="Đang chọn" />
                  : r.info && <span className="ss-info">{r.info}</span>}
              </span>
            </button>
          );
        })}
        {!rows && [0, 1, 2, 3, 4].map(i => <div key={i} className="ss-wait" aria-hidden="true" style={{ '--pulse': `${i * 0.12}s` }}><i /><i /></div>)}
        {rows && !list.length && <div className="ss-empty">Không có nhân viên nào khớp</div>}
      </div>
    </SelectScreen>
  );
}
