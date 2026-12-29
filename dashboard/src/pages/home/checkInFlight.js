// Vẽ một lần check-in ở Home: con mèo bay trong lớp phủ fx (nằm trên danh sách vì .tap cắt phần tràn ra ngoài).
// Thời gian và hình ở checkInMotion.js; dòng khép / mở ở listMotion.js.
import { moveList } from './listMotion';
import { catAt, catFrame, revealDelays, silhouette, timeline } from './checkInMotion';

const n = x => x.toFixed(2);

// Con mèo dựng bằng CSS trong khung 24×24: thân cắt theo silhouette (thừa 8px phía trên cho đôi tai), hai mắt, dấu ✓ hai nét
function catElement() {
  const add = (parent, cls) => {
    const el = document.createElement('div');
    el.className = cls;
    parent?.append(el);
    return el;
  };
  const el = add(null, 'ph-cat');
  const box = add(el, 'ph-cat-box');
  const body = add(box, 'ph-cat-body');
  const eyes = [add(box, 'ph-cat-eye'), add(box, 'ph-cat-eye')];
  const check = add(box, 'ph-cat-check');
  add(check, 'a');
  add(check, 'b');
  return { el, box, body, eyes, check };
}

/**
 * root: khung Home; fx: lớp phủ; ids: các lịch vừa check-in; land: landing() của dữ liệu mới
 * swap(now): đưa dữ liệu mới vào danh sách; now = React phải vẽ xong ngay trong lệnh gọi. done(): mèo đã đáp → hiện thông báo. Mỗi hàm gọi đúng một lần.
 * end(quiet): xong hẳn, mèo đã biến mất (một lần); quiet = không bay hoặc bị dừng giữa chừng, đổi màn ngay không cần trượt.
 * still: không chạy hiệu ứng (giảm chuyển động, hoặc có màn khác đang che). Trả hàm dừng và dọn sạch.
 */
export function playCheckIn({ root, fx, ids, land, swap, done, end, still = false }) {
  const row = (id, cls) => root.querySelector(`.${cls}[data-booking-ids~="${CSS.escape(id)}"]`);
  // Check-in: từ ô nét đứt. "Lịch chưa sắp xếp" → "Nhân viên": từ ô sao, cùng cỡ 24 (chủ 28/12)
  const box = ids.map(id => row(id, 'ph-brow')?.querySelector('.ph-check')).find(Boolean)
    || ids.map(id => row(id, 'ph-prow')?.querySelector('.ph-star')).find(Boolean);
  const calm = still || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm || !box || !box.animate) { swap(); done(); end?.(true); return () => {}; }

  const body = land.at && root.querySelector(`[data-m="sec:${land.at}"] .ph-secbody`);
  const shut = !!body?.hidden;
  // "Nhân viên" đang thu gọn → bay tới tiêu đề, không mở ra. Mục "Lịch chưa sắp xếp" thu gọn, hoặc khách không hiện ở đâu → tại chỗ
  const mode = !land.at || (shut && land.at !== 'staff') ? 'place' : shut ? 'header' : 'row';
  const T = timeline(mode);
  const cat = catElement();
  const at = (el, dx = 0) => {
    const r = el.getBoundingClientRect(), o = fx.getBoundingClientRect();
    return [r.left - o.left + dx, r.top - o.top];
  };
  const target = () => {
    if (mode === 'header') {
      const title = root.querySelector('[data-m="sec:staff"] .ph-sechead > span');
      if (!title) return null;
      const [x, y] = at(title, title.getBoundingClientRect().width + 8);
      return [x, y + title.getBoundingClientRect().height / 2 - 12];
    }
    const el = row(land.ids[0], 'ph-prow')?.querySelector('.ph-av, .ph-star');
    return el && at(el);
  };

  const anims = [box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-out', fill: 'forwards' })];
  // Ẩn rồi hiện: hết hiệu ứng là về đúng như thường, nên vẽ lại giữa chừng không để sót phần bị ẩn
  const reveal = (el, delay, duration) => el && anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay: Math.max(0, delay), fill: 'backwards' }));

  let starGone = false, from = at(box), to = from, swapped = false, told = false, ended = false, frame = 0;
  fx.append(cat.el);
  const start = performance.now();

  const doSwap = (t) => {
    if (swapped) return;
    swapped = true;
    anims[0].cancel(); // nhóm còn khách đang chờ: dòng ở lại, ô của nó phải hiện lại
    if (t === null) { swap(); return; }
    const labels = new Set([...root.querySelectorAll('.ph-group')].map(g => g.dataset.m));
    moveList(root, fx, () => swap(true), (ghost) => {
      ghost.querySelectorAll('.ph-check').forEach(c => { c.style.opacity = 0; });
      // Ô sao đã thành mèo: chỉ ô của khách đầu, các ô khác mờ đi cùng dòng của mình
      const star = !starGone && box.classList.contains('ph-star') && ghost.querySelector('.ph-star');
      if (star) { star.style.opacity = 0; starGone = true; }
    });
    if (mode !== 'row') return;
    const delays = revealDelays(land.ids.length);
    land.ids.forEach((id, i) => {
      const r = row(id, 'ph-prow');
      if (!r) return;
      const pic = r.querySelector('.ph-av, .ph-star');
      r.querySelectorAll('.ph-pname, .ph-pright').forEach(x => reveal(x, delays[i] - t, 300));
      reveal(pic, (i ? delays[i] : T.photo) - t, i ? 280 : 1);
      const group = r.closest('.ph-group');
      if (group && !labels.has(group.dataset.m)) {
        labels.add(group.dataset.m);
        reveal(group.querySelector('.ph-cust'), delays[0] - t, 300);
      }
    });
  };
  const tell = () => { if (!told) { told = true; done(); } };

  const finish = (quiet) => { if (!ended) { ended = true; end?.(quiet); } };

  const step = () => {
    const t = performance.now() - start;
    if (!swapped) {
      if (box.isConnected) from = at(box);
      if (t >= T.swap) doSwap(t);
    }
    const f = catFrame(t, mode);
    if (swapped && mode !== 'place') to = target() || to;
    const [x, y] = catAt(from, to, f);
    cat.el.style.transform = `translate(${n(x)}px, ${n(y)}px)`;
    cat.el.style.opacity = f.opacity;
    cat.el.style.filter = f.shadow > 0.02 ? `drop-shadow(0 ${n(4 * f.shadow)}px ${n(5 * f.shadow)}px rgba(28, 25, 23, ${n(0.15 * f.shadow)}))` : 'none';
    cat.box.style.transform = `scale(${f.scaleX.toFixed(3)}, ${f.scaleY.toFixed(3)})`;
    cat.body.style.clipPath = `path('${silhouette(f.ears, 8)}')`;
    cat.eyes.forEach((e, i) => {
      const { cx, cy, rx, ry } = f.eyes[i];
      Object.assign(e.style, { left: `${n(cx - rx)}px`, top: `${n(cy - ry)}px`, width: `${n(2 * rx)}px`, height: `${n(2 * ry)}px` });
    });
    cat.check.style.width = `${n(16 * f.check)}px`;
    if (t >= T.toast) tell();
    if (t < T.end) frame = requestAnimationFrame(step); else { cat.el.remove(); finish(false); }
  };
  step();

  return () => {
    cancelAnimationFrame(frame);
    anims.forEach(a => a.cancel());
    cat.el.remove();
    doSwap(null);
    tell();
    finish(true);
  };
}
