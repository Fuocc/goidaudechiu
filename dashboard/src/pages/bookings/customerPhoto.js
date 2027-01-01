// Ảnh khách (#56): thu nhỏ trên máy, gửi lên sau khi khách đã lưu, và tải về cho danh sách "Chọn khách hàng".
import { useEffect, useState } from 'react';
import { getCustomerPhoto, putCustomerPhoto } from '../../api';
import { within } from '../../utils/timeLimit';

const SIDE = 320; // ô lớn nhất là 80, màn nét gấp 3

// Cắt vuông ở giữa (đúng phần ô ảnh hiện ra) rồi vẽ lại thành JPEG: còn vài chục KB, và mất hết dữ liệu kèm ảnh (nơi chụp, máy chụp)
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; // ảnh nền trong suốt
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIDE, SIDE);
    const blob = await new Promise(done => { canvas.toBlob(done, 'image/jpeg', 0.82); });
    if (!blob) throw new Error('toBlob');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Chưa có chỗ nào khác để thêm ảnh, nên lỗi thì tự gửi lại một lần. Máy chủ ghi đè cùng một file, gửi hai lần không sao
export async function sendPhoto(id, blob, put = putCustomerPhoto) {
  const send = () => within(20000, signal => put(id, blob, { signal }));
  return send().catch(err => (err.status >= 400 && err.status < 500 ? Promise.reject(err) : send()));
}

// Ảnh đã tải, nhớ tới khi tải lại app. photo_at đổi = ảnh mới. Tải lỗi thì quên, lần sau thử lại
const loaded = new Map();
export function photoUrl({ id, photo_at }, get = getCustomerPhoto) {
  const key = `${id} ${photo_at}`;
  if (!loaded.has(key)) {
    loaded.set(key, get(id).then(blob => URL.createObjectURL(blob)).catch(() => { loaded.delete(key); return null; }));
  }
  return loaded.get(key);
}

// → đường dẫn ảnh trong máy, hoặc null (chưa có ảnh, đang tải, tải lỗi)
export function usePhoto(customer) {
  const { id, photo_at: at } = customer;
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let on = true;
    setSrc(null);
    if (at) photoUrl({ id, photo_at: at }).then(url => { if (on) setSrc(url); });
    return () => { on = false; };
  }, [id, at]);
  return src;
}
