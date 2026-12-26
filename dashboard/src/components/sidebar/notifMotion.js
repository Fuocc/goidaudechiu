// Chuyển động của màn Thông báo (#57). Mọi con số lấy nguyên từ bản vuốt thử chủ chốt đã duyệt 25/12 (page-v7): không tự chỉnh.
// Các hàm lò xo trả về mảng vị trí (px), mỗi phần tử một khung hình 1/60 giây.

export const EXIT = { ms: 220, listStartsAt: 0.7, easing: 'cubic-bezier(.35,0,.25,1)', fastEasing: 'cubic-bezier(.25,.5,.5,1)' };
export const SWIPE = { part: 0.32, flick: 0.45, flickMin: 28, against: 0.3, slop: 6, edge: 20 };

// Lò xo có vận tốc đầu v (px/s); past = số px tối đa vượt qua đích
export function spring(x0, v, past, w) {
  const L = Math.log(Math.min(0.5, Math.max(0.002, past / Math.max(1, Math.abs(x0)))));
  const z = -L / Math.hypot(Math.PI, L);
  const d = w * Math.sqrt(1 - z * z);
  const B = (v + z * w * x0) / d;
  const near = Math.min(0.2, Math.abs(x0) * 0.01); // lò xo nhỏ (cỡ hình) phải chạy tới sát đích
  const o = [];
  for (let t = 0; t < 1.2; t += 1 / 60) {
    const p = Math.exp(-z * w * t) * (x0 * Math.cos(d * t) + B * Math.sin(d * t));
    o.push(p);
    if (t > 0.2 && Math.abs(p) < near && Math.abs(o[o.length - 2]) < near) break;
  }
  o.push(0);
  return o;
}

// Danh sách trượt lên / xuống: tắt dần tới hạn (không nảy), nhận vị trí y và vận tốc v (px/s) đang có
const W = 20;
export const glideAt = (y, v, t) => (y + (v + W * y) * t) * Math.exp(-W * t);
export const glideSpeed = (y, v, t) => (v - W * (v + W * y) * t) * Math.exp(-W * t);
export function glide(y, v = 0) {
  const o = [];
  for (let t = 0; t < 0.8; t += 1 / 60) {
    const p = glideAt(y, v, t);
    o.push(p);
    if (t > 0.1 && Math.abs(p) < 0.25) break;
  }
  o.push(0);
  return o;
}

export const bounce = d => Math.min(10, 4 + 0.04 * Math.abs(d));

// Phần (0-1) của đường lò xo o mà thẻ chạm 0 lần đầu: lúc đó tắt màu phía sau
export function zeroStop(o, from) {
  let i = o.findIndex((p, j) => j && p * from <= 0);
  if (i < 1) i = o.length - 1;
  return Math.max(0, Math.min(1, (i - 1 + o[i - 1] / (o[i - 1] - o[i] || 1)) / (o.length - 1)));
}

// Biểu tượng sau thẻ: lớn dần theo ngón tay (.7 tới .9), qua mốc thì nảy tới 1 (đỉnh gần 1.05), lùi lại thì về .9
export const iconScale = (dist, w) => 0.7 + 0.2 * Math.min(1, dist / (w * SWIPE.part));
export function iconPop(from, past) {
  const to = past ? 1 : 0.9;
  const part = past ? Math.min(0.42, 0.05 / Math.max(0.01, Math.abs(to - from))) : 0.004; // phần quãng đường được vượt qua đích
  return spring(to - from, 0, part, past ? 20 : 26).map(p => to - p);
}

// null = chưa đủ 6px để biết; 'scroll' = để trang tự cuộn (hoặc cử chỉ quay lại ở mép trái)
export function swipeAxis({ dx, dy, startX }) {
  if (Math.hypot(dx, dy) < SWIPE.slop) return null;
  return startX < SWIPE.edge || Math.abs(dy) > Math.abs(dx) ? 'scroll' : 'x';
}

// Chạm vào thẻ đang bay: chỉ tính là vuốt khi ngón tay đã đi ít nhất 6px về đúng phía thẻ đang lệch
export const isCaught = (wasMoving, fingerDx, x) => !!wasMoving && !(Math.abs(fingerDx) >= SWIPE.slop && fingerDx * x > 0);

// x: thẻ lệch bao nhiêu px, v: tốc độ px/ms lúc nhấc tay, w: bề ngang thẻ
export function swipeResult({ x, v, w, caught, cancelled }) {
  if (cancelled || caught || (v * x < 0 && Math.abs(v) > SWIPE.against)) return null;
  const far = Math.abs(x) > w * SWIPE.part;
  const flick = v * x > 0 && Math.abs(v) > SWIPE.flick && Math.abs(x) > SWIPE.flickMin;
  if (!far && !flick) return null;
  return x < 0 ? 'delete' : 'flag';
}

export const isFastExit = v => v < -0.5;
export const exitMs = (from, v, far) => (isFastExit(v) ? Math.max(130, Math.min(240, (2 * (far + from)) / -v)) : EXIT.ms);
