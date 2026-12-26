// Chuyển động check-in ở Home (chủ chốt duyệt 25/12, bản q1): ô nét đứt thành một con mèo, nhìn tên khách, nhìn xuống,
// bay tới ảnh nhân viên / ô sao, thành dấu ✓ rồi thành ảnh. Phần thuần: thời gian (ms) → số để vẽ. Phần vẽ ở checkInFlight.js.
const clamp = x => Math.min(1, Math.max(0, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = x => (1 - Math.cos(Math.PI * x)) / 2;
const out = x => 1 - (1 - x) ** 3;
const spring = (t, r) => (t <= 0 ? 0 : 1 - Math.exp(-r * t / 1000) * (1 + r * t / 1000));

// 'row' = bay tới một dòng; 'header' = bay tới tiêu đề mục đang thu gọn; 'place' = thành ✓ tại chỗ (khách không hiện ở đâu).
// swap = lúc dòng khép lại và chỗ mới mở ra
const SKIP = 350; // 'place' bỏ đoạn bay
export const timeline = (mode = 'row') => (mode === 'place'
  ? { swap: 1090, toast: 1340, photo: 1130, end: 1720 - SKIP }
  : { swap: 480, toast: 1250, photo: 1480, end: 1720 });

export function catFrame(time, mode = 'row') {
  const place = mode === 'place';
  const t = place && time > 530 ? time + SKIP : time;
  const fly = place ? 0 : ease(seg(t, 490, 950));
  const v = Math.sin(Math.PI * fly);
  const grow = 0.93 + 0.07 * out(seg(t, 0, 240));
  const green = out(seg(t, 0, 170));
  const look = ease(seg(t, 250, 350));
  const down = ease(seg(t, 420, 530));
  const eye = spring(t - 110, 19) * (1 - ease(seg(t, 960, 1050)));
  const eyes = [7.8, 16.2].map(x => ({ cx: x + 1.9 * look * (1 - 0.75 * down), cy: 12.5 + 3.2 * down, rx: 1.6 * eye, ry: 2.1 * eye }));
  return {
    fly, green, eyes,
    sway: 4 * v, lift: place ? 0 : 2 * Math.sin(Math.PI * seg(t, 410, 570)), shadow: v,
    scaleX: grow * (1 - 0.03 * v), scaleY: v < 1e-9 ? grow : grow * (1 + 0.05 * v),
    ears: spring(t - 60, 17) * (1 - ease(seg(t, 880, 1140))),
    check: ease(seg(t, 1010, 1240)),
    opacity: green * (1 - ease(seg(t, 1480, 1700)))
  };
}

// Mèo đang ở đâu: từ ô nét đứt tới đúng chỗ của khách, kể cả khi chỗ đó nằm dưới thanh nổi hay ngoài màn (chủ chốt 26/12)
export const catAt = (from, to, f) => [
  from[0] + (to[0] - from[0]) * f.fly + f.sway,
  from[1] + (to[1] - from[1]) * f.fly - f.lift
];

// Lúc từng khách hiện ra (ms từ đầu): khách đầu khi mèo sắp đáp, rồi +200, +340, mỗi khách thêm +140, gói trong 700
export function revealDelays(count) {
  const raw = Array.from({ length: count }, (_, i) => (i ? 60 + 140 * i : 0));
  const last = raw[count - 1] || 0;
  const k = last > 700 ? 700 / last : 1;
  return raw.map(d => 880 + Math.round(d * k));
}

// Hình bo góc (h = 0) mọc thành đầu mèo có tai (h = 1), khung 24×24; dy = dời xuống
const BOX = [[0, 8], [0, 5.5], [0.9, 3.6], [2.1, 2.5], [2.3, 2.3], [2.6, 2.1], [4.1, 0.7], [6, 0], [8, 0]];
const CAT = [[0, 9], [0, 5], [0.3, -1.6], [1.1, -4.6], [1.7, -6.7], [3.5, -5.5], [5.4, -4.2], [7.6, -1.4], [10, 0.2]];
export function silhouette(h, dy = 0) {
  const L = BOX.map((p, i) => [p[0] + (CAT[i][0] - p[0]) * h, p[1] + (CAT[i][1] - p[1]) * h + dy]);
  const R = L.map(([x, y]) => [24 - x, y]);
  const s = ([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  return `M${s(L[0])} C${s(L[1])} ${s(L[2])} ${s(L[3])} Q${s(L[4])} ${s(L[5])} C${s(L[6])} ${s(L[7])} ${s(L[8])}`
    + ` L${s(R[8])} C${s(R[7])} ${s(R[6])} ${s(R[5])} Q${s(R[4])} ${s(R[3])} C${s(R[2])} ${s(R[1])} ${s(R[0])}`
    + ` L24 ${16 + dy} Q24 ${24 + dy} 16 ${24 + dy} L8 ${24 + dy} Q0 ${24 + dy} 0 ${16 + dy} Z`;
}
