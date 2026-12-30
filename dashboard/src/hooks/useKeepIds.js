import { useState } from 'react';
import { keepIds } from '../pages/home/quickTitle';

const NONE = { list: [], ids: [], next: 0 };
/** Mã riêng của từng mảnh chữ, giữ qua các lần chữ đổi: TitleField cần để chữ nào trượt đúng chữ đó */
export function useKeepIds(text) {
  const [was, setWas] = useState(() => ({ text, keep: keepIds(NONE, text) }));
  if (was.text === text) return was.keep;
  const keep = keepIds(was.keep, text);
  setWas({ text, keep });
  return keep;
}
