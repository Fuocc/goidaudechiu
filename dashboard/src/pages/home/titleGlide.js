// Phần vẽ của ô tiêu đề "Lịch mới" (TitleField.jsx): viên sáng nảy nhẹ, các chữ khác trượt nhường chỗ, con trỏ đi theo.
// Ô nhập thật (textarea) không biết viên rộng thêm 6 mỗi bên, nên cả ô được dời đúng một đoạn sao cho con trỏ của nó
// trùng với chỗ con trỏ phải đứng trong lớp vẽ. Con trỏ, bộ gõ, hoàn tác vẫn là của máy.
// Chọn chữ bằng chuột và nền chọn thì tính theo chữ vẽ (TitleField.jsx, select), nên ô nhập có dời cũng không sao.
export const LINE = 39;
export const ROOM = 6; // viên lấy thêm mỗi bên, chỉ khi sáng

// Lò xo viết thành đường cong CSS (số của chủ chốt 26/12: "Soft bounce")
export const springCurve = (damping, freq, seconds = 0.52) => {
  const d = freq * Math.sqrt(1 - damping * damping);
  const at = (t) => 1 - Math.exp(-damping * freq * t) * (Math.cos(d * t) + (damping * freq / d) * Math.sin(d * t));
  const pts = Array.from({ length: 49 }, (_, i) => at((i / 48) * seconds).toFixed(4));
  pts[48] = '1';
  return `linear(${pts.join(',')})`;
};
const canLinear = typeof CSS !== 'undefined' && !!CSS.supports?.('transition-timing-function', 'linear(0, 1)');
const SOFT = canLinear ? springCurve(0.72, 20) : 'cubic-bezier(.3, 1.35, .5, 1)';
const CALM = canLinear ? springCurve(0.98, 17) : 'cubic-bezier(.3, .75, .1, 1)';
const MOVE = 520;

// Con trỏ trước chữ thứ n đứng cạnh chữ nào: trước một chữ thì ở mép trái của nó (đầu dòng mới cũng đúng), trước dấu cách hoặc cuối dòng thì ở mép phải chữ liền trước
export const besideOf = (text, n) => (n < text.length && /\S/.test(text[n]) ? { at: n, side: 'left' } : n > 0 ? { at: n - 1, side: 'right' } : text.length ? { at: 0, side: 'left' } : null);
// Chạm vào (x, y) → con trỏ trước chữ thứ mấy. spots[n] = { x, line }
export const nearest = (spots, x, line) => {
  const last = spots.at(-1)?.line ?? 0;
  const row = Math.max(0, Math.min(line, last));
  let best = spots.length - 1, far = Infinity;
  spots.forEach((s, n) => { const d = Math.abs(s.x - x); if (s.line === row && d < far) { far = d; best = n; } });
  return best;
};

// Chữ quanh con trỏ n, cho bấm đúp: [đầu, cuối]
export const wordRange = (text, n) => {
  let a = n, b = n;
  while (a > 0 && /[^\s,;]/.test(text[a - 1])) a--;
  while (b < text.length && /[^\s,;]/.test(text[b])) b++;
  return a === b && b < text.length ? [a, b + 1] : [a, b];
};
// Đang chọn từ a tới b trên một dòng: dấu cách của ô nhập rộng thêm bao nhiêu và ô dời bao nhiêu để cả hai đầu trùng chữ vẽ.
// lit / plain: chỗ của hai đầu trong mỗi lớp; before / inside: số dấu cách trước a / giữa a và b. null = không khít được cả hai
export const fitEnds = ({ lit, plain, before, inside, all, wide, room }) => {
  const extra = (lit[1] - lit[0]) - (plain[1] - plain[0]);
  if (Math.abs(extra) < 0.5) return { gap: 0, x: lit[0] - plain[0] };
  if (!inside) return null;
  const gap = extra / inside;
  return wide + all * gap > room ? null : { gap, x: lit[0] - plain[0] - before * gap };
};

const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const measurable = () => typeof Range !== 'undefined' && !!Range.prototype.getClientRects;
const shiftOf = (el) => { const t = getComputedStyle(el).transform; const m = /matrix\(([^)]+)\)/.exec(t || ''); const v = m ? m[1].split(',').map(Number) : []; return { x: v[4] || 0, y: v[5] || 0 }; };

/**
 * lit: lớp vẽ (mỗi chữ là một .qc-w, id ở data-id); plain: cùng chữ, xuống dòng y như ô nhập; pills: chỗ đặt nền; field: ô nhập.
 */
export function createGlide({ lit, plain, pills, field }) {
  const range = document.createRange();
  const old = new Map(); // id → { x, y } chỗ của chữ lần trước, không kể đang trượt
  const shown = new Map(); // khóa → { el, x, y, w } viên đang hiện
  const runs = new WeakMap();
  let shift = { x: 0, y: 0 };
  let wasLit = '';
  let drawn = false;
  let glided = new Map(); // id → chữ đó đang trượt từ bao xa, ở lần vẽ này

  const move = (el, dx) => {
    runs.get(el)?.cancel();
    runs.delete(el);
    if (Math.abs(dx) < 0.3 || !el.animate) return;
    runs.set(el, el.animate({ transform: [`translate(${dx}px, 0)`, 'translate(0, 0)'] }, { duration: MOVE, easing: CALM, composite: 'add' }));
  };

  // Mép của chữ thứ n trong một lớp, tính từ góc lớp đó, không kể đang trượt
  function edge(root, n, side) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let from = 0, node = walk.nextNode();
    while (node && n >= from + node.length) { from += node.length; node = walk.nextNode(); }
    if (!node) return null;
    range.setStart(node, n - from);
    range.setEnd(node, n - from + 1);
    const r = [...range.getClientRects()].at(side === 'left' ? 0 : -1);
    if (!r) return null;
    const word = node.parentElement.closest('.qc-w');
    const base = (word || root).getBoundingClientRect();
    const x = r[side] - base.left + (word ? word.offsetLeft : 0);
    const y = (r.top + r.bottom) / 2 - base.top + (word ? word.offsetTop : 0);
    return { x, line: Math.max(0, Math.floor(y / LINE)) };
  }
  const spot = (root, text, n) => { const b = besideOf(text, n); return (b && edge(root, b.at, b.side)) || { x: 0, line: 0 }; };

  // Con trỏ trượt cùng chữ nó đứng cạnh (dấu cách thì theo chữ liền trước)
  function besideShift(text, n) {
    const b = besideOf(text, n);
    if (!b) return 0;
    let from = 0, dx = 0;
    for (const el of lit.children) {
      if (from > b.at) break;
      if (el.classList.contains('qc-w')) dx = glided.get(el.dataset.id) || 0;
      from += el.textContent.length;
    }
    return dx;
  }
  // Cả hai núm chọn của máy đứng đúng chữ, khi chữ chỉ có một dòng
  function fitted(text) {
    const [a, b] = [field.selectionStart, field.selectionEnd];
    if (a === b) return null;
    const ends = root => [edge(root, a, 'left'), edge(root, b - 1, 'right'), edge(root, text.length - 1, 'right')];
    const l = ends(lit), p = ends(plain);
    if ([...l, ...p].some(e => !e || e.line)) return null;
    const spaces = t => t.split(' ').length - 1;
    return fitEnds({ lit: [l[0].x, l[1].x], plain: [p[0].x, p[1].x], before: spaces(text.slice(0, a)), inside: spaces(text.slice(a, b)), all: spaces(text), wide: p[2].x, room: plain.getBoundingClientRect().width });
  }

  // Dời ô nhập để con trỏ của nó đứng đúng chỗ. glide: trượt cùng nhịp với các chữ; n: đưa chữ thứ n vào đúng chỗ thay cho con trỏ
  function align(glide = false, n = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd) {
    if (!measurable()) return;
    const text = field.value;
    const fit = fitted(text);
    const a = spot(lit, text, n), b = spot(plain, text, n);
    const next = fit ? { x: fit.x, y: 0 } : { x: a.x - b.x, y: (a.line - b.line) * LINE };
    field.style.wordSpacing = fit?.gap ? `${fit.gap.toFixed(3)}px` : '';
    field.style.transform = next.x || next.y ? `translate(${next.x.toFixed(2)}px, ${next.y}px)` : '';
    if (glide && next.y === shift.y) move(field, besideShift(text, n));
    else if (next.x !== shift.x || next.y !== shift.y) move(field, 0);
    shift = next;
    select();
  }

  // Phần đang chọn: tự vẽ, vì nền chọn của ô nhập không biết chỗ các viên
  const marks = [];
  function select() {
    const [a, b] = [field.selectionStart, field.selectionEnd];
    const lines = new Map();
    if (a !== b && document.activeElement === field) {
      for (let n = a; n < b; n++) {
        const l = edge(lit, n, 'left'), r = edge(lit, n, 'right');
        if (!l || !r || l.line !== r.line) continue;
        const was = lines.get(l.line);
        lines.set(l.line, was ? [Math.min(was[0], l.x), Math.max(was[1], r.x)] : [l.x, r.x]);
      }
    }
    const rows = [...lines];
    while (marks.length > rows.length) marks.pop().remove();
    rows.forEach(([line, [x, end]], i) => {
      const el = marks[i] || (marks[i] = pills.appendChild(Object.assign(document.createElement('i'), { className: 'qc-sel' })));
      Object.assign(el.style, { left: `${x}px`, top: `${line * LINE + 5}px`, width: `${end - x}px` });
    });
  }

  // Các viên phải hiện, theo dòng: một viên dài xuống dòng thì mỗi dòng một mảnh
  function wanted() {
    const list = new Map();
    for (const part of lit.querySelectorAll('[data-pill]')) {
      const word = part.closest('.qc-w');
      const base = word.getBoundingClientRect();
      for (const r of part.getClientRects()) {
        const x = r.left - base.left + word.offsetLeft, end = r.right - base.left + word.offsetLeft;
        const line = Math.max(0, Math.floor(((r.top + r.bottom) / 2 - base.top + word.offsetTop) / LINE));
        const key = `${part.dataset.pill}:${line}`;
        const was = list.get(key);
        list.set(key, { x: Math.min(was?.x ?? x, x), end: Math.max(was?.end ?? end, end), line, cls: part.dataset.tone || '' });
      }
    }
    return list;
  }

  const api = {
    align: () => align(),
    // Ngón tay vừa đặt xuống (x, y): chữ dưới ngón tay của ô nhập phải là chữ nhìn thấy, để giữ lâu thì máy chọn đúng chữ đó
    under: (x, y) => { const n = api.indexAt(x, y); if (n !== null && field.selectionStart === field.selectionEnd) align(false, n); },
    // Vẽ lại sau mỗi lần chữ đổi
    draw() {
      if (!measurable()) return;
      const words = [...lit.querySelectorAll('.qc-w')];
      const list = wanted();
      const nowLit = [...lit.querySelectorAll('[data-pill]')].map(p => `${p.closest('.qc-w').dataset.id}`).join();
      const changed = drawn && nowLit !== wasLit && !still();
      wasLit = nowLit;
      const seen = new Set();
      let near = 0; // chữ mới gõ ra đi cùng chữ đứng trước nó
      glided = new Map();
      for (const el of words) {
        const { id } = el.dataset;
        // Chỗ của chữ, không phải của ô bao: viên nhường chỗ ở bên trong ô
        const at = { x: el.offsetLeft + (el.firstElementChild?.classList.contains('first') ? ROOM : 0), y: el.offsetTop };
        const was = old.get(id);
        if (changed && was) {
          if (was.y !== at.y) { move(el, 0); el.animate?.({ opacity: [0, 1] }, { duration: 180 }); } // xuống / lên dòng: mờ dần vào, không bay chéo
          else { const dx = was.x + shiftOf(el).x - at.x; glided.set(id, dx); move(el, dx); }
        } else if (changed && near) { glided.set(id, near); move(el, near); }
        near = glided.get(id) || 0;
        old.set(id, at);
        seen.add(id);
      }
      for (const id of old.keys()) if (!seen.has(id)) old.delete(id);

      for (const [key, p] of list) {
        const box = { x: p.x - ROOM, y: p.line * LINE, w: p.end - p.x + 2 * ROOM };
        const was = shown.get(key);
        const el = was?.el || pills.appendChild(document.createElement('i'));
        el.className = `qc-pill ${p.cls}`;
        const dx = was && changed ? was.x + shiftOf(el).x - box.x : 0;
        Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px` });
        shown.set(key, { el, ...box });
        if (was) { if (changed) move(el, dx); continue; }
        if (!changed || !el.animate) continue;
        move(el, glided.get(key.split('.')[0]) || 0); // viên mới đi cùng chữ của nó
        const k = Math.max(0.3, (box.w - 10) / box.w);
        el.animate({ transform: [`scale(${k}, .72)`, 'none'] }, { duration: MOVE, easing: SOFT });
        el.animate({ opacity: [0, 1] }, { duration: 140, easing: 'ease-out' });
      }
      for (const [key, { el, w }] of shown) {
        if (list.has(key)) continue;
        shown.delete(key);
        if (!changed || !el.animate) { el.remove(); continue; }
        el.animate({ transform: ['none', `scale(${Math.max(0.3, (w - 10) / w)}, .8)`] }, { duration: 200, easing: 'ease-out', fill: 'forwards' });
        const gone = el.animate({ opacity: [1, 0] }, { duration: 170, easing: 'ease-out', fill: 'forwards' });
        gone.onfinish = () => el.remove();
      }
      drawn = true;
      align(changed);
    },
    // Chạm vào điểm (x, y) trên màn → con trỏ trước chữ thứ mấy; null = không đo được
    indexAt(x, y) {
      if (!measurable()) return null;
      const r = lit.getBoundingClientRect(), text = field.value;
      const spots = Array.from({ length: text.length + 1 }, (_, n) => spot(lit, text, n));
      return nearest(spots, x - r.left, Math.floor((y - r.top) / LINE));
    }
  };
  return api;
}
