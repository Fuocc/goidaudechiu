const { isExpiredHold } = require('./holds');

/**
 * Thứ tự tour nhân viên theo chi nhánh, và thứ tự tự xếp nhân viên.
 * Nguồn duy nhất: settings.tour_order_<branch_id> = mảng employee_id theo thứ tự ưu tiên
 * (ghi bởi tab Settings "Xếp Tour" và lệnh AI set_staff_duty).
 */

async function loadTourOrder(supabase, branchId) {
  if (!branchId) return [];
  const { data } = await supabase
    .from('settings')
    .select('value')
    .eq('key', `tour_order_${branchId}`)
    .maybeSingle();
  return Array.isArray(data?.value) ? data.value : [];
}

// Người có trong tour xếp theo thứ tự tour, người ngoài tour xếp sau (giữ nguyên thứ tự gốc).
// Trả về mảng mới, không sửa mảng truyền vào.
function sortByTourOrder(list, tourOrder, getId = (item) => item.id) {
  return [...list].sort((a, b) => {
    const idxA = tourOrder.indexOf(getId(a));
    const idxB = tourOrder.indexOf(getId(b));
    if (idxA === -1 && idxB === -1) return 0;
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });
}

/**
 * Thứ tự tự xếp (chủ 30/12, docs/booking-rules.md › "Auto-assign order"): ít lịch trong ngày nhất đứng trước, bằng nhau thì theo tour.
 * Home xếp "Đang rảnh" theo đúng luật này: dashboard/src/utils/assignOrder.js. Sửa một bên thì sửa cả hai (assignOrder.test.js so hai bên).
 * @param bookings mọi lịch trong ngày; mỗi khách tính 1, trừ lịch hủy và giữ chỗ hết hạn
 */
function sortByAssignOrder(list, { bookings = [], tourOrder = [], now = Date.now() } = {}) {
  const count = new Map();
  for (const b of bookings) {
    if (b.employee_id && b.status !== 'cancelled' && !isExpiredHold(b, now)) count.set(b.employee_id, (count.get(b.employee_id) || 0) + 1);
  }
  return sortByTourOrder(list, tourOrder).sort((a, b) => (count.get(a.id) || 0) - (count.get(b.id) || 0));
}

module.exports = { loadTourOrder, sortByTourOrder, sortByAssignOrder };
