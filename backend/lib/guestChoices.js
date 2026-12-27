/**
 * Dịch vụ + nhân viên riêng của từng khách trong một lần ghi cả nhóm (#55). Thuần, không đụng DB.
 * planGuestChoices không biết đang tạo lịch hay check-in: guests = lịch đang có của từng khách, {} = khách mới.
 */
const { planServiceList, isPlaceholderId } = require('./bookingChange');
const { totalPrice } = require('./serviceList');
const { toMinutes, vnToday } = require('./timeOfDay');

const BAD_LIST = 'Lựa chọn của từng khách không hợp lệ.';

/**
 * @param guests    [lịch đang có | {}] theo thứ tự khách
 * @param services  [[id, …], …] dịch vụ của từng khách; ngắn hơn số khách → khách thiếu không có lựa chọn riêng
 * @param staff     [id | null, …] nhân viên của từng khách; trống → không chọn
 * @param catalog   các dịch vụ được nhắc tới { id, name, price, duration_minutes }
 * @param employees các nhân viên được nhắc tới { id, branch_id, is_active }
 * @param branchId  có thì nhân viên phải làm ở chi nhánh này
 * @returns {{ guests: { services: { rows, duration, price } | null, employeeId: string | null }[] } | { refused }}
 */
function planGuestChoices({ guests, services = [], staff = [], catalog = [], employees = [], branchId }) {
  if (!Array.isArray(services) || !Array.isArray(staff)) return { refused: BAD_LIST };
  if (services.length > guests.length || staff.length > guests.length) return { refused: 'Có nhiều lựa chọn hơn số khách.' };

  const out = [];
  for (const [i, booking] of guests.entries()) {
    let own = null;
    if (i < services.length) {
      if (!Array.isArray(services[i]) || services[i].some(id => typeof id !== 'string' || !id)) return { refused: BAD_LIST };
      const plan = planServiceList(booking, services[i], catalog);
      if (plan.refused) return { refused: plan.refused };
      own = { rows: plan.rows, duration: plan.rows.reduce((sum, r) => sum + r.duration_minutes, 0), price: totalPrice(plan.rows) };
    }
    const employeeId = staff[i] || null;
    if (employeeId) {
      if (typeof employeeId !== 'string') return { refused: BAD_LIST };
      const emp = employees.find(e => e.id === employeeId);
      if (!emp) return { refused: 'Không tìm thấy nhân viên.' };
      if (!emp.is_active) return { refused: 'Nhân viên này đã nghỉ.' };
      if (branchId && emp.branch_id !== branchId) return { refused: 'Nhân viên được chọn không làm ở chi nhánh này.' };
    }
    out.push({ services: own, employeeId });
  }
  return { guests: out };
}

// Khách được chọn nhân viên xếp trước, để khách "ai cũng được" không lấy mất đúng người đó. Kết quả vẫn ghép lại theo ref
const namedFirst = (items) => [...items.filter(it => it.employeeId), ...items.filter(it => !it.employeeId)];

const CLOCK_SLACK = 10; // phút: mốc 5 phút sắp tới, cộng đồng hồ điện thoại lệch một chút

/** Lưu thẳng "Đã tới" lúc tạo có hợp lệ không → null, hoặc câu báo lỗi. services = kết quả của planGuestChoices (hoặc { rows }) cho khách đó */
function arrivedProblem({ date, start, services, catalog = [], employeeId, now = new Date() }) {
  const vnMinutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 7 * 60) % 1440;
  if (date !== vnToday(now) || toMinutes(start) > vnMinutes + CLOCK_SLACK) return 'Chỉ lưu "Đã tới" cho khách đang ở đây lúc này.';
  if (!services?.rows?.some(r => !isPlaceholderId(r.service_id, catalog))) return 'Chọn dịch vụ trước khi lưu "Đã tới".';
  if (!employeeId) return 'Chọn nhân viên trước khi lưu "Đã tới".';
  return null;
}

module.exports = { planGuestChoices, namedFirst, arrivedProblem };
