import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plus, PersonSimpleRun } from '@phosphor-icons/react';
import SelectScreen from './SelectScreen';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { within } from '../../utils/timeLimit';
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

// Đang tìm mà chưa có dòng nào để giữ (chủ 2/1: như Home): vạch xám đúng chỗ các dòng, sau 150ms, rồi biến thành dòng thật
// từ trên xuống, cách nhau 45ms, dòng cuối bắt đầu trước 400ms. Đang có dòng thì giữ tới khi có kết quả mới
const BARS = [0, 1, 2, 3, 4];
const BARS_AFTER = 150, BARS_GONE = 700;
const stagger = i => `${Math.min(i * 45, 400)}ms`;

// Màn "Chọn khách hàng" (Figma Select S1), mở từ dòng khách trong Chỉnh lịch.
// Ô tìm điền sẵn tên đang có. Bấm một khách: gắn lịch với hồ sơ đó rồi đóng (tự lưu, có thông báo).
// "Thêm khách hàng mới" → onNew(chữ đang tìm), mở C1 đè lên; "Không hẹn trước" → lịch thành khách lạ.
export default function CustomerPickerScreen({ open, query = '', currentId = null, onClose, onPick, onWalkIn, onNew, search = findCustomers, limit = 15000 }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [last, setLast] = useState(null); // lần tìm trước trong lần mở này: 'ok' | 'failed' (tìm lỗi, khác với không có ai)
  const [fresh, setFresh] = useState(false); // các dòng vừa thay cho màn trống: hiện dần
  const [bars, setBars] = useState(false);
  const opened = useRef(false);
  const scrollRef = useRef(null);
  const seq = useRef(0);

  useLayoutEffect(() => {
    if (!open) return;
    opened.current = true;
    setQ(query);
    if (query !== q) setRows([]); // danh sách của khách khác
    setLast(null);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = text => within(limit, () => search(text)); // máy chủ im lặng thì không để màn trống mãi
  const shown = useRef(rows);
  useLayoutEffect(() => { shown.current = rows; });
  const show = (list, how = 'ok') => { setFresh(!shown.current.length); setRows(list); setLast(how); };

  // Tìm trong DB (không dấu, tối đa 20 khách), đợi gõ xong 250ms
  useEffect(() => {
    if (!open) return undefined;
    const id = ++seq.current;
    const typed = opened.current ? 0 : 250; // vừa mở thì tìm ngay
    setLoading(true);
    const t = setTimeout(() => {
      opened.current = false;
      ask(q.trim()).then(list => { if (id === seq.current) show(list); })
        .catch((err) => { console.error('[Tìm khách]', err); if (id === seq.current) show([], 'failed'); })
        .finally(() => { if (id === seq.current) setLoading(false); });
    }, typed);
    return () => clearTimeout(t);
  }, [q, open, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = open && loading && !rows.length;
  useEffect(() => {
    if (waiting === bars) return undefined;
    const t = setTimeout(() => setBars(waiting), waiting ? BARS_AFTER : BARS_GONE); // hết chờ: vạch mờ xong mới bỏ
    return () => clearTimeout(t);
  }, [waiting, bars]);

  // Kéo để tải lại: tìm lại đúng chữ đang gõ; lỗi thì danh sách cũ nằm yên
  const refresh = async () => {
    const id = ++seq.current;
    try { const list = await ask(q.trim()); if (id === seq.current) show(list); }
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
      <p className="ss-say" role="status">{waiting && bars ? 'Đang tìm khách hàng' : ''}</p>
      <div className={`ss-people ${bars ? 'wait' : ''}`} aria-busy={loading}>
        {rows.map((c, i) => {
          const on = c.id === currentId;
          return (
            <button key={c.id} type="button" className={`ss-person tap ${on ? 'on' : ''} ${fresh ? 'in' : ''}`} style={fresh ? { '--d': stagger(i) } : undefined}
              aria-pressed={on} onClick={() => onPick(c)}>
              <Avatar customer={c} />
              <span className="ss-person-t">
                <span className="ss-nm">{c.name}</span>
                {c.phone && <span className="ss-info">{c.phone}</span>}
              </span>
            </button>
          );
        })}
        {!rows.length && last && !(waiting && bars) && (
          <div className="ss-empty">{last === 'failed' ? 'Chưa tìm được, kéo xuống để thử lại' : 'Không có khách hàng nào khớp'}</div>
        )}
        {bars && (
          <div className={`ss-bars ${waiting ? '' : 'out'}`} aria-hidden="true">
            {BARS.map(i => <div key={i} className="ss-wait" style={{ '--pulse': `${i * 0.12}s`, '--d': stagger(Math.min(i, Math.max(rows.length - 1, 0))) }}><i /><i /><i /></div>)}
          </div>
        )}
      </div>
    </SelectScreen>
  );
}
