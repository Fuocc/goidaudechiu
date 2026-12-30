import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EXAMPLES } from './quickTitle';
import { createGlide, wordRange } from './titleGlide';
import './titleField.css';

const REST = 5000, TURN = 390; // mỗi câu đứng yên 5 giây (chủ 26/12); một lần đổi mất 390ms (titleField.css)

// Câu mẫu trong ô trống, lần lượt đổi. Hai câu chỉ chạm nhau lúc câu cũ gần tắt
function Examples({ on, movedAt, moving }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let id = 0, from = performance.now() + (turn ? TURN : 0);
    const wait = () => {
      clearTimeout(id);
      if (document.hidden) return;
      if (moving()) from = performance.now();
      const left = Math.max(from, movedAt.current) + REST - performance.now();
      if (left <= 0) { setTurn(t => t + 1); return; }
      id = setTimeout(wait, left);
    };
    const seen = () => { from = performance.now(); wait(); };
    wait();
    document.addEventListener('visibilitychange', seen);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', seen); };
  }, [on, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = n => EXAMPLES[n % EXAMPLES.length];
  return (
    <div className="qc-eg" aria-hidden="true">
      {turn > 0 && <span key={turn - 1} className="out">{text(turn - 1)}</span>}
      <span key={turn} className={turn ? 'in' : undefined}>{text(turn)}</span>
    </div>
  );
}

/**
 * Tiêu đề "Lịch mới" và dòng tên của "Chỉnh lịch": một ô chữ thường, chữ hiểu được sáng nền ngay tại chỗ.
 * Lớp dưới vẽ chữ và nền, ô nhập trong suốt nằm đè lên: con trỏ, hoàn tác, bộ gõ đều là của máy.
 * Viên sáng lấy thêm 6 mỗi bên nên lớp vẽ rộng hơn ô nhập: titleGlide.js dời ô nhập để con trỏ luôn đúng chỗ, và tự tính chỗ chạm.
 * Lớp .qc-plain (ẩn) xuống dòng y như ô nhập, để biết con trỏ thật đang ở đâu. Ba lớp phải cùng phông và cách chữ (titleField.css).
 * examples: có câu mẫu trong ô trống không, bỏ trống = không bao giờ. onEscape, onBlur: chỉ "Chỉnh lịch" cần.
 */
export default function TitleField({ inputRef, text, keep, pills, off, past, onChange, onToggle, onEnter, onEscape, onBlur, examples, movedAt, moving, label = 'Tên khách và gõ tắt', enterKeyHint = 'next' }) {
  const under = useRef(null);
  const plain = useRef(null);
  const back = useRef(null);
  const glide = useRef(null);
  const enter = useRef(onEnter);
  const caret = useRef(null);
  const mouse = useRef(false); // lần đặt xuống gần nhất là chuột, không phải ngón tay
  const picking = useRef(null); // đang kéo chuột chọn chữ: [đầu, cuối] lúc bấm xuống
  const last = useRef(null); // chữ vừa được bấm: { start, end } và con trỏ lúc đặt tay xuống
  useEffect(() => { enter.current = onEnter; });
  // Phím Enter của bàn phím Android có khi chỉ gửi beforeinput
  useEffect(() => {
    const el = inputRef.current;
    const stop = (e) => { if (/^insert(LineBreak|Paragraph)$/.test(e.inputType) && e.cancelable) { e.preventDefault(); enter.current(); } };
    el.addEventListener('beforeinput', stop);
    return () => el.removeEventListener('beforeinput', stop);
  }, [inputRef]);
  useLayoutEffect(() => {
    if (caret.current !== null) inputRef.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text, inputRef]);

  useLayoutEffect(() => { glide.current = createGlide({ lit: under.current, plain: plain.current, pills: back.current, field: inputRef.current }); }, [inputRef]);
  useLayoutEffect(() => { glide.current.draw(); });
  // Con trỏ đổi chỗ mà chữ không đổi. Kéo núm con trỏ của máy thì chờ thôi kéo mới dời ô, nếu không ô chạy dưới ngón tay
  useEffect(() => {
    const el = inputRef.current;
    let id = 0, acted = -1e9;
    const act = () => { acted = performance.now(); };
    const moved = () => {
      if (document.activeElement !== el) return;
      clearTimeout(id);
      if (el.selectionStart !== el.selectionEnd || performance.now() - acted < 120) glide.current.align();
      else id = setTimeout(() => glide.current.align(), 220);
    };
    const again = () => glide.current.draw();
    const mine = ['keydown', 'input', 'click'];
    mine.forEach(t => el.addEventListener(t, act));
    document.addEventListener('selectionchange', moved);
    el.addEventListener('blur', again);
    window.addEventListener('resize', again);
    document.fonts?.addEventListener?.('loadingdone', again); // đo lúc chưa có phông là đo sai
    return () => {
      clearTimeout(id);
      mine.forEach(t => el.removeEventListener(t, act));
      document.removeEventListener('selectionchange', moved);
      el.removeEventListener('blur', again);
      window.removeEventListener('resize', again);
      document.fonts?.removeEventListener?.('loadingdone', again);
    };
  }, [inputRef]);

  const wordAt = at => pills.flatMap(p => p.marks).concat(off).find(m => at >= m.start && at < m.end) || null;
  const down = (e) => {
    if (last.current) last.current.caret = document.activeElement === inputRef.current ? inputRef.current.selectionStart : -1;
    mouse.current = e.pointerType === 'mouse';
    if (!mouse.current) glide.current.under(e.clientX, e.clientY);
  };
  // Chuột: tự đặt con trỏ và tự chọn theo chữ nhìn thấy. Bấm đúp = một chữ, bấm ba = cả dòng, Shift = nối từ con trỏ
  const select = (n) => {
    const el = inputRef.current, [a, b] = picking.current;
    el.setSelectionRange(Math.min(a, n), Math.max(b, n), n < a ? 'backward' : 'forward');
    glide.current.align();
  };
  const press = (e) => {
    const el = inputRef.current;
    if (!mouse.current || e.button) { if (e.target !== el) e.preventDefault(); return; } // chạm sát mép ô: giữ bàn phím
    const n = glide.current.indexAt(e.clientX, e.clientY);
    if (n === null) return;
    e.preventDefault();
    const from = el.selectionDirection === 'backward' ? el.selectionEnd : el.selectionStart;
    const held = document.activeElement === el && e.shiftKey;
    el.focus({ preventScroll: true });
    picking.current = held ? [from, from] : e.detail >= 3 ? [0, el.value.length] : e.detail === 2 ? wordRange(el.value, n) : [n, n];
    select(held ? n : picking.current[1]);
    const drag = (m) => { const to = glide.current.indexAt(m.clientX, m.clientY); if (to !== null) select(to); };
    const drop = () => { window.removeEventListener('mousemove', drag); window.removeEventListener('mouseup', drop); };
    window.addEventListener('mousemove', drag);
    window.addEventListener('mouseup', drop);
  };
  const change = (e) => {
    last.current = null;
    const { value, selectionStart: at } = e.target;
    if (/^insert(LineBreak|Paragraph)$/.test(e.nativeEvent.inputType) && value[at - 1] === '\n') {
      onChange(value.slice(0, at - 1) + value.slice(at), at - 1);
      onEnter();
      return;
    }
    if (value.includes('\n')) caret.current = at; // React đặt lại chữ thì con trỏ nhảy về cuối
    onChange(value.replace(/\n/g, ' '), at);
  };
  const paste = (e) => {
    const got = e.clipboardData?.getData('text') || '';
    if (!/[\r\n]/.test(got) || !document.execCommand) return;
    e.preventDefault();
    document.execCommand('insertText', false, got.replace(/\s*[\r\n]+\s*/g, ' ').trim()); // giữ được hoàn tác
  };
  // Bấm lần đầu chỉ đặt con trỏ. Bấm lại đúng chữ đó khi con trỏ còn ở trong nó thì mới tắt / bật.
  // Ô nhập nằm trên nên tự dò chữ nào đang ở dưới ngón tay
  const tap = (e) => {
    const el = inputRef.current;
    if (document.activeElement !== el) el.focus();
    if (el.selectionStart !== el.selectionEnd) return;
    const n = glide.current.indexAt(e.clientX, e.clientY); // chỗ chạm tính theo chữ nhìn thấy
    if (n !== null && n !== el.selectionStart) el.setSelectionRange(n, n);
    glide.current.align();
    const hit = [...under.current.querySelectorAll('[data-at]')].find(x => [...x.getClientRects()].some(r => (
      e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top - 5 && e.clientY <= r.bottom + 5)));
    const word = hit ? wordAt(Number(hit.dataset.at)) : null;
    const was = last.current;
    const again = word && was?.word && was.word.start === word.start && was.word.end === word.end && was.caret >= word.start && was.caret <= word.end;
    last.current = { word, caret: el.selectionStart };
    if (again) onToggle?.(word.start);
  };

  let at = 0;
  // Dấu câu, hay chữ gõ dính vào tên khách đã chọn ("Lan Anh2ng"): chỉ phần hiểu được sáng, nên cắt mảnh ở hai đầu viên
  const cuts = pills.flatMap(p => [p.start, p.end]).concat(off.flatMap(o => [o.start, o.end]));
  const tokens = keep.list.map((token, i) => {
    const start = at, end = at += token.length;
    const edges = [start, ...new Set(cuts.filter(x => x > start && x < end).sort((x, y) => x - y)), end];
    return { id: keep.ids[i], token, parts: edges.slice(1).map((to, k) => [edges[k], to]) };
  });
  const part = ([start, end], k) => {
    const p = pills.find(x => start >= x.start && end <= x.end);
    const dark = !p && off.some(o => start < o.end && end > o.start);
    const tone = p ? (p.marks[0].old ? 'old' : p.marks.some(m => m.vague || (past && m.type === 'time')) ? 'past' : '') : '';
    return (
      <span key={k} className={p ? `lit${start === p.start ? ' first' : ''}${end === p.end ? ' last' : ''}${tone ? ` ${tone}` : ''}` : undefined}
        {...(p ? { 'data-pill': firstOf(p), 'data-tone': tone } : {})} {...(p || dark ? { 'data-at': start } : {})}>{text.slice(start, end)}</span>
    );
  };
  // Tên của viên = chữ đầu của nó, nên gõ dài thêm ("mai" → "mai 3h") vẫn là viên cũ, không nảy lại
  const firstOf = p => { const t = tokens.find(x => x.parts.at(-1)[1] > p.start); return `${t.id}.${p.start - t.parts[0][0]}`; };
  return (
    <div className="qc-grow qc-name" onPointerDown={down} onPointerCancel={() => glide.current.align()} onMouseDown={press} onClick={tap}>
      <div ref={back} className="qc-pills" aria-hidden="true" />
      <div ref={under} className="qc-under" aria-hidden="true">
        {tokens.map(({ id, token, parts }) => (/\s/.test(token)
          ? <span key={id}>{token}</span>
          : <span key={id} className="qc-w" data-id={id}>{parts.map(part)}</span>))}
      </div>
      <div ref={plain} className="qc-plain" aria-hidden="true">{text}</div>
      {!text && examples !== undefined && <Examples on={examples} movedAt={movedAt} moving={moving} />}
      <textarea ref={inputRef} rows={1} value={text} aria-label={label} autoComplete="off" spellCheck={false} enterKeyHint={enterKeyHint}
        onChange={change} onPaste={paste} onBlur={onBlur}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(); }
          if (e.key === 'Escape' && onEscape) { e.preventDefault(); onEscape(); }
        }} />
    </div>
  );
}
