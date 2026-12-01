// Vòng tiến độ quanh ảnh nhân viên (Figma Staff avatar · Ring): hình vuông bo góc, nét 2, đường giữa nét cách mép 1,
// bắt đầu ở giữa cạnh trên, chạy theo chiều kim đồng hồ. ringEnd(p) = điểm cuối khi đã chạy p (0…1) theo độ dài cạnh,
// kèm góc từ tâm (độ, 0 = thẳng lên) để mặt nạ conic-gradient cắt đúng tại điểm đó.
// size = cạnh hộp, radius = bo của đường giữa nét. Mặc định 28 / 9; Home dùng 24 / 7 (vòng nằm trên viền nền của ảnh, chủ chốt 1/12).
const memo = new Map();

function segmentsFor(size, R) {
  const key = `${size}/${R}`;
  if (memo.has(key)) return memo.get(key);
  const C = size / 2, LO = 1, HI = size - 1, ARC = (Math.PI / 2) * R;
  // Mỗi đoạn: [độ dài, (t: 0…1) → [x, y]]
  const line = (x0, y0, x1, y1) => [Math.hypot(x1 - x0, y1 - y0), t => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]];
  const arc = (cx, cy, from) => [ARC, t => { const a = from + (Math.PI / 2) * t; return [cx + R * Math.sin(a), cy - R * Math.cos(a)]; }];
  const segments = [
    line(C, LO, HI - R, LO),
    arc(HI - R, LO + R, 0),
    line(HI, LO + R, HI, HI - R),
    arc(HI - R, HI - R, Math.PI / 2),
    line(HI - R, HI, LO + R, HI),
    arc(LO + R, HI - R, Math.PI),
    line(LO, HI - R, LO, LO + R),
    arc(LO + R, LO + R, (3 * Math.PI) / 2),
    line(LO + R, LO, C, LO)
  ];
  const geo = { C, LO, segments, total: segments.reduce((sum, [len]) => sum + len, 0) };
  memo.set(key, geo);
  return geo;
}

export function ringEnd(progress, { size = 28, radius = 9 } = {}) {
  const { C, LO, segments, total } = segmentsFor(size, radius);
  const p = Math.min(1, Math.max(0, Number(progress) || 0));
  let left = p * total;
  let point = [C, LO];
  for (const [len, at] of segments) {
    if (left <= len) { point = at(len ? left / len : 0); break; }
    left -= len;
  }
  const [x, y] = point;
  if (p >= 1) return { x, y, deg: 360 };
  const deg = (Math.atan2(x - C, C - y) * 180) / Math.PI;
  return { x, y, deg: deg < 0 ? deg + 360 : deg };
}
