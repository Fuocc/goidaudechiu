// Kéo xuống để tải lại (chủ 27/12): phần tính toán, không đụng trang. Phần gắn vào màn hình ở hooks/usePullRefresh.js.

export const PULL = {
  max: 150,      // không bao giờ kéo xuống quá chừng này (px)
  give: 0.7,     // càng nhỏ càng nặng tay
  trigger: 56,   // buông tay từ đây trở đi thì tải lại; chưa tới thì chỉ nảy về
  slop: 6,       // ngón tay đi chừng này mới tính là kéo
  near: 64       // trang mới cuộn xuống chừng này thì vẫn coi như ở đầu trang: kéo một mạch là vừa cuộn về vừa tải lại (thanh địa chỉ của Chrome cao 56)
};

// Ngón tay đi dy px → màn đi bao nhiêu: ghì dần, không quá max. pullBack là chiều ngược lại, để bắt lại giữa chừng không giật
export const pullTo = dy => (dy <= 0 ? 0 : PULL.max * (1 - 1 / (1 + (dy * PULL.give) / PULL.max)));
export const pullBack = y => (y <= 0 ? 0 : (PULL.max / PULL.give) * (1 / (1 - Math.min(y, PULL.max * 0.99) / PULL.max) - 1));

// null = chưa rõ, 'pull' = kéo xuống, 'no' = cuộn lên hoặc vuốt ngang → để màn lo như thường.
// Kéo chậm vẫn là kéo; chạm giữ thì màn tự mở khay và tắt kéo
export function pullAxis({ dx, dy }) {
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  if (dy <= 0 || Math.abs(dx) > dy) return 'no';
  return 'pull';
}

// Bắt đầu kéo khi trang đang cuộn xuống `from`: phần đầu của cú kéo cuộn trang về, phần còn lại mới kéo màn xuống
export const pullSplit = (from, dy) => ({ scroll: Math.max(0, from - dy), pull: Math.max(0, dy - from) });

// Đầu trang đứng yên khi cuộn (Home): trang đã cuộn lên bao nhiêu thì đầu trang bớt hạ xuống bấy nhiêu, y như thân.
// Hạ nguyên y mà trang đang cuộn (vuốt lên lúc màn còn nảy về) thì thân ló ra phía trên đầu trang (chủ 29/12)
export const pullHead = (y, scrolled) => Math.max(0, y - Math.max(0, scrolled));

// Hình tròn trong khoảng trống: rõ dần và quay theo ngón tay, đủ xa thì hiện hẳn
export function pullIcon(y) {
  const k = Math.min(1, Math.max(0, (y - 14) / (PULL.trigger - 14)));
  return { opacity: k, scale: 0.6 + 0.4 * k, turn: Math.round(y * 3.2), ready: y >= PULL.trigger };
}
