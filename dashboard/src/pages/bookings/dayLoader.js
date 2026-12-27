// Lịch của ngày đang xem: nhiều lần tải có thể chạy cùng lúc (mở ngày, kéo tải lại, tin báo từ máy khác, sau khi lưu)
// và trả lời lệch thứ tự. Mọi câu trả lời đi qua đây, theo đúng một luật:
//
//   1. Câu trả lời mới nhất của ngày (và chi nhánh) đang xem được lên màn, ai hỏi cũng vậy. "Mới" tính theo lúc hỏi.
//   2. Lên màn thì luôn hết "đang tải" và hết lỗi.
//   3. Câu trả lời cũ hơn bản đang hiện, của ngày khác, hoặc hỏi trước khi máy này lưu xong một thay đổi, không bao giờ lên màn.
//   4. Lỗi không phải là câu trả lời: không đè lên bản mới hơn. Kéo tải lại chỉ xong khi trên màn là bản nó hỏi, hoặc mới hơn.
//
// full(view) tải đủ (lịch, nhân viên, ca), light(view) chỉ tải lịch. Logic thuần, không đụng trang (dayLoader.test.js chạy mọi thứ tự).
// show(view, data, { list, staff }): phần nào được lên màn; fail(err, view); busy(true / false, { retry }); hold() → promise khi màn đang bận hiệu ứng.
export function createDayLoader({ full, light, show, fail, busy, hold = () => null, warn = () => {} }) {
  let view = null, visit = 0; // mỗi lần mở một ngày là một lượt: quay lại đúng ngày cũ cũng là lượt khác
  let count = 0, floor = 0, listAt = 0, staffAt = 0, lastLoad = 0;
  let state = 'loading'; // loading | ready | failed
  let again = false; // lần trước lỗi, giờ mở lại (có thể đúng ngày đó): màn đang trống, phải hiện khung chờ chứ không phải "Trống lịch"

  const ask = () => ({ n: ++count, visit });
  const judge = (t) => {
    if (t.visit !== visit) return 'gone';
    if (state === 'ready' && t.n < listAt) return 'newer'; // bản đang hiện mới hơn
    return t.n <= floor ? 'stale' : 'show'; // stale: hỏi trước lần lưu, hoặc trước khi mở ngày này
  };

  // kind: 'load' = có "đang tải" và màn lỗi; 'pull' = im lặng, lỗi thì ném ra
  const run = async (kind) => {
    for (;;) {
      const t = ask(), at = view;
      if (kind === 'load') lastLoad = t.n;
      let data;
      try { data = await full(at); } catch (err) {
        if (t.visit !== visit) return;
        if (kind === 'pull') throw err;
        if (t.n < lastLoad) return; // còn lần tải sau
        busy(false);
        if (state === 'ready' && (t.n < listAt || t.n <= floor)) return;
        state = 'failed';
        staffAt = 0; // màn đã xóa nhân viên: câu trả lời sau, dù cũ hơn, phải đưa nhân viên lên lại
        fail(err, at);
        return;
      }
      if (kind === 'pull') while (hold()) await hold();
      const verdict = judge(t);
      if (verdict === 'gone') return;
      if (verdict === 'stale') {
        if (kind === 'pull' || state !== 'ready') continue; // hỏi lại, để màn không kẹt ở "đang tải" và vạch kéo nói đúng
        if (t.n === lastLoad) busy(false);
        return;
      }
      const list = verdict === 'show', staff = t.n > staffAt;
      if (list) listAt = t.n;
      if (staff) staffAt = t.n;
      state = 'ready';
      show(at, data, { list, staff });
      busy(false);
      return;
    }
  };

  const quiet = () => run('pull').catch(warn);
  // Chỉ tải lịch. Ngày chưa lên màn thì phải tải đủ, để màn không có lịch mà thiếu nhân viên
  const news = async () => {
    if (state !== 'ready') return quiet();
    const t = ask(), at = view;
    let data;
    try { data = await light(at); } catch (err) { warn(err); return undefined; } // giữ nguyên màn, không làm phiền
    while (hold()) await hold();
    const verdict = judge(t);
    if (verdict === 'gone' || (verdict !== 'show' && state === 'ready')) return undefined;
    if (state !== 'ready') return quiet();
    listAt = t.n;
    show(at, data, { list: true, staff: false });
    busy(false);
    return undefined;
  };

  return {
    open(next) { again = again || state === 'failed'; view = next; visit++; floor = count; listAt = count; staffAt = count; state = 'loading'; },
    // Tải thường là mở ngày, thử lại, hoặc sau khi lưu: các câu hỏi trước đó đã cũ
    load() {
      const retry = again || state === 'failed';
      again = false;
      floor = count;
      if (state !== 'ready') state = 'loading';
      busy(true, { retry });
      return run('load');
    },
    pull: () => run('pull'),
    news,
    // Máy này vừa lưu một thay đổi. Gọi ngay trước lần tải lại
    saved() { floor = count; },
    failed: () => state === 'failed',
    // Cho nơi tự tải lịch của ngày: hỏi thì lấy số, có trả lời thì xem được lên màn không. accept = cả danh sách; fresh = một phần
    ticket: ask,
    fresh: t => state === 'ready' && judge(t) === 'show',
    accept(t) {
      if (t.visit === visit && state !== 'ready') { quiet(); return false; } // mới có lịch, thiếu nhân viên: tải đủ, như news()
      if (judge(t) !== 'show') return false;
      listAt = t.n;
      busy(false);
      return true;
    }
  };
}
