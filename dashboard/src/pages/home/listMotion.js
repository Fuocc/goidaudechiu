// Danh sách Home tự trượt tới chỗ mới khi có dòng rời đi / hiện ra (check-in, hoàn tác), không nhảy.
// Mỗi phần có data-m (khóa cố định). Đo chỗ cũ, để React vẽ ra kết quả, rồi trượt từ chỗ cũ sang chỗ mới.
// Dùng Web Animations nên không để lại style nào trên phần tử của React.
const EASE = 'cubic-bezier(.3, .75, .1, 1)';
const MOVE_MS = 450;
const FADE_MS = 250;
// Dòng rời đi mờ gần hết rồi các dòng khác mới trượt vào chỗ đó, chữ không chồng lên nhau
const LEAVE_MS = 120;
const LEAVE_LEAD = 70;
const MOVE_ID = 'ph-move';

const parts = root => [...root.querySelectorAll('[data-m]')];
const parentKey = el => el.parentElement?.closest('[data-m]')?.dataset.m;

function measure(root) {
  const map = new Map();
  for (const el of parts(root)) {
    const rect = el.getBoundingClientRect();
    if (rect.height) map.set(el.dataset.m, { el, rect, parent: parentKey(el) }); // phần đang thu gọn thì bỏ qua
  }
  return map;
}

// change(): đổi dữ liệu và để React vẽ xong ngay (flushSync). fx: lớp phủ để phần rời đi mờ dần trong đó.
// onGhost(el): sửa bản sao của phần rời đi trước khi hiện
export function moveList(root, fx, change, onGhost) {
  const before = measure(root);
  change();
  parts(root).forEach(el => el.getAnimations?.().forEach(a => { if (a.id === MOVE_ID) a.cancel(); }));
  const after = measure(root);
  const delta = key => (before.has(key) && after.has(key) ? before.get(key).rect.top - after.get(key).rect.top : 0);

  const leaving = [...before].filter(([key, { parent }]) => !after.has(key) && !(before.has(parent) && !after.has(parent)));
  const delay = leaving.length ? LEAVE_LEAD : 0;

  for (const [key, { el, parent }] of after) {
    if (before.has(key)) {
      const dy = delta(key) - delta(parent); // phần cha đã mang theo phần con
      if (Math.abs(dy) < 0.5) continue;
      const a = el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, delay, easing: EASE, fill: 'backwards' });
      a.id = MOVE_ID;
    } else if (before.has(parent) || !after.has(parent)) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, delay, fill: 'backwards' });
    }
  }

  const box = fx.getBoundingClientRect();
  for (const [, { el, rect }] of leaving) {
    const ghost = el.cloneNode(true);
    ghost.setAttribute('aria-hidden', 'true');
    [ghost, ...ghost.querySelectorAll('*')].forEach(n => ['data-m', 'data-booking-ids', 'tabindex', 'role'].forEach(a => n.removeAttribute(a)));
    Object.assign(ghost.style, {
      position: 'absolute', margin: 0, boxSizing: 'border-box',
      left: `${rect.left - box.left}px`, top: `${rect.top - box.top}px`, width: `${rect.width}px`, height: `${rect.height}px`
    });
    onGhost?.(ghost);
    fx.prepend(ghost); // dưới con mèo
    const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: 'ease-out', fill: 'forwards' });
    a.onfinish = () => ghost.remove();
    a.oncancel = () => ghost.remove();
  }
}
