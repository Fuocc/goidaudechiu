// Ô giờ trên máy tính (TimePickerInput): hai ô chữ cho giờ và phút. Chưa có thì là '--'. Không bao giờ tự đặt một giờ mà không ai gõ.
const two = n => String(n).padStart(2, '0');
export const partsOf = value => { const [h, m] = String(value || '').split(':').map(x => parseInt(x)); return { h: h ?? NaN, m: m ?? NaN }; };
export const joinTime = (h, m) => `${isNaN(h) ? '--' : two(h)}:${isNaN(m) ? '--' : two(m)}`;

// Kéo về trong khoảng giờ của ô (mũi tên lên / xuống, hoặc giờ gõ quá muộn)
export function clampTime(h, m, min, max) {
  if (h < min) return joinTime(min, 0);
  if (h >= max) return joinTime(max, 0);
  return joinTime(h, isNaN(m) ? 0 : m);
}

/**
 * Rời ô: giờ để trống, hoặc gõ dở / sớm hơn giờ nhỏ nhất ("5") → về giờ lúc vào ô (before); lúc vào cũng trống thì để trống,
 * form sẽ hỏi giờ khi lưu. Phút trống → phút lúc vào ô. Không gõ gì thì giữ nguyên, kể cả giờ ngoài khoảng của ô.
 */
export function leaveTime(value, before, min, max) {
  if (value === before) return value;
  const now = partsOf(value), old = partsOf(before);
  const h = isNaN(now.h) || now.h < min ? old.h : now.h;
  const m = isNaN(now.m) || now.m > 59 ? old.m : now.m;
  if (isNaN(h)) return joinTime(NaN, m);
  if (h === old.h && h < min) return joinTime(h, m);
  return clampTime(h, m, Math.min(min, h), max);
}
