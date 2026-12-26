// Khung chờ ↔ danh sách thật ở Home: vạch xám mờ đi, dòng thật hiện tại chỗ, từng dòng từ trên xuống; các mục bên dưới
// trượt tới chỗ mới chứ không nhảy. snapshot() chạy ngay trước khi React sửa DOM (BeforeChange), các hàm còn lại chạy ngay sau.
import { FULL, barDelay, pulseDelay, rowDelays } from './homeLoading';

const EASE = 'cubic-bezier(.3, .75, .1, 1)';
const MOVE_MS = 500;
const MOVE_ID = 'ph-move'; // cùng tên với listMotion.js: check-in chen ngang thì trượt tiếp từ chỗ đang đứng

const OLD_MS = 120;
let oldGoneAt = 0; // lúc các dòng của ngày / chi nhánh cũ mờ hết

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const sections = root => [...root.querySelectorAll('.ph-sec')];

// Bản sao các dòng đang hiện, để mờ đi trong lớp phủ sau khi React đã bỏ chúng. Dòng đang mờ dần vào dở thì giữ đúng độ mờ lúc đó
function copyOld(root, rect) {
  const blocks = [...root.querySelectorAll('.ph-upcoming:not(.ph-bars), .ph-card, .ph-sec:not([data-m="sec:staff"]), [data-m="sec:staff"] .ph-secbody')]
    .filter(el => !el.querySelector('.ph-bars'));
  return blocks.map(el => {
    const copy = el.cloneNode(true);
    const [now, then] = [el, copy].map(x => [x, ...x.querySelectorAll('*')]);
    now.forEach((x, i) => {
      ['data-m', 'data-booking-ids'].forEach(a => then[i].removeAttribute(a));
      if (x.getAnimations?.().length) then[i].style.opacity = getComputedStyle(x).opacity;
    });
    return { copy, staff: el.classList.contains('ph-secbody'), rect: rect(el) };
  }).filter(o => o.rect.height);
}

// Lúc dòng chứa el bắt đầu hiện (0 = đang hiện sẵn)
const showAt = new WeakMap();
export function shownAt(el) {
  let at = 0;
  for (let x = el; x; x = x.parentElement) at = Math.max(at, showAt.get(x) || 0);
  return at;
}

export function snapshot(root, fx) {
  if (!root || !fx || !root.animate || reduced()) return null;
  const o = fx.getBoundingClientRect();
  const rect = el => { const r = el.getBoundingClientRect(); return { top: r.top - o.top, left: r.left - o.left, width: r.width, height: r.height }; };
  return {
    old: copyOld(root, rect),
    secs: new Map(sections(root).map(el => [el.dataset.m, rect(el).top])),
    bars: [...root.querySelectorAll('.ph-bars')].flatMap(box => {
      const seen = Number(getComputedStyle(box).opacity || 1);
      return [...box.querySelectorAll('.ph-sk, .ph-divider')].map(el => ({ el, seen, staff: box.classList.contains('staff'), rect: rect(el) }));
    }).filter(b => b.rect.height) // mục đang thu gọn thì bỏ qua
  };
}

// Chỗ cuối cùng của từng mục (chưa tính hiệu ứng trượt) và khoảng nó phải đi từ chỗ cũ
function settle(root, fx, was) {
  const list = sections(root);
  list.forEach(el => el.getAnimations?.().forEach(a => { if (a.id === MOVE_ID) a.cancel(); }));
  const y = fx.getBoundingClientRect().top;
  return list.map(el => {
    const top = el.getBoundingClientRect().top - y;
    return { el, top, dy: was.secs.has(el.dataset.m) ? was.secs.get(el.dataset.m) - top : 0 };
  });
}

const slide = secs => secs.forEach(({ el, dy }) => {
  if (Math.abs(dy) < 0.5) return;
  el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: EASE }).id = MOVE_ID;
});

// Danh sách → khung chờ (đổi ngày / chi nhánh): dòng cũ mờ đi nhanh trong lớp phủ (không bấm được), rồi mới tới vạch xám
export function toBars(root, fx, was) {
  fx?.replaceChildren();
  if (!was) return;
  const secs = settle(root, fx, was);
  const staffDy = secs.find(s => s.el.dataset.m === 'sec:staff')?.dy || 0;
  slide(secs);
  if (!was.old.length) return;
  oldGoneAt = performance.now() + OLD_MS;
  for (const { copy, staff, rect } of was.old) {
    const box = document.createElement('div');
    box.className = 'ph-old';
    box.inert = true;
    Object.assign(box.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    copy.style.margin = 0;
    box.append(copy);
    fx.append(box);
    if (staff && staffDy) box.animate([{ transform: 'none' }, { transform: `translateY(${-staffDy}px)` }], { duration: MOVE_MS, easing: EASE }); // đi theo mục "Nhân viên"
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OLD_MS, fill: 'forwards' });
    setTimeout(() => box.remove(), OLD_MS);
  }
}

// Khung chờ → danh sách thật. pace: FULL (mở app) hoặc QUICK (đổi ngày / chi nhánh)
export function toRows(root, fx, was, pace = FULL) {
  fx?.querySelectorAll('.ph-bars-gone').forEach(el => el.remove());
  if (!was) return;
  const secs = settle(root, fx, was);
  const y = fx.getBoundingClientRect().top;
  const items = [...root.querySelectorAll('.ph-bitem, .ph-card, .ph-sec, .ph-cust, .ph-prow, .ph-sep')]
    .filter(el => !(el.classList.contains('ph-sec') && was.secs.has(el.dataset.m)))
    .map(el => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height && rect.bottom > 0 && rect.top < window.innerHeight); // ngoài màn thì khỏi cần nhịp
  const staff = secs.find(s => s.el.dataset.m === 'sec:staff');
  const staffIn = staff?.el.querySelector('.ph-secin');
  const staffBody = (staffIn?.lastElementChild || staffIn)?.getBoundingClientRect(); // đáy dòng cuối, không tính đệm dưới của mục
  slide(secs);

  const now = performance.now();
  const wait = Math.max(0, oldGoneAt - now); // dữ liệu về quá nhanh: chờ dòng cũ mờ hết đã
  const delays = rowDelays(items.length, pace).map(d => Math.round(d + wait));
  items.forEach(({ el }, i) => {
    showAt.set(el, now + delays[i] + pace.lead);
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: pace.fade, delay: delays[i] + pace.lead, fill: 'backwards', easing: 'ease' });
  });

  // Dữ liệu về trước khi vạch xám kịp hiện (150ms) thì chỉ có các dòng mờ dần vào
  const bars = was.bars.filter(b => !b.el.isConnected && b.seen > 0.05);
  const rows = items.map(({ rect }, i) => ({ top: rect.top - y, delay: delays[i] }));
  const staffDy = staff?.dy || 0;
  // Vạch thừa khép lại theo chiều cao, cùng lúc mục bên dưới trượt lên; vạch trong "Nhân viên" đi theo mục đó
  fadeBars(fx, bars.filter(b => !b.staff), rows, secs[0]?.top ?? Infinity, 0, pace.bar);
  fadeBars(fx, bars.filter(b => b.staff), rows, staffBody ? staffBody.bottom - y + staffDy : Infinity, staffDy, pace.bar);
}

// Bản sao các vạch mờ dần trong lớp phủ. end: đáy của khung sau khi khép; dy: quãng mục chứa nó trượt
function fadeBars(fx, bars, rows, end, dy, fade) {
  if (!bars.length) return;
  const top = Math.min(...bars.map(b => b.rect.top));
  const height = Math.max(...bars.map(b => b.rect.top + b.rect.height)) - top;
  const box = document.createElement('div');
  box.className = `ph-bars-gone${bars[0].staff ? ' staff' : ''}`;
  box.style.top = `${top}px`;
  box.style.height = `${height}px`;
  box.style.setProperty('--pulse', `${pulseDelay()}ms`); // bản sao nhấp nháy tiếp đúng nhịp
  let last = 0;
  for (const { el, rect, seen } of bars) {
    const ghost = el.cloneNode(true);
    Object.assign(ghost.style, { position: 'absolute', margin: 0, boxSizing: 'border-box', left: `${rect.left}px`, top: `${rect.top - top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    box.append(ghost);
    const delay = barDelay(rect.top - dy, rows);
    last = Math.max(last, delay);
    ghost.animate([{ opacity: seen }, { opacity: 0 }], { duration: fade, delay, fill: 'both', easing: 'ease' });
  }
  fx.prepend(box);
  box.animate(
    [{ height: `${height}px`, transform: 'none' }, { height: `${Math.max(0, Math.min(height, end - top))}px`, transform: `translateY(${-dy}px)` }],
    { duration: MOVE_MS, easing: EASE, fill: 'forwards' }
  );
  setTimeout(() => box.remove(), Math.max(last + fade, MOVE_MS));
}
