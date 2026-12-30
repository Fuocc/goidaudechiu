import { useLayoutEffect } from 'react';
import { normalize } from './serviceList.js';

const wordsOf = text => [...text.matchAll(/\S+/g)].map(m => ({ start: m.index, end: m.index + m[0].length, is: normalize(m[0]) }));

/**
 * Chữ trong ô tự đổi (gắn xong khách: "huynh 1245" → "Chị Huỳnh") thì con trỏ và phần đang chọn đi theo đúng chữ của nó.
 * Đang chọn cả dòng thì vẫn là cả dòng; con trỏ ở cuối thì vẫn ở cuối. Trả về [đầu, cuối].
 */
export function carryRange(old, next, a, b) {
  if (a !== b && old.slice(a, b).trim() === old.trim()) return [0, next.length];
  const rest = wordsOf(next), words = wordsOf(old);
  for (const w of words) { const i = rest.findIndex(x => x.is === w.is && x.end - x.start === w.end - w.start); if (i >= 0) w.to = rest.splice(0, i + 1)[i]; }
  const move = (p) => {
    const inside = words.find(w => w.to && p >= w.start && p <= w.end);
    if (inside) return inside.to.start + p - inside.start;
    const before = words.filter(w => w.to && w.end < p).at(-1); // chữ ở đó không còn (số, mã): đứng sau chữ còn lại gần nhất
    return before ? before.to.end : words.some(w => w.to) ? 0 : Math.min(p, next.length);
  };
  const end = b === old.length ? next.length : move(b);
  if (a === b) return a === 0 ? [0, 0] : [end, end];
  const from = move(a), to = move(b);
  return from < to ? [from, to] : [end, end]; // phần đang chọn không còn
}

/** Gọi trong lúc vẽ: đọc ô trước khi React thay chữ, rồi đặt lại con trỏ ngay sau đó. Chữ do người gõ thì ô đã có sẵn nên không đụng tới */
export function useNameCaret(ref, text) {
  const el = ref.current;
  const was = el && document.activeElement === el && el.value.replace(/\n/g, ' ') !== text
    ? { text: el.value, a: el.selectionStart, b: el.selectionEnd, way: el.selectionDirection } : null;
  useLayoutEffect(() => {
    if (was && document.activeElement === el && el.value === text) el.setSelectionRange(...carryRange(was.text, text, was.a, was.b), was.way);
  });
}
