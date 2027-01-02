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
// Ở đầu số thì 0, +84, 84 và 0084 là một (chủ 2/1): "0905" ra "+84 905…", "84905" ra "0905…"
const phonePattern = (digits) => {
  const own = spacedPattern(digits), rest = /^(?:(?:00)?84)0?([1-9]\d{2,})$|^0([1-9]\d+)$/.exec(digits);
  const gap = '[^0-9]*';
  return rest ? `${own}|^${gap}(0${gap}0${gap})?(8${gap}4${gap})?(0${gap})?${spacedPattern(rest[1] || rest[2])}` : own;
};

// Cách cũ, khi máy chủ chưa có hàm search_customers: lọc trong danh sách đã tải
const matchesSearch = (customer, search) => {
  const text = normalize(search), digits = phoneDigits(search);
  return normalize(customer.name).includes(text) || String(customer.phone || '').toLowerCase().includes(text)
    || String(customer.id || '').toLowerCase().includes(text) || (!!digits && new RegExp(phonePattern(digits)).test(String(customer.phone || '')));
};

// Thứ tự kết quả khi tìm theo tên (chủ 1/1): gõ "Yến" thì "Chị Yến" trước, Huyền, Nguyên sau.
const unmark = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const wordsOf = str => String(str || '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const TITLES = new Set(['chị', 'chi', 'anh', 'c', 'a']);
const bare = words => (words.length > 1 && TITLES.has(words[0]) ? words.slice(1) : words).join(' '); // bỏ cách gọi đầu tên
const holds = (name, q) => ` ${name} `.includes(` ${q} `);
function rankByName(rows, search) {
  const q = phoneDigits(search) ? '' : bare(wordsOf(search));
  if (!q) return rows;
  const tier = (c) => {
    const name = bare(wordsOf(c.name));
    return name === q ? 0 : holds(name, q) ? 1 : holds(unmark(name), unmark(q)) ? 2 : 3;
  };
  return rows.map(c => [tier(c), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]); // cùng bậc thì giữ thứ tự cũ
}

// Mẫu tìm cả từ trong tên, dấu nào cũng được: "yen" → "(^|ngăn)[yýỳỷỹỵ][eéè…]n(ngăn|$)". Dùng được cả trong Postgres lẫn JS
const MARKED = {};
for (const ch of 'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵ') MARKED[unmark(ch)] = (MARKED[unmark(ch)] || '') + ch;
const GAP = '[ .,;:/()&+_-]';
const wordPattern = (search) => {
  const words = phoneDigits(search) ? [] : wordsOf(search);
  if (!words.length) return '';
  const body = words.map(w => [...unmark(w)].map(ch => (MARKED[ch] ? `[${ch}${MARKED[ch]}]` : ch)).join('')).join(`${GAP}+`);
  // "Anh" đứng đầu "Anh Tuấn" chỉ là cách gọi: phải có chữ phía trước, hoặc cả tên là "Anh"
  return words.length === 1 && TITLES.has(words[0]) ? `^${body}$|${GAP}${body}(${GAP}|$)` : `(^|${GAP})${body}(${GAP}|$)`;
};
const WORD_ROWS = 200; // hơn chừng này người cùng có từ đó thì chỉ xếp trong 200 người mới nhất

/**
 * Tìm trong DB: hàm search_customers như cũ, và nếu đang tìm số thì thêm những khách có số lưu kèm dấu cách, dấu chấm, hoặc đầu +84.
 * → { rows, limited } hoặc null khi chưa có hàm đó. Lần tìm thêm mà lỗi thì vẫn trả kết quả như trước đây,
 * nhưng limited = true: có thể còn người khác mang số đó, app phải hỏi chứ không tự chọn người duy nhất nó thấy.
 * Hàm cũ không xếp theo độ khớp và dừng ở max dòng: tìm tên mà đầy thì hỏi thêm những ai có đúng từ đó, rồi xếp lại.
 */
async function searchInDb(supabase, search, max) {
  const digits = phoneDigits(search);
  const [found, spaced] = await Promise.all([
    supabase.rpc('search_customers', { q: search, max_rows: max }),
    digits ? supabase.from('customers').select('*').filter('phone', 'match', phonePattern(digits)).order('created_at', { ascending: false }).limit(max) : { data: [] }
  ]);
  if (['PGRST202', '42883'].includes(found.error?.code)) return null; // chưa có hàm đó
  // Hàm lỗi tạm thời: tìm số thì còn lần tìm theo số, tìm tên thì báo lỗi. Cách cũ chỉ tải được 1000 khách mới nhất, dễ nói nhầm là không có ai
  if (found.error) {
    console.error('[customers] search_customers lỗi:', found.error.message);
    if (!digits || spaced.error) throw new Error(found.error.message);
  }
  if (spaced.error) console.warn('[customers] Không tìm thêm được số có dấu cách:', spaced.error.message);
  if (spaced.error && !found.data?.length) throw new Error(spaced.error.message); // chưa xem được hết thì không nói là không có ai
  const main = found.data || [], more = spaced.data || [], seen = new Set(main.map(c => c.id));
  const rows = [...main, ...more.filter(c => !seen.has(c.id))];
  const word = main.length >= max && wordPattern(search);
  if (word) {
    const named = await supabase.from('customers').select('*').filter('name', 'imatch', word).order('created_at', { ascending: false }).limit(WORD_ROWS);
    if (named.error) console.warn('[customers] Không tìm thêm được theo cả tên:', named.error.message);
    rows.push(...(named.data || []).filter(c => !seen.has(c.id)));
  }
  return { rows: rankByName(rows, search).slice(0, max), limited: !!found.error || !!spaced.error || main.length >= max || more.length >= max || rows.length > max };
}

module.exports = { matchesSearch, phoneDigits, phonePattern, rankByName, searchInDb, spacedPattern, wordPattern };
