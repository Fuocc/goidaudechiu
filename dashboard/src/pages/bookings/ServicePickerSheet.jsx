import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bed, Check } from '@phosphor-icons/react';
import Roll from '../../components/motion/Roll';
import SelectScreen from './SelectScreen';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import SummaryTray from './SummaryTray';
import { vnd } from './editBooking';
import art from '../../assets/edit-booking/sheet-service.webp';
import { closePicks, countByCategory, isPlaceholder, matchesQuery, summarize, togglePick } from './serviceList';
import { serviceColor } from '../../utils/serviceColor';

const OTHER = 'Khác';

// Màn "Chọn dịch vụ" (#38, Figma Select S3/S4): chọn nhiều, tìm theo tên hoặc mã, "Giữ chỗ" về mặc định.
// open: đang mở; initial: danh sách đang có; focusId: dịch vụ cần cuộn tới khi mở.
// onRefresh: kéo xuống để tải lại thực đơn; các dịch vụ đang chọn giữ nguyên.
// onClose(null) = đóng không đổi; onClose(ids) = lưu danh sách mới; onPlaceholder() = về Giữ chỗ.
export default function ServicePickerSheet({ open, services, initial, focusId, onRefresh, onClose, onPlaceholder }) {
  const [picks, setPicks] = useState([]);
  const [q, setQ] = useState('');
  const scrollRef = useRef(null);
  const rowRefs = useRef(new Map());

  const active = useMemo(() => services.filter(s => s.is_active !== false && !isPlaceholder(s)), [services]);
  const placeholder = useMemo(() => services.find(isPlaceholder), [services]);
  const byId = id => services.find(s => s.id === id);
  const cats = useMemo(() => {
    const names = [...new Set(active.map(s => s.category || OTHER))];
    return names.sort((a, b) => (a === OTHER) - (b === OTHER));
  }, [active]);
  const counts = countByCategory(active.map(s => ({ ...s, category: s.category || OTHER })), q);
  const anyFound = Object.values(counts).some(Boolean);
  const sum = summarize(picks, byId);

  // Mở: chọn sẵn danh sách đang có, xóa ô tìm, cuộn tới dịch vụ vừa bấm cho thấy rõ
  useLayoutEffect(() => {
    if (!open) return;
    setPicks(initial.filter(id => !isPlaceholder(byId(id))));
    setQ('');
    const sc = scrollRef.current;
    if (sc) sc.scrollTop = 0;
    const el = focusId && rowRefs.current.get(focusId);
    if (!sc || !el) return;
    let cancelled = false;
    const stop = () => { cancelled = true; };
    sc.addEventListener('pointerdown', stop, { once: true });
    const timer = setTimeout(() => {
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      const target = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, top + el.offsetHeight / 2 - sc.clientHeight * 0.45));
      const from = sc.scrollTop; const t0 = performance.now(); const dur = 620;
      const ease = x => 1 - Math.pow(1 - x, 3);
      const step = now => {
        if (cancelled) return;
        const k = Math.min(1, (now - t0) / dur);
        sc.scrollTop = from + (target - from) * ease(k);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, 200);
    return () => { clearTimeout(timer); stop(); sc.removeEventListener('pointerdown', stop); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nút Lưu / Đóng hoặc ‹ đều lưu những gì đã đổi (tự lưu), kể cả bỏ chọn
  const result = closePicks(initial, picks, byId);
  const finish = () => {
    if (result.kind === 'placeholder' && onPlaceholder) onPlaceholder();
    else onClose(result.kind === 'save' ? result.ids : null);
  };
  useBackClose(open, finish, LEVEL.picker);
  const saveLabel = sum.count > 0 || result.kind !== 'none'; // bỏ hết dịch vụ cũng là một thay đổi → "Lưu"
  const shown = cats.filter(c => counts[c]);

  return (
    <SelectScreen open={open} art={art} tint="#1dbf92" title="Chọn dịch vụ" onBack={finish} onRefresh={onRefresh} scrollRef={scrollRef}
      search={{ value: q, onChange: setQ, placeholder: 'Tìm kiếm dịch vụ bằng tên hoặc mã' }}
      footer={(
        <div className={`ss-foot ${sum.count ? 'line' : ''}`}>
          <SummaryTray show={sum.count > 0}>
            <span>Đã chọn <Roll text={String(sum.count)} /> dịch vụ</span>
            <span><Roll text={vnd(sum.price)} /></span>
          </SummaryTray>
          <button type="button" className={`ss-btn tap ${saveLabel ? 'dark tap-light' : ''}`} onClick={finish}>
            <Roll text={saveLabel ? 'Lưu' : 'Đóng'} />
          </button>
        </div>
      )}>
      {placeholder && (
        <div className="ss-actions">
          <div className="ss-action tap" role="button" tabIndex={0}
            onClick={() => { setPicks([]); setTimeout(onPlaceholder, 280); }}
            onKeyDown={e => { if (e.key === 'Enter') onPlaceholder(); }}>
            <span className="ss-tile"><Bed size={24} color="#78716C" /></span>
            <span className="ss-action-l">Giữ chỗ {placeholder.duration_minutes} phút</span>
          </div>
        </div>
      )}
      {cats.map(cat => {
        const i = shown.indexOf(cat);
        return (
          <div key={cat} hidden={i < 0}>
            {i > 0 && <div className="ss-div" aria-hidden="true" />}
            <div className={`ss-cat ${i === 0 ? 'first' : ''}`}>
              <div className="ss-cat-h"><h3>{cat}</h3><span className="ss-badge"><Roll text={String(counts[cat] || 0)} /></span></div>
              <div className="ss-list">
                {active.filter(s => (s.category || OTHER) === cat).map(s => {
                  const on = picks.includes(s.id);
                  return (
                    <div key={s.id} ref={el => { if (el) rowRefs.current.set(s.id, el); else rowRefs.current.delete(s.id); }}
                      hidden={!matchesQuery(s, q)} className={`ss-row tap ${on ? 'on' : ''}`} role="checkbox" aria-checked={on}
                      tabIndex={0} onClick={() => setPicks(p => togglePick(p, s.id))}
                      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPicks(p => togglePick(p, s.id)); } }}>
                      <div className="ss-row-l">
                        <span className="ss-sq" style={{ background: serviceColor(s) }} />
                        <div className="ss-txt">
                          <div className="ss-nm">{s.name}</div>
                          <div className="ss-dt">{s.duration_minutes} phút</div>
                        </div>
                      </div>
                      <div className="ss-r">
                        <span className="ss-pr">{vnd(s.price)}</span>
                        <span className="ss-ck"><Check size={20} color="#25836B" /></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
      {!anyFound && <div className="ss-empty">Không có dịch vụ nào khớp</div>}
    </SelectScreen>
  );
}
