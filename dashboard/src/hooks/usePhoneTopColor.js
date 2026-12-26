import { useLayoutEffect } from 'react';
import { applyToDocument, createTopColor } from '../utils/phoneTopColor';
import { useIsMobile } from './useIsMobile';

let show;

// Khi màn này đang hiện trên điện thoại: thanh trạng thái theo màu nền thật (đọc từ CSS) của phần tử ở mép trên.
// target: ref hoặc selector. pseudo: '::before' nếu mép trên được tô bằng phần tử giả. Máy tính: không đổi gì.
export function usePhoneTopColor(active, target, level, pseudo) {
  const isMobile = useIsMobile();
  useLayoutEffect(() => {
    if (!active || !isMobile) return undefined;
    const el = typeof target === 'string' ? document.querySelector(target) : target.current;
    if (!el) return undefined;
    show ??= createTopColor(applyToDocument(document));
    return show(getComputedStyle(el, pseudo).backgroundColor, level);
  }, [active, isMobile, target, level, pseudo]);
}
