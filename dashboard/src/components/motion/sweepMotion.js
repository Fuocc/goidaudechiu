// Nhịp của "Sweep" (hình mẫu của pm, chủ chọn 30/12): màu chạy qua từng chữ cái, từ trái sang phải.
// Màu và thời gian của một chữ cái (1300ms) nằm ở sweep.css. Đổi số ở đây là đổi cảm giác
export const LETTER = 1300, SPREAD = 900, ROW = 110, START = 380;
export const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Cắt theo chữ nhìn thấy: dấu tiếng Việt gõ rời và emoji ghép không bị tách khỏi chữ của nó
export const glyphs = text => String(text).match(/\P{M}(?:\p{M}|\p{Emoji_Modifier}|\u200d\P{M})*/gu) || [];
// Chữ cái thứ i trong n chữ bắt đầu lúc nào. Dòng dài hay ngắn đều chạy hết trong SPREAD
export const letterAt = (i, n, delay) => Math.round(delay + (n > 1 ? i / (n - 1) : 0) * SPREAD);
// Bao lâu thì dòng cuối cùng tắt hẳn
export const lastsFor = rows => START + (rows - 1) * ROW + SPREAD + LETTER;
// Thêm một lượt bắt đầu lúc now trong khi lượt trước còn chạy tới end: tắt chung ở lúc muộn hơn
export const endOf = (end, now, rows) => Math.max(end, now + lastsFor(rows));
