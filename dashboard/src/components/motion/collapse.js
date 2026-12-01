// Thu gọn / mở một phần (Dịch vụ, Nhân viên, khối khách trong Lịch nhóm) trên điện thoại.
// Ẩn hẳn bằng thuộc tính hidden khi đã thu gọn (không chiếm khoảng cách, không bấm được bằng Tab),
// nhưng chỉ sau khi chạy xong hiệu ứng co chiều cao, để thấy phần đó khép lại chứ không biến mất ngay.
const APP = 'cubic-bezier(.3,.75,.1,1)';
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function setCollapsed(body, closing) {
  if (!body) return;
  body.getAnimations?.().forEach(a => a.cancel());
  if (closing) {
    if (reduced()) { body.hidden = true; return; }
    const h = body.scrollHeight;
    body.style.overflow = 'hidden';
    const a = body.animate([{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 340, easing: APP });
    a.onfinish = () => { body.hidden = true; body.style.overflow = ''; };
    return;
  }
  body.hidden = false;
  if (reduced()) return;
  const h = body.scrollHeight;
  body.style.overflow = 'hidden';
  const a = body.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 340, easing: APP });
  a.onfinish = () => { body.style.overflow = ''; };
}
