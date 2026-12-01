// Trợ giúp chung cho kéo-thả bằng cách giữ (Chỉnh lịch, Lịch nhóm).

// Đang giữ / kéo: không cho chọn chữ trên cả trang (iOS hay bôi chọn chữ nằm dưới ngón tay khi giữ lâu)
export function setHolding(on) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('drag-holding', on);
  if (on) { try { window.getSelection()?.removeAllRanges(); } catch { /* không sao */ } }
}

// Tốc độ tự cuộn khi ngón tay đang kéo nằm gần mép trên / dưới vùng cuộn.
// Chỉ cuộn trong dải `edge` px sát mép; ở giữa màn thì đứng yên. Mép dưới là đỉnh thanh nút dưới cùng nếu nó đang hiện.
export const EDGE = 64;
export function edgeSpeed(y, top, bottom, edge = EDGE, max = 16) {
  if (bottom - top < edge * 2) return 0;
  const v = y < top + edge ? -(top + edge - y) / 4 : y > bottom - edge ? (y - (bottom - edge)) / 4 : 0;
  return Math.max(-max, Math.min(max, v));
}

export function scrollEdges(scroller) {
  const b = scroller.getBoundingClientRect();
  const bar = scroller.closest('.eb')?.querySelector('.eb-bar:not(.away)');
  return { top: b.top, bottom: bar ? Math.min(b.bottom, bar.getBoundingClientRect().top) : b.bottom };
}
