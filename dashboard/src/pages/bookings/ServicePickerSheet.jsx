import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, MagnifyingGlass } from '@phosphor-icons/react';
import Roll from '../../components/motion/Roll';
import { installTapRipple } from '../../components/motion/tapRipple';
import { formatPrice } from './helpers';
import { countByCategory, isPlaceholder, matchesQuery, summarize, togglePick } from './serviceList';
import { serviceColor } from '../../utils/serviceColor';

const OTHER = 'Khác';

// Màn "Chọn dịch vụ" (#38, Figma Select): chọn nhiều, tìm theo tên hoặc mã, "Giữ chỗ" về mặc định.
// open: đang mở; initial: danh sách đang có; focusId: dịch vụ cần cuộn tới khi mở.
// onClose(null) = đóng không đổi; onClose(ids) = lưu danh sách mới; onPlaceholder() = về Giữ chỗ.
export default function ServicePickerSheet({ open, services, initial, focusId, onClose, onPlaceholder }) {
  const [picks, setPicks] = useState([]);
  const [q, setQ] = useState('');
  const scrollRef = useRef(null);
  const rowRefs = useRef(new Map());
  const inputRef = useRef(null);

  useEffect(() => { installTapRipple(); }, []);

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

  const finish = () => onClose(picks.length ? picks : null);

  return (
    <div className={`sp ${open ? 'open' : ''}`} aria-hidden={!open} role="dialog" aria-label="Chọn dịch vụ">
      <div className="sp-top">
        <button type="button" className="sp-back tap" aria-label="Quay lại" onClick={() => onClose(null)}>
          <ArrowLeft size={24} />
        </button>
      </div>
      <div className="sp-scroll" ref={scrollRef}>
        <div className="sp-h">Chọn dịch vụ</div>
        <label className="sp-search tap">
          <MagnifyingGlass size={20} color="#78716C" />
          <input ref={inputRef} type="text" value={q} onChange={e => setQ(e.target.value)}
            placeholder="Tìm kiếm dịch vụ bằng tên hoặc mã" autoComplete="off" autoCapitalize="off"
            spellCheck={false} enterKeyHint="search"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); inputRef.current?.blur(); } }} />
        </label>
        {placeholder && (
          <div className="sp-hold tap" role="button" tabIndex={0}
            onClick={() => { setPicks([]); setTimeout(onPlaceholder, 280); }}
            onKeyDown={e => { if (e.key === 'Enter') onPlaceholder(); }}>
            Giữ chỗ {placeholder.duration_minutes} phút
          </div>
        )}
        {cats.map(cat => (
          <div key={cat} className="sp-cat" hidden={!counts[cat]}>
            <div className="sp-cat-h"><h3>{cat}</h3><span className="sp-badge">{counts[cat] || 0}</span></div>
            <div className="sp-list">
              {active.filter(s => (s.category || OTHER) === cat).map(s => {
                const on = picks.includes(s.id);
                return (
                  <div key={s.id} ref={el => { if (el) rowRefs.current.set(s.id, el); else rowRefs.current.delete(s.id); }}
                    hidden={!matchesQuery(s, q)} className={`se-row tap ${on ? 'on' : ''}`} role="checkbox" aria-checked={on}
                    tabIndex={0} onClick={() => setPicks(p => togglePick(p, s.id))}
                    onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPicks(p => togglePick(p, s.id)); } }}>
                    <div className="se-l">
                      <span className="se-sq" style={{ background: serviceColor(s) }} />
                      <div>
                        <div className="se-nm">{s.name}</div>
                        <div className="se-dt">{s.duration_minutes} phút</div>
                      </div>
                    </div>
                    <div className="se-r">
                      <span className="se-pr">{formatPrice(s.price)}</span>
                      <span className="sp-ck"><Check size={14} weight="bold" /></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {!anyFound && <div className="sp-empty">Không có dịch vụ nào khớp</div>}
      </div>
      <div className="sp-foot">
        <div className="sp-sum" style={{ opacity: sum.count ? 1 : 0 }}>
          <span>Đã chọn <Roll text={String(sum.count)} /> dịch vụ</span>
          <b><Roll text={formatPrice(sum.price)} /></b>
        </div>
        <button type="button" className={`sp-btn tap ${sum.count ? 'on tap-light' : ''}`} onClick={finish}>
          <Roll text={sum.count ? 'Lưu' : 'Đóng'} />
        </button>
      </div>
    </div>
  );
}
