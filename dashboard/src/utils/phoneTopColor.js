// Màu thanh trạng thái trên điện thoại = màu ở mép trên của màn đang hiện.
// Android đọc <meta name="theme-color">; iPhone (iOS 26 trở lên) lấy theo nền của body → đặt cả hai.
// Dải sau thanh vuốt của Android (app đã cài) không đổi được từ đây: Chrome lấy theme_color trong public/manifest.json.
// Mỗi màn đang mở giữ một lớp; lớp cao nhất thắng (cùng mức thì lớp mở sau), nên mở / đóng theo thứ tự nào cũng đúng.

// Mức của từng màn, theo đúng thứ tự chồng nhau (z-index) trong CSS
export const TOP_LEVEL = { page: 0, home: 1, menu: 50, notifications: 999, edit: 1100, picker: 1200, chat: 9999 };

export function createTopColor(apply) {
  let layers = [];
  let current = null;
  const update = () => {
    const top = layers.reduce((best, layer) => (!best || layer.level >= best.level ? layer : best), null);
    const next = top ? top.color : null; // null = không còn màn nào → trả lại màu mặc định
    if (next === current) return;
    current = next;
    apply(next);
  };
  // Trả về hàm gỡ lớp; gọi nhiều lần cũng không sao
  return function show(color, level = TOP_LEVEL.page) {
    if (!isSolid(color)) return () => {};
    const layer = { color, level };
    layers = [...layers, layer];
    update();
    return () => {
      if (!layers.includes(layer)) return;
      layers = layers.filter(l => l !== layer);
      update();
    };
  };
}

// Nền trong suốt không phải màu nhìn thấy → bỏ qua
export function isSolid(color) {
  return !!color && color !== 'transparent' && !/^rgba\(.*,\s*0(\.\d+)?\)$/.test(color);
}

export function applyToDocument(doc) {
  const meta = doc.querySelector('meta[name="theme-color"]:not([media])');
  const initial = meta?.content;
  return color => {
    if (meta) meta.content = color ?? initial;
    doc.body.style.backgroundColor = color ?? '';
  };
}
