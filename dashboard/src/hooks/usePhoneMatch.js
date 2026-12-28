import { useCallback, useEffect, useRef, useState } from 'react';
import { getCustomersPage } from '../api';
import { lookUp } from '../pages/bookings/phoneMatch';

const TYPED = 250, LONG = 8000; // đợi gõ xong như màn Chọn khách hàng; máy chủ chậm hơn thế thì coi như không tìm được
const search = q => getCustomersPage({ page: 1, pageSize: 20, search: q })
  .then(r => ({ rows: r?.data || [], more: !!r?.limited || (r?.total || 0) > (r?.data || []).length }));
const within = (ms, job) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('chậm quá')), ms); job.then(ok, no).finally(() => clearTimeout(t)); });

/**
 * Tìm khách theo vài số điện thoại đang gõ. typed = { digits, name } hoặc null.
 * → { found, look }: found = kết quả của đúng số đang gõ (null khi chưa có), look(typed) = tìm ngay, dùng lúc lưu (lỗi mạng thì ném lỗi).
 * Câu trả lời trễ của số khác thì bỏ. Đổi tên mà số giữ nguyên thì dùng lại kết quả cũ, chỉ tìm lại khi lần trước phải lọc theo tên.
 */
export function usePhoneMatch(typed, on = true) {
  const [found, setFound] = useState(null);
  const seen = useRef(new Map());
  useEffect(() => { seen.current = new Map(); setFound(null); }, [on]);
  const look = useCallback((want) => {
    const ask = (q) => {
      const own = seen.current;
      if (!own.has(q)) own.set(q, within(LONG, search(q)).catch((err) => { own.delete(q); throw err; }));
      return own.get(q);
    };
    return lookUp(want, ask).then(r => ({ ...r, digits: want.digits, name: want.name }));
  }, []);
  const digits = typed?.digits || '', name = typed?.name || '';
  const mine = found && found.digits === digits && (!found.byName || found.name === name) ? found : null;
  const ready = !!mine;
  useEffect(() => {
    if (!on || !digits || ready) return undefined;
    let live = true;
    const t = setTimeout(() => look({ digits, name }).then((r) => { if (live) setFound(r); }).catch(() => {}), TYPED); // lỗi thì lúc lưu tìm lại
    return () => { live = false; clearTimeout(t); };
  }, [on, digits, name, ready, look]);
  return { found: digits ? mine : null, look };
}
