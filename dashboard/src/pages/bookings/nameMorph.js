// Chuyển động khi chọn được khách theo số điện thoại trong Chỉnh lịch (hình mẫu của pm 27/12):
// mấy số bay từ ô tên xuống số điện thoại ở dòng khách, tên khép lại, chữ khác ("c" → "Chị") cuộn lên.
// Chỉ là hình vẽ đè lên trong chưa tới 1 giây: chữ thật trong ô và việc lưu không phụ thuộc vào nó. Đổi số ở đây là đổi cảm giác.
import { ROOM } from '../home/titleGlide.js';

const APP = 'cubic-bezier(.3,.75,.1,1)', GO = 'cubic-bezier(.45,0,.25,1)';
const LAND_GAP = 4; // nền của mấy số đang bay cách số điện thoại (px)
const FLY = 620, CLOSE = { delay: 170, duration: 560 }, SWAP = { delay: 190, duration: 460 };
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

// Vẽ chữ của ô tên đúng chỗ, mỗi chữ một mảnh
function ghost(field, text) {
  const box = document.createElement('span');
  box.className = 'eb-name-ghost';
  box.setAttribute('aria-hidden', 'true');
  const area = field.closest('.qc-name') || field; // Chỉnh lịch: ô nhập nằm trong khung của TitleField
  Object.assign(box.style, { left: `${area.offsetLeft}px`, top: `${area.offsetTop}px`, width: `${area.offsetWidth}px` });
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
  const digits = words.filter(w => w.start >= spot.start && w.end <= spot.end);
  const spotted = digits[0] && seen.length === words.length ? seen[words.indexOf(digits[0])].firstElementChild : digits[0]?.el;
  const from = spotted?.getBoundingClientRect();
  box.remove();
  return { words: words.filter(w => !digits.includes(w) && /[\p{L}\d]/u.test(w.text)), from, digits: text.slice(spot.start, spot.end) };
}

/** Tên mới đã vào ô: chạy. target = chỗ của mấy số trong dòng khách. Trả hàm dừng ngay (chạm vào ô là dừng) */
export function runName(field, name, snap, target) {
  const { box, words } = ghost(field, name), fly = document.createElement('span');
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
  const to = target?.getBoundingClientRect();
  if (snap.from && to) {
    fly.className = 'eb-fly';
    fly.textContent = snap.digits;
    fly.setAttribute('aria-hidden', 'true');
    Object.assign(fly.style, { left: `${snap.from.left}px`, top: `${snap.from.top}px` });
    field.closest('.eb').append(fly);
    const k = to.height / snap.from.height;
    // Dừng và tan ngay phía trên số điện thoại, không đè lên số nào (chủ 28/12): mấy số ở dòng khách đã sáng sẵn, tới lúc đó thì nhún một cái
    const land = `translate(${to.left - snap.from.left}px, ${to.top - to.height - LAND_GAP - snap.from.top}px) scale(${k})`;
    fly.animate([{ transform: 'none', opacity: 1, easing: GO }, { transform: land, opacity: 1, offset: 0.7 }, { transform: land, opacity: 0, offset: 0.84 }, { transform: land, opacity: 0 }], { duration: FLY + 120, fill: 'both' });
  }
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    field.removeEventListener('focus', stop);
    field.closest('.eb-name')?.classList.remove('ghosted');
    box.remove();
    fly.remove();
  };
  field.addEventListener('focus', stop);
  timer = setTimeout(stop, 800);
  return stop;
}
