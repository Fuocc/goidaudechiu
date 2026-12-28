// Tìm khách theo chữ đã gõ. Số điện thoại lưu có dấu cách hay dấu chấm ("0955 717 733") vẫn phải ra khi gõ "5717" hay "0955717733".
const normalize = str => String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const onlyDigits = str => String(str || '').replace(/\D/g, '');

// Chữ tìm chỉ gồm số điện thoại (từ 3 chữ số) → các chữ số; còn lại → ''
const phoneDigits = (search) => {
  const text = String(search || '').trim();
  return /^\+?[\d\s().-]+$/.test(text) && onlyDigits(text).length >= 3 ? onlyDigits(text) : '';
};
// Giữa hai chữ số có thể có dấu cách, dấu chấm…: "571" → "5[^0-9]*7[^0-9]*1". Dùng được cả trong Postgres lẫn JS
const spacedPattern = digits => [...digits].join('[^0-9]*');

// Cách cũ, khi máy chủ chưa có hàm search_customers: lọc trong danh sách đã tải
const matchesSearch = (customer, search) => {
  const text = normalize(search), digits = phoneDigits(search);
  return normalize(customer.name).includes(text) || String(customer.phone || '').toLowerCase().includes(text)
    || String(customer.id || '').toLowerCase().includes(text) || (!!digits && onlyDigits(customer.phone).includes(digits));
};

/**
 * Tìm trong DB: hàm search_customers như cũ, và nếu đang tìm số thì thêm những khách có số lưu kèm dấu cách, dấu chấm.
 * → { rows, limited } hoặc null khi chưa có hàm đó. Lần tìm thêm mà lỗi thì vẫn trả kết quả như trước đây,
 * nhưng limited = true: có thể còn người khác mang số đó, app phải hỏi chứ không tự chọn người duy nhất nó thấy.
 */
async function searchInDb(supabase, search, max) {
  const digits = phoneDigits(search);
  const [found, spaced] = await Promise.all([
    supabase.rpc('search_customers', { q: search, max_rows: max }),
    digits ? supabase.from('customers').select('*').filter('phone', 'match', spacedPattern(digits)).order('created_at', { ascending: false }).limit(max) : { data: [] }
  ]);
  if (found.error) return null;
  if (spaced.error) console.warn('[customers] Không tìm thêm được số có dấu cách:', spaced.error.message);
  const main = found.data || [], more = spaced.data || [], seen = new Set(main.map(c => c.id));
  const rows = [...main, ...more.filter(c => !seen.has(c.id))];
  return { rows: rows.slice(0, max), limited: !!spaced.error || main.length >= max || more.length >= max || rows.length > max };
}

module.exports = { matchesSearch, phoneDigits, searchInDb, spacedPattern };
