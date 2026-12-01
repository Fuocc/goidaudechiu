// Vệt chạm (docs/ui-motion.md): mọi phần tử có class "tap" khi bấm sẽ có một vệt lan ra từ chỗ ngón tay,
// phủ hết vùng bấm được rồi mờ đi, xong trong 1 giây. Gắn một lần cho cả trang.
let installed = false;

export function installTapRipple() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('.tap');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const rad = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    const dot = document.createElement('span');
    dot.className = 'tap-ripple' + (el.classList.contains('tap-light') ? ' tap-ripple-light' : '');
    dot.style.cssText = `left:${x - rad}px;top:${y - rad}px;width:${rad * 2}px;height:${rad * 2}px`;
    el.appendChild(dot);
    const anim = dot.animate(
      [
        { transform: 'scale(0)', opacity: 1 },
        { transform: 'scale(1)', opacity: 1, offset: 0.35 },
        { transform: 'scale(1)', opacity: 1, offset: 0.55 },
        { transform: 'scale(1)', opacity: 0 }
      ],
      { duration: 1000, easing: 'cubic-bezier(.2,.7,.3,1)' }
    );
    anim.onfinish = () => dot.remove();
  }, true);
}
