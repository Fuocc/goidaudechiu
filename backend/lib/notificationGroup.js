/**
 * Các thông báo đi cùng một thẻ trên màn Thông báo. Danh sách gộp nhóm khách thành một thẻ (bản mới nhất),
 * nên xóa / đánh dấu thẻ đó phải áp cho cả các thông báo cũ hơn của nhóm, không thì chúng hiện lại ở lần tải sau (#57).
 * Thông báo mới hơn (khách vừa thêm vào nhóm, người bấm chưa thấy) thì không đụng tới.
 * Trả danh sách id, luôn có id được bấm.
 */
async function notificationIdsOfCard(supabase, id) {
  const ask = async (q) => { const { data, error } = await q; if (error) throw error; return data; };

  const notif = await ask(supabase.from('dashboard_notifications').select('id, booking_id, created_at').eq('id', id).maybeSingle());
  if (!notif?.booking_id) return [id];
  const booking = await ask(supabase.from('bookings').select('group_booking_id').eq('id', notif.booking_id).maybeSingle());
  if (!booking?.group_booking_id) return [id];

  const group = await ask(supabase.from('bookings').select('id').eq('group_booking_id', booking.group_booking_id));
  const rows = await ask(supabase.from('dashboard_notifications').select('id')
    .in('booking_id', group.map(b => b.id)).lte('created_at', notif.created_at));
  return [...new Set([id, ...rows.map(r => r.id)])];
}

module.exports = { notificationIdsOfCard };
