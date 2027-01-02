import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plus, PersonSimpleRun } from '@phosphor-icons/react';
import SelectScreen from './SelectScreen';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { staffTone } from './editBooking';
import { usePhoto } from './customerPhoto';
import { findGuests } from './phoneMatch';
import { getCustomersPage } from '../../api';
import { getInitial } from '../../utils/format';
import art from '../../assets/edit-booking/sheet-customer.webp';

// Ảnh khách nếu có; đang tải, không có hoặc tải lỗi thì vẫn là chữ cái đầu
function Avatar({ customer }) {
  const tone = staffTone(customer.id);
  const src = usePhoto(customer);
  return (
    <span className="ss-av" style={{ background: tone.bg, color: tone.fg }}>
      {src ? <img className="ss-photo" src={src} alt="" /> : getInitial(customer.name, '?', { upper: true })}
    </span>
  );
}

const page = q => getCustomersPage({ page: 1, pageSize: 20, search: q || undefined }).then(r => ({ rows: r?.data || [], more: !!r?.limited }));
export const findCustomers = (q, forms) => findGuests(q, page, forms);

// Màn "Chọn khách hàng" (Figma Select S1), mở từ dòng khách trong Chỉnh lịch.
// Ô tìm điền sẵn tên đang có. Bấm một khách: gắn lịch với hồ sơ đó rồi đóng (tự lưu, có thông báo).
// "Thêm khách hàng mới" → onNew(chữ đang tìm), mở C1 đè lên; "Không hẹn trước" → lịch thành khách lạ.
export default function CustomerPickerScreen({ open, query = '', currentId = null, onClose, onPick, onWalkIn, onNew, search = findCustomers }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const seq = useRef(0);

  useLayoutEffect(() => {
    if (!open) return;
    setQ(query);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tìm trong DB (không dấu, tối đa 20 khách), đợi gõ xong 250ms
  useEffect(() => {
    if (!open) return undefined;
    const id = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      search(q.trim()).then(list => { if (id === seq.current) setRows(list); })
        .catch(() => { if (id === seq.current) setRows([]); })
        .finally(() => { if (id === seq.current) setLoading(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [q, open, search]);

  // Kéo để tải lại: tìm lại đúng chữ đang gõ; lỗi thì danh sách cũ nằm yên
  const refresh = async () => {
    const id = ++seq.current;
    try { const list = await search(q.trim()); if (id === seq.current) setRows(list); }
    finally { if (id === seq.current) setLoading(false); }
  };

  useBackClose(open, () => onClose(), LEVEL.picker);
  return (
    <SelectScreen open={open} art={art} tint="#759bfa" title="Chọn khách hàng" className="ss-cust" onBack={() => onClose()} onRefresh={refresh} scrollRef={scrollRef}
      search={{ value: q, onChange: setQ, placeholder: 'Tìm kiếm tên khách hàng hoặc SĐT' }}
      footer={(
        <div className="ss-foot">
          <button type="button" className="ss-btn tap" onClick={() => onClose()}>Đóng</button>
        </div>
      )}>
      <div className="ss-acts">
        <button type="button" className="ss-person tap" onClick={() => onNew(q.trim())}>
          <span className="ss-av ss-tile"><Plus size={24} color="#78716C" /></span>
          <span className="ss-act-l">Thêm khách hàng mới</span>
        </button>
        <button type="button" className="ss-person tap" onClick={onWalkIn}>
          <span className="ss-av ss-tile"><PersonSimpleRun size={24} color="#78716C" /></span>
          <span className="ss-act-l">Không hẹn trước</span>
        </button>
      </div>
      <div className="ss-people">
        {rows.map(c => {
          const on = c.id === currentId;
          return (
            <button key={c.id} type="button" className={`ss-person tap ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onPick(c)}>
              <Avatar customer={c} />
              <span className="ss-person-t">
                <span className="ss-nm">{c.name}</span>
                {c.phone && <span className="ss-info">{c.phone}</span>}
              </span>
            </button>
          );
        })}
        {!rows.length && !loading && <div className="ss-empty">Không có khách hàng nào khớp</div>}
      </div>
    </SelectScreen>
  );
}
