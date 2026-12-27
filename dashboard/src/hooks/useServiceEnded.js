import { useEffect, useReducer } from 'react';
import { msToServiceEnd } from '../pages/bookings/serviceEnd';

// Các khách đã tới đã hết giờ dịch vụ chưa; tự vẽ lại đúng lúc hết giờ, và khi app được mở lại (lúc nằm nền đồng hồ có thể đứng)
export function useServiceEnded(bookings) {
  const [, tick] = useReducer(n => n + 1, 0);
  const left = msToServiceEnd(bookings);
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setTimeout(tick, left + 20);
    const seen = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', seen);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', seen); };
  });
  return !waiting;
}
