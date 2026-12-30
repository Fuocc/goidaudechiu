// Chuyển động của dòng tên trong Chỉnh lịch sau Enter (hình mẫu của pm, chủ chọn 30/12): mã và mấy số mờ dần ngay tại chỗ, tên khép lại,
// chữ khác ("c" → "Chị") cuộn lên. Màu chạy qua các dòng bên dưới là Sweep.jsx.
// Chỉ là hình vẽ đè lên trong chưa tới 1 giây: chữ thật trong ô và việc lưu không phụ thuộc vào nó. Đổi số ở đây là đổi cảm giác.
import { ROOM } from '../home/titleGlide.js';

const APP = 'cubic-bezier(.3,.75,.1,1)';
const LEAVE = 520, NEXT = 80; // một mã mờ đi trong bao lâu, mã sau trễ hơn mã trước bao nhiêu
const CLOSE = { delay: 170, duration: 560 }, SWAP = { delay: 190, duration: 460 };
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Chữ ghép với chữ: cùng chữ, theo thứ tự → { stay: [[cũ, mới]], gone: [cũ], fresh: [mới] }. Hàm thuần
export function pairWords(before, after) {
  const stay = [], gone = [];
  let from = 0;
  before.forEach((word, i) => {
    const at = after.findIndex((x, k) => k >= from && x.toLocaleLowerCase('vi') === word.toLocaleLowerCase('vi'));
    if (at < 0) { gone.push(i); return; }
    stay.push([i, at]);
    from = at + 1;
  });
  return { stay, gone, fresh: after.map((_, k) => k).filter(k => !stay.some(s => s[1] === k)) };
}

const bare = w => w.toLocaleLowerCase('vi').replace(/^[\s.,;+()\-–—/&]+|[\s.,;+()\-–—/&]+$/g, '');
// Dòng vừa gõ (text) còn lại rest: những đoạn rời dòng, mỗi mã một đoạn. lit: chữ sáng của dòng. Mã gõ dính tên ("Anh2ng") thì chỉ phần mã rời đi. Hàm thuần
export function leaving(text, rest, lit = []) {
  const words = [...text.matchAll(/\S+/g)].map(m => ({ start: m.index, end: m.index + m[0].length, text: bare(m[0]) }));
  const { gone } = pairWords(words.map(w => w.text), (rest.match(/\S+/g) || []).map(bare));
  const out = [];
  gone.map(i => words[i]).filter(w => w.text).forEach((w) => {
    const own = lit.filter(l => l.start < w.end && l.end > w.start);
    for (const s of own.length ? own : [w]) if (!out.some(o => o.start === s.start)) out.push({ start: s.start, end: s.end });
  });
  return out;
}

/** Ngay trước khi chữ đổi: giữ hình của mấy đoạn sắp rời ô (cả nền sáng) và cho mờ dần tại chỗ. Trả hàm dừng ngay; chạm vào ô cũng dừng */
export function fadeOut(field, spans) {
  const area = field?.closest('.qc-name'), host = field?.closest('.eb-details');
  if (!area || !host || !spans.length || calm() || !field.animate) return () => {};
  const real = { under: area.querySelector('.qc-under'), pills: area.querySelector('.qc-pills') };
  const box = document.createElement('div'), under = real.under.cloneNode(true), pills = real.pills.cloneNode(true);
  box.className = 'qc-grow qc-name eb-gone';
  box.setAttribute('aria-hidden', 'true');
  const a = area.getBoundingClientRect(), h = host.getBoundingClientRect();
  Object.assign(box.style, { left: `${a.left - h.left}px`, top: `${a.top - h.top}px`, width: `${a.width}px` });
  box.append(pills, under);
  const leaves = root => [...root.children].flatMap(w => (w.classList.contains('qc-w') ? [...w.children] : [w]));
  const seen = leaves(real.under), groups = spans.map(() => []), spots = [];
  let at = 0;
  leaves(under).forEach((el, i) => {
    const start = at, end = at += el.textContent.length, k = spans.findIndex(s => start < s.end && end > s.start);
    if (k < 0) { el.style.visibility = 'hidden'; return; }
    groups[k].push(el);
    if (seen[i].parentElement.classList.contains('qc-w')) el.parentElement.style.transform = getComputedStyle(seen[i].parentElement).transform; // còn đang trượt: lấy đúng chỗ đang thấy
    spots.push(...[...seen[i].getClientRects()].map(r => ({ k, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 })));
  });
  const shown = [...real.pills.children];
  [...pills.children].forEach((el, i) => {
    const r = shown[i].getBoundingClientRect(), mine = el.classList.contains('qc-pill') && spots.find(s => s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom);
    if (mine) { el.style.transform = getComputedStyle(shown[i]).transform; groups[mine.k].push(el); } else el.remove();
  });
  const stop = () => { field.removeEventListener('focus', stop); box.remove(); };
  field.addEventListener('focus', stop);
  host.append(box);
  let last;
  groups.forEach((els, k) => els.forEach((el) => { last = el.animate({ opacity: [1, 0] }, { duration: LEAVE, delay: k * NEXT, easing: 'ease-in-out', fill: 'both' }); }));
  if (last) last.onfinish = stop; else stop();
  return stop;
}

// Vẽ chữ của ô tên đúng chỗ, mỗi chữ một mảnh
function ghost(field, text) {
  const box = document.createElement('span');
  box.className = 'eb-name-ghost';
  box.setAttribute('aria-hidden', 'true');
  const area = field.closest('.qc-name') || field; // Chỉnh lịch: ô nhập nằm trong khung của TitleField
  // Đo thật, không dùng offsetTop: đệm trên 4.5px bị làm tròn thì chữ thấp hơn 0.5px trong lúc tên khép lại
  const a = area.getBoundingClientRect(), h = field.closest('.eb-name').getBoundingClientRect();
  Object.assign(box.style, { left: `${a.left - h.left}px`, top: `${a.top - h.top}px`, width: `${a.width}px` });
  const words = [];
  for (const part of text.match(/\s+|\S+/g) || []) {
    if (!part.trim()) { box.append(part); continue; }
    const el = document.createElement('span');
    el.textContent = part;
    words.push({ el, start: text.indexOf(part, words.at(-1)?.end || 0), get end() { return this.start + part.length; }, text: part });
    box.append(el);
  }
  field.closest('.eb-name').append(box);
  words.forEach((w) => { const r = w.el.getBoundingClientRect(); w.x = r.left; w.y = r.top; });
  return { box, words };
}

/** Chụp ô tên ngay trước khi tên đổi. spot = { start, end } chỗ của mấy số. Không chạy hiệu ứng thì trả null */
export function snapName(field, text, spot) {
  if (!field || calm() || !field.animate) return null;
  const { box, words } = ghost(field, text);
  // TitleField: mấy số đang sáng rộng thêm mỗi bên nên chữ phía sau lệch đi: lấy đúng chỗ đang thấy
  const seen = [...(field.closest('.qc-name')?.querySelectorAll('.qc-w') || [])];
  if (seen.length === words.length) words.forEach((w, i) => { const r = seen[i].getBoundingClientRect(); w.x = r.left + (seen[i].firstElementChild?.classList.contains('first') ? ROOM : 0); w.y = r.top; });
  box.remove();
  return { words: words.filter(w => !(w.start >= spot.start && w.end <= spot.end) && /[\p{L}\d]/u.test(w.text)) };
}

/** Tên mới đã vào ô: chạy. Trả hàm dừng ngay (chạm vào ô là dừng) */
export function runName(field, name, snap) {
  const { box, words } = ghost(field, name);
  const { stay, gone, fresh } = pairWords(snap.words.map(w => w.text), words.map(w => w.text));
  const opt = o => ({ easing: APP, fill: 'both', ...o });
  const move = (el, x, y) => [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }];
  field.closest('.eb-name').classList.add('ghosted');
  stay.forEach(([i, k]) => words[k].el.animate(move(words[k].el, snap.words[i].x - words[k].x, snap.words[i].y - words[k].y), opt(CLOSE)));
  fresh.forEach(k => words[k].el.animate([{ transform: 'translateY(22px)', opacity: 0 }, { transform: 'none', opacity: 1 }], opt(SWAP)));
  const base = box.getBoundingClientRect();
  gone.forEach((i) => {
    const el = document.createElement('span');
    el.className = 'eb-name-old';
    el.textContent = snap.words[i].text;
    Object.assign(el.style, { left: `${snap.words[i].x - base.left}px`, top: `${snap.words[i].y - base.top}px` });
    box.append(el);
    el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-22px)', opacity: 0 }], opt({ ...SWAP, duration: 300 }));
  });
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    field.removeEventListener('focus', stop);
    field.closest('.eb-name')?.classList.remove('ghosted');
    box.remove();
  };
  field.addEventListener('focus', stop);
  timer = setTimeout(stop, 800);
  return stop;
}
