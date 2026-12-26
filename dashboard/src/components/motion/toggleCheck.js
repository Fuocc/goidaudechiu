// Kiểm tra một phần đóng / mở có chạy mượt không, từ các khung hình đã ghi. Dùng cho test và cho trình duyệt thật.
// frames: [{ t, y }] theo thời gian, t = 0 lúc bấm; y = vị trí một điểm nằm dưới tiêu đề (đáy phần đó, một dòng, một vạch…).
// Mượt = điểm đó đứng yên, hoặc đi đúng một mạch theo đường cong của app từ đầu tới cuối.

// cubic-bezier(.3,.75,.1,1), đường cong chung (docs/ui-motion.md)
export function appCurve(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const at = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(0.3, 0.1, m) < p) lo = m; else hi = m; }
  return at(0.75, 1, lo);
}

export function judge(frames, { ms = 340, slack = 1.5 } = {}) {
  const first = frames[0].y, last = frames[frames.length - 1].y, faults = new Set();
  frames.forEach(({ t, y }, i) => {
    const way = Math.sign(last - first), before = i ? frames[i - 1].y : first;
    if ((y - before) * way < -slack || (!way && Math.abs(y - first) > slack)) faults.add('đi ngược chiều');
    if (Math.abs(y - first - (last - first) * appCurve(t / ms)) > slack) faults.add(`lệch nhịp ở ${Math.round(t)}ms`);
  });
  const off = [...faults].filter(f => f.startsWith('lệch'));
  return [...faults].filter(f => !f.startsWith('lệch')).concat(off.slice(0, 1));
}

// Giờ của chính chuyển động, không phải giờ đồng hồ: trình duyệt bắt đầu chạy trễ một khung hình sau lúc bấm, và DevTools có thể
// phát chậm lại. Gọi mỗi khung hình → { t, done }; done = không còn chạy (xong, hoặc máy đang bật giảm chuyển động).
export function animationClock(box) {
  let ms = 340;
  return () => {
    const a = box.getAnimations().find(x => x.effect.getKeyframes().some(k => 'height' in k));
    if (!a) return { t: ms, done: true };
    ms = a.effect.getTiming().duration;
    return { t: Number(a.currentTime ?? 0), done: false };
  };
}

// Chạy trên trình duyệt thật (npm run dev), trong Console, ở Home hoặc Chỉnh lịch / Lịch nhóm:
//   (await import('/src/components/motion/toggleCheck.js')).checkToggles()
// Bấm từng tiêu đề đang hiện hai lần (đóng rồi mở, hoặc ngược lại), ghi vị trí mọi thứ nằm dưới nó ở từng khung hình.
// Chỉ công cụ này đọc bố cục trong lúc chạy; app thì không.
export async function checkToggles(root = document) {
  const report = [];
  for (const head of root.querySelectorAll('[aria-expanded][aria-controls]')) {
    if (!head.offsetHeight) continue;
    for (let tap = 0; tap < 2; tap++) {
      const when = head.getAttribute('aria-expanded') === 'true' ? 'đóng' : 'mở';
      report.push({ name: head.textContent.trim().slice(0, 40), when, result: [...new Set(await watch(head))].join('; ') || 'mượt' });
    }
  }
  console.table(report);
  return report;
}

async function watch(head) {
  const box = document.getElementById(head.getAttribute('aria-controls'));
  const scope = head.closest('.ph-sheet, .eb-sheet') || document.body;
  const track = new Map([...scope.querySelectorAll('*')]
    .filter(el => el !== box && !head.contains(el) && (head.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
    .slice(0, 150).map(el => [el, []]));
  track.set(box, []);
  const clock = animationClock(box);
  const snap = ({ t }) => {
    const h = head.getBoundingClientRect();
    track.forEach((list, el) => {
      const r = el.getBoundingClientRect();
      if (el === box) list.push({ t, y: box.hidden ? h.height : r.bottom - h.top });
      else if (r.height) list.push({ t, y: r.top - h.top });
    });
  };
  snap({ t: 0 });
  head.click();
  // Xong rồi vẫn ghi thêm 20 khung hình, để thấy cú nhảy ngay sau lúc xong
  for (let after = 0; after < 20;) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const now = clock();
    snap(now);
    if (now.done) after++;
  }
  return [...track].filter(([, list]) => list.length > 2)
    .flatMap(([el, list]) => judge(list).map(fault => `${el.className || el.tagName}: ${fault}`));
}
