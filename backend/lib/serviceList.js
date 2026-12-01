/**
 * Danh sách dịch vụ của một Booking (spec #36, ADR 0002).
 * Một lịch giữ nhiều dịch vụ có thứ tự, làm nối tiếp. Mỗi dòng chốt giá và thời lượng lúc chọn.
 * Đọc từ booking_services(...) khi đã có; lịch chưa có danh sách (trước khi chạy SQL 2026-11-29)
 * thì coi như 1 dịch vụ từ services(...). Thuần logic, không gọi DB.
 */

const DEFAULT_MINUTES = 60;

/** Danh sách dịch vụ theo thứ tự: [{ service_id, name, price, duration_minutes, service }] */
function orderedServices(booking = {}) {
  const rows = Array.isArray(booking.booking_services) ? booking.booking_services : [];
  if (rows.length > 0) {
    return [...rows]
      .sort((x, y) => (x.position ?? 0) - (y.position ?? 0))
      .map(r => ({
        service_id: r.service_id,
        name: r.services?.name ?? null,
        price: Number(r.price ?? r.services?.price ?? 0),
        duration_minutes: r.duration_minutes || r.services?.duration_minutes || DEFAULT_MINUTES,
        service: r.services ?? null
      }));
  }
  const s = booking.services;
  if (!s) return [];
  return [{
    service_id: booking.service_id ?? s.id ?? null,
    name: s.name ?? null,
    price: Number(booking.total_price ?? s.price ?? 0),
    duration_minutes: s.duration_minutes || DEFAULT_MINUTES,
    service: s
  }];
}

/** Tổng thời lượng (phút) của mọi dịch vụ trong lịch. Không có dịch vụ nào → 60. */
function bookingLength(booking = {}) {
  const list = orderedServices(booking);
  if (list.length === 0) return DEFAULT_MINUTES;
  return list.reduce((sum, s) => sum + s.duration_minutes, 0);
}

/**
 * Dòng để ghi qua booking_guard_write, giữ đúng thứ tự staff chọn.
 * @param ids      service id theo thứ tự (cho phép trùng: 2 lần cùng dịch vụ là 2 dòng)
 * @param catalog  các dịch vụ đã đọc từ bảng services ({ id, price, duration_minutes })
 */
function buildServiceRows(ids, catalog = []) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('Lịch phải có ít nhất 1 dịch vụ');
  const byId = new Map(catalog.map(s => [s.id, s]));
  return ids.map(id => {
    const s = byId.get(id);
    if (!s) throw new Error(`Không tìm thấy dịch vụ ${id}`);
    return { service_id: s.id, price: Number(s.price || 0), duration_minutes: s.duration_minutes || DEFAULT_MINUTES };
  });
}

/** Tổng giá các dòng dịch vụ. */
function totalPrice(rows = []) {
  return rows.reduce((sum, r) => sum + Number(r.price || 0), 0);
}

/**
 * Phần select nhúng danh sách dịch vụ khi đọc lịch (PostgREST). Thêm vào select của bookings:
 *   .select(`*, services(...), ${SERVICE_LIST_SELECT}`)
 */
const SERVICE_LIST_SELECT = 'booking_services(position, service_id, price, duration_minutes, services(id, name, shortcodes, color, price, duration_minutes))';

/**
 * Lịch trả ra API: thêm service_list (thứ tự, mỗi dịch vụ: service_id, name, shortcodes, color, price,
 * duration_minutes), giữ services = dịch vụ đầu theo kiểu cũ cho code cũ, bỏ booking_services thô.
 */
function withServiceList(booking) {
  if (!booking || typeof booking !== 'object') return booking;
  const { booking_services: _raw, ...rest } = booking;
  rest.service_list = orderedServices(booking).map(s => ({
    service_id: s.service_id,
    name: s.name,
    shortcodes: s.service?.shortcodes ?? [],
    color: s.service?.color ?? null,
    price: s.price,
    duration_minutes: s.duration_minutes
  }));
  return rest;
}

/** Danh sách theo dạng booking_guard_write nhận ("_services" khi insert, "services" khi update). */
function guardRows(booking = {}) {
  return orderedServices(booking).map(s => ({ service_id: s.service_id, price: s.price, duration_minutes: s.duration_minutes }));
}

/** Hai lịch có cùng danh sách dịch vụ (dịch vụ, thứ tự, giá, thời lượng) không. */
function sameServiceList(a, b) {
  return JSON.stringify(guardRows(a)) === JSON.stringify(guardRows(b));
}

/** Tên mọi dịch vụ của lịch theo thứ tự, cách bằng ", " (#41: thông báo, push). Nhận lịch API (service_list) hoặc lịch thô. */
function serviceNames(booking = {}) {
  const list = Array.isArray(booking.service_list) && booking.service_list.length ? booking.service_list : orderedServices(booking);
  return list.map(s => s.name).filter(Boolean).join(', ');
}

module.exports = {
  serviceNames, orderedServices, bookingLength, buildServiceRows, totalPrice,
  SERVICE_LIST_SELECT, withServiceList, guardRows, sameServiceList
};
