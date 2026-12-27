// Lò xo cho khay kéo bằng tay: giữ đà của ngón tay, nảy nhẹ rồi đứng yên. Bước tính là hàm thuần (stepSpring).
// stiffness / damping: độ căng và độ hãm; tỉ lệ hãm ~0.85 nên chỉ nhún một lần rất nhẹ
export const SHEET = { stiffness: 320, damping: 30 };

export function stepSpring({ x, v }, to, dt, { stiffness, damping } = SHEET) {
  let s = { x, v };
  for (let left = dt; left > 0; left -= 1 / 240) { // bước nhỏ để máy chậm vẫn mượt, không văng
    const h = Math.min(left, 1 / 240);
    const nv = s.v + (-stiffness * (s.x - to) - damping * s.v) * h;
    s = { x: s.x + nv * h, v: nv };
  }
  return s;
}
export const settled = ({ x, v }, to) => Math.abs(x - to) < 0.3 && Math.abs(v) < 8;

// Cho CSS / Web Animations: cùng lò xo, viết sẵn thành đường cong
export const SPRING = (() => {
  const pts = []; let s = { x: 0, v: 0 };
  for (let i = 0; i <= 30; i++) { pts.push(s.x.toFixed(3)); s = stepSpring(s, 1, 0.5 / 30, SHEET); }
  pts[30] = '1';
  return `linear(${pts.join(',')})`;
})();
export const SPRING_MS = 500;
export const springEase = () => (typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', SPRING) ? SPRING : 'cubic-bezier(.3, .75, .1, 1)');

// Kéo ngược lên quá mép: ghì dần, không đi quá 40px
export const rubber = dy => (dy >= 0 ? dy : -40 * (1 - 1 / (1 + -dy / 90)));

// Chạy lò xo trên một phần tử (translateY). Trả hàm dừng → { x, v } lúc dừng, để bắt lại giữa chừng
export function runSpring({ from, v = 0, to, onFrame, onDone }) {
  let s = { x: from, v }, last = performance.now(), id = 0;
  const tick = (now) => {
    s = stepSpring(s, to, Math.min(0.064, Math.max(0, now - last) / 1000));
    last = now;
    if (settled(s, to)) { onFrame(to); id = 0; onDone?.(); return; }
    onFrame(s.x);
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(id); id = 0; return s; };
}
