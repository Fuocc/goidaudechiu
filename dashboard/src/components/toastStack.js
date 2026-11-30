// Xếp chồng thông báo B2 (giống thông báo iOS): mới nhất nằm trên, cũ hơn lùi ra sau thành lớp mỏng.
// Mỗi cái vẫn tự hết giờ riêng; vuốt cái trên cùng đi thì cái kế tiếp lên trên.

// list: các thông báo theo thứ tự cũ → mới, { gone } = đang biến mất (vuốt đi hoặc hết giờ).
// Trả về độ sâu từng cái: 0 là cái nằm trên, 1, 2… lùi dần; cái đang biến mất là null (giữ nguyên chỗ cũ).
export function stackDepths(list) {
  let depth = 0;
  const out = new Array(list.length).fill(null);
  for (let i = list.length - 1; i >= 0; i--) {
    if (!list[i].gone) out[i] = depth++;
  }
  return out;
}

// Gắn độ sâu vào DOM: data-depth + --d cho CSS (utils.css), và --b2-h = chiều cao cái trên cùng
// để các lớp phía sau cao bằng nó (chỉ lòi ra mép dưới).
const isGone = el => el.classList.contains('b2-exit') || el.dataset.b2Gone === '1';
export function restack(container) {
  if (!container) return;
  const els = [...container.children].filter(el => el.classList.contains('b2-toast'));
  const depths = stackDepths(els.map(el => ({ gone: isGone(el) })));
  els.forEach((el, i) => {
    if (depths[i] === null) return;
    el.dataset.depth = String(depths[i]);
    el.style.setProperty('--d', String(depths[i]));
    if (depths[i] === 0) container.style.setProperty('--b2-h', `${el.offsetHeight}px`);
  });
}

// Theo dõi khung thông báo: thêm / bớt / bắt đầu biến mất thì xếp lại
const watched = new WeakSet();
export function watchStack(container) {
  if (!container || watched.has(container) || typeof MutationObserver === 'undefined') return;
  watched.add(container);
  new MutationObserver(() => restack(container))
    .observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-b2-gone'] });
}
