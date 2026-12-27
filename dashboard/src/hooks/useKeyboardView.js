import { useEffect } from 'react';
import { MOBILE_BREAKPOINT } from './useIsMobile';
import { fullHeight, guessKeyboard, isKeyboardOpen, isLowScreen, keyboardPadding, scrollDelta, typingBox } from '../utils/keyboardView';

const FIELD = 'input, textarea';
const SETTLE_MS = 1000;

// Chiều cao đủ của màn dùng chung cho mọi màn: màn mới mở lúc bàn phím còn mở thì không đo được nữa
let screen = null;
let typedAt = -Infinity;
const anyField = () => !!document.activeElement?.matches?.(FIELD);

const textOf = (el) => {
  const { top, bottom } = el.getBoundingClientRect();
  const at = el.value.length ? (el.selectionEnd ?? el.value.length) / el.value.length : 1;
  return { top, bottom, line: parseFloat(getComputedStyle(el).lineHeight) || 20, at };
};

/**
 * Màn trên điện thoại có ô gõ và nút dưới cùng: khi bàn phím mở, cả màn giữ nguyên chiều cao (hình, tấm trắng đứng yên,
 * nút nằm sau bàn phím), chỉ phần cuộn chạy để ô đang gõ nằm trên bàn phím. Bàn phím đóng thì về như cũ.
 * frameRef = khung position: fixed của màn, có role="dialog"; scrollRef = phần cuộn; mỗi ô gõ nằm trong một phần tử [data-field].
 * Ô nằm ngoài phần cuộn (ô tìm ở đầu màn chọn) thì không cuộn gì, chỉ giữ nút sau bàn phím.
 * [data-keyboard-pad] trong phần cuộn = chỗ có sẵn khoảng đệm cho nút dưới cùng; không có thì đệm thẳng vào phần cuộn.
 * Khung có data-low khi màn thấp (máy nằm ngang), tính theo chiều cao không có bàn phím; CSS của màn tự gọn lại.
 * Chạy cho cả hai kiểu trình duyệt: cả trang thấp đi (Android), hoặc chỉ visualViewport thấp đi (iPhone, Chrome mới).
 */
export function useKeyboardView(open, frameRef, scrollRef) {
  useEffect(() => {
    const frame = frameRef.current;
    const scroller = scrollRef.current;
    if (!open || !frame || !scroller) return undefined;
    const vv = window.visualViewport;
    const pad = scroller.querySelector('[data-keyboard-pad]') || scroller;
    let last = 0;
    let pageY = window.scrollY;
    let timer = 0;

    const phone = () => window.innerWidth <= MOBILE_BREAKPOINT;
    const typing = () => {
      const el = document.activeElement;
      // Màn chọn mở đè lên nằm bên trong khung của Chỉnh lịch → chỉ nhận ô của đúng màn này
      return el?.matches?.(FIELD) && el.closest('[role="dialog"]') === frame ? el : null;
    };
    const showField = (viewBottom) => {
      const el = typing();
      if (!el || !scroller.contains(el)) return;
      const viewTop = scroller.getBoundingClientRect().top;
      const { top, bottom } = (el.closest('[data-field]') || el).getBoundingClientRect();
      const box = typingBox({ top, bottom, room: viewBottom - viewTop, text: el.tagName === 'TEXTAREA' ? textOf(el) : null });
      const move = scrollDelta({ ...box, viewTop, viewBottom });
      if (move) scroller.scrollTop += move;
    };
    const reset = () => {
      frame.style.height = '';
      frame.style.bottom = '';
      pad.style.paddingBottom = '';
    };
    const sync = () => {
      const view = Math.min(window.innerHeight, vv ? vv.height : window.innerHeight);
      if (anyField()) typedAt = performance.now();
      screen = fullHeight(screen, {
        width: window.innerWidth, view, typing: anyField(), settled: performance.now() - typedAt >= SETTLE_MS
      });
      frame.toggleAttribute('data-low', isLowScreen(screen.full));
      if (!phone() || !isKeyboardOpen({ typing: !!typing(), full: screen.full, view })) { reset(); return; }
      last = screen.full - view;
      frame.style.height = `${screen.full}px`;
      frame.style.bottom = 'auto';
      if (window.scrollY !== pageY) window.scrollTo(0, pageY); // iPhone tự đẩy trang lên → trả về chỗ cũ
      pad.style.paddingBottom = `${keyboardPadding(last)}px`;
      showField(view);
    };
    // iPhone đẩy cả trang nếu ô nằm dưới chỗ bàn phím sắp mở → cuộn form trước khi nó mở
    const onFocus = () => {
      if (phone() && scroller.contains(typing()) && window.matchMedia('(pointer: coarse)').matches) {
        const k = guessKeyboard({ last, full: screen.full });
        pad.style.paddingBottom = `${keyboardPadding(k)}px`;
        showField(screen.full - k);
      }
      clearTimeout(timer);
      timer = setTimeout(sync, 400);
    };
    // Ô tự cao lên theo chữ: đợi nó đổi chiều cao xong rồi giữ dòng đang gõ trên bàn phím
    const onInput = () => { if (frame.style.height) requestAnimationFrame(() => showField(screen.full - last)); };
    const onBlur = () => {
      typedAt = performance.now();
      clearTimeout(timer);
      timer = setTimeout(() => { sync(); timer = setTimeout(sync, SETTLE_MS); }, 60);
    };

    // Rời ô của màn trước (ô tìm, tên khách) để bàn phím đóng lại, không che màn vừa mở
    if (anyField() && !typing()) document.activeElement.blur();
    sync();
    pageY = window.scrollY;
    frame.addEventListener('focusin', onFocus);
    frame.addEventListener('focusout', onBlur);
    frame.addEventListener('input', onInput);
    window.addEventListener('resize', sync);
    vv?.addEventListener('resize', sync);
    return () => {
      clearTimeout(timer);
      frame.removeEventListener('focusin', onFocus);
      frame.removeEventListener('focusout', onBlur);
      frame.removeEventListener('input', onInput);
      window.removeEventListener('resize', sync);
      vv?.removeEventListener('resize', sync);
      reset();
    };
  }, [open, frameRef, scrollRef]);
}
