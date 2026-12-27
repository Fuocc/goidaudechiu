import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDayLoader } from './dayLoader.js';

// Máy chủ giả: mỗi lần hỏi chụp lại bản lúc đó, trả lời khi test cho phép
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function setup() {
  const asked = [], screen = { list: null, staff: null, loading: false, error: false, loaded: null };
  let version = 0;
  const fetch = kind => view => new Promise((ok, no) => {
    const call = { kind, view, at: version, done: false };
    call.answer = () => { call.done = true; ok({ day: view, at: call.at }); };
    call.fail = () => { call.done = true; no(new Error('mạng')); };
    asked.push(call);
  });
  const loader = createDayLoader({
    full: fetch('full'), light: fetch('light'),
    show: (view, data, { list, staff }) => { screen.error = false; screen.loaded = view; if (list) screen.list = data; if (staff) screen.staff = data; },
    fail: (err, view) => { Object.assign(screen, { error: true, list: null, staff: null, loaded: view }); },
    busy: (on, { retry } = {}) => { screen.loading = on; if (on) screen.error = false; if (retry) screen.loaded = null; }
  });
  const open = (view) => { loader.open(view); return loader.load(); };
  // Như "Lịch mới": lưu xong tự tải lịch của ngày, rồi hỏi loader xem có được lên màn không
  const own = async (view) => { loader.saved(); const t = loader.ticket(); const data = await fetch('light')(view).catch(() => null); if (data && loader.accept(t)) screen.list = data; if (!data) { loader.saved(); loader.news(); } };
  return { loader, screen, asked, open, own, change: () => ++version };
}
const orders = list => (list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(rest => [x, ...rest])));
const outcomes = n => Array.from({ length: 2 ** n }, (_, k) => Array.from({ length: n }, (__, i) => !(k >> i & 1)));
// Trả lời nốt mọi câu hỏi phát sinh thêm (hỏi lại, tải đủ), tới khi không còn câu nào chờ
const drain = async (asked, ok = true) => { for (let i = 0; i < 20; i++) { await tick(); const left = asked.filter(c => !c.done); if (!left.length) return; left.forEach(c => (ok ? c.answer() : c.fail())); } assert.fail('hỏi mãi không dừng'); };

/**
 * Mọi thứ tự hỏi × mọi thứ tự trả lời × mỗi lần được hay lỗi. Sau mỗi bước, màn phải đúng luật:
 * không hiện ngày khác, không lùi về bản cũ, không hiện bản hỏi trước khi máy này lưu, có danh sách thì không còn lỗi,
 * và ngày được coi là đã tải thì trên màn phải có lịch của nó hoặc báo lỗi (nếu không, Home nói "Trống lịch").
 */
async function every({ start, steps }) {
  let runs = 0;
  for (const asks of orders(steps)) for (const good of outcomes(steps.length + 1)) for (const answers of orders([...Array(steps.length + 1).keys()])) {
    const s = setup(), { screen } = s;
    const name = `${start} | ${asks.join(' ')} | ${answers.map(i => `${i}${good[i] ? '+' : '-'}`).join(' ')}`;
    let day = 'A', saved = 0;
    if (start !== 'loading') { const first = s.open(day); await tick(); if (start === 'ready') s.asked[0].answer(); else s.asked[0].fail(); await first; }
    const base = s.asked.length, pulls = [];
    const loadedRight = () => assert.ok(screen.loaded !== day || screen.error || screen.list?.day === day, `${name}: coi là đã tải mà không có lịch, không lỗi, không khung chờ`);
    (['loading', 'reopened'].includes(start) ? s.open(day) : s.loader.load()).catch(() => assert.fail(`${name}: tải thường không được ném lỗi`));
    for (const step of asks) {
      const now = s.change();
      if (step === 'pull') {
        const p = { at: now, ended: null };
        pulls.push(p);
        s.loader.pull().then(() => { Object.assign(p, { ended: 'ok', list: screen.list?.at, error: screen.error }); }, () => { p.ended = 'lỗi'; });
      }
      if (step === 'news') s.loader.news();
      if (step === 'load') { saved = now; s.loader.load(); } // lưu xong tải đủ
      if (step === 'own') { saved = now; s.own(day); }
      if (step === 'save') { saved = now; s.loader.saved(); s.loader.news(); }
      if (step === 'day') { day = 'B'; saved = 0; s.open(day); }
      if (step === 'back') { day = 'A'; saved = 0; s.open(day); }
      loadedRight();
    }
    await tick();
    let was = screen.list;
    const look = () => {
      const { list, error, loading, staff } = screen;
      if (list && list !== was) { // vừa có bản mới lên màn
        assert.equal(list.day, day, `${name}: hiện ngày khác`);
        if (was?.day === day && !asks.includes('back')) assert.ok(list.at >= was.at, `${name}: bản cũ đè bản mới`);
        assert.ok(list.at >= saved, `${name}: hiện bản hỏi trước khi lưu`);
        assert.equal(staff?.day, day, `${name}: có lịch mà thiếu nhân viên`);
        assert.deepEqual([error, loading], [false, false], `${name}: có danh sách mới mà còn lỗi hoặc còn đang tải`);
      }
      was = list;
      loadedRight();
      assert.ok(!(error && (loading || list)), `${name}: vừa lỗi vừa có danh sách hoặc đang tải`);
    };
    const calls = s.asked.slice(base);
    for (const i of answers) { const c = calls[i]; if (!c || c.done) continue; if (good[i]) c.answer(); else c.fail(); await tick(); look(); }
    await drain(s.asked); // các câu hỏi phát sinh thêm (hỏi lại, tải đủ) đều được trả lời
    look();
    assert.equal(screen.loading, false, `${name}: kẹt ở đang tải`);
    assert.ok(screen.error || screen.list?.day === day, `${name}: không lỗi mà không có lịch của ngày này`);
    // Bản mới nhất trả lời được phải là bản đang hiện
    const best = Math.max(-1, ...s.asked.filter((c, i) => i >= base && c.view === day && c.at >= saved && (good[i - base] ?? true)).map(c => c.at));
    if (best >= 0 && !asks.includes('back')) assert.ok(!screen.error && screen.list.at >= best, `${name}: bản mới nhất (${best}) không lên màn, ${JSON.stringify(screen)}`);
    // Vạch kéo chạy đầy: trên màn là bản nó hỏi hoặc mới hơn, và không còn lỗi (đổi ngày thì thôi)
    for (const p of pulls) {
      assert.ok(p.ended, `${name}: kéo không kết thúc`);
      if (p.ended === 'ok' && !asks.includes('day')) assert.ok(p.list >= p.at && !p.error, `${name}: vạch đầy mà màn chưa mới`);
    }
    runs++;
  }
  return runs;
}

for (const start of ['loading', 'ready', 'failed', 'reopened']) { // reopened: lỗi rồi mở lại đúng ngày đó, không bấm thử lại
  test(`mọi thứ tự: ${start}, tải thường + kéo + tin báo từ máy khác`, async () => { assert.equal(await every({ start, steps: ['pull', 'news'] }), 2 * 8 * 6); });
  test(`mọi thứ tự: ${start}, có thêm một lần lưu trên máy này`, async () => { assert.equal(await every({ start, steps: ['pull', 'news', 'save'] }), 6 * 16 * 24); });
  test(`mọi thứ tự: ${start}, đổi ngày hoặc chi nhánh giữa chừng`, async () => { assert.equal(await every({ start, steps: ['pull', 'news', 'day'] }), 6 * 16 * 24); });
}
for (const start of ['loading', 'ready', 'failed', 'reopened']) {
  test(`mọi thứ tự: ${start}, tải đủ sau khi lưu`, async () => { assert.equal(await every({ start, steps: ['pull', 'news', 'load'] }), 6 * 16 * 24); });
  test(`mọi thứ tự: ${start}, "Lịch mới" tự tải sau khi lưu`, async () => { assert.equal(await every({ start, steps: ['pull', 'news', 'own'] }), 6 * 16 * 24); });
}
for (const start of ['loading', 'failed']) test(`mọi thứ tự: ${start}, sang ngày khác rồi quay lại`, async () => { assert.equal(await every({ start, steps: ['pull', 'day', 'back'] }), 6 * 16 * 24); });
test('lỗi rồi mở lại đúng ngày đó, hoặc qua ngày khác rồi về: khung chờ, không phải ngày trống', async () => {
  for (const days of [['A'], ['B', 'A']]) {
    const s = setup();
    s.open('A'); await tick(); s.asked[0].fail(); await tick();
    assert.deepEqual([s.screen.error, s.screen.loaded], [true, 'A']);
    for (const d of days) s.open(d);
    assert.deepEqual([s.screen.error, s.screen.loading, s.screen.loaded], [false, true, null]);
    await tick(); s.asked.at(-1).answer(); await tick();
    assert.deepEqual([s.screen.loading, s.screen.loaded, s.screen.list.day], [false, 'A', 'A']);
  }
});

test('màn đang bận hiệu ứng thì câu trả lời im lặng chờ, tải thường thì không', async () => {
  let free, held = null;
  const shown = [], calls = [];
  const get = () => new Promise(ok => calls.push(ok));
  const l = createDayLoader({ full: get, light: get, show: (v, d) => shown.push(d), fail() {}, busy() {}, hold: () => held });
  l.open('A'); l.load(); calls[0]('đầu'); await tick();
  held = new Promise((ok) => { free = () => { held = null; ok(); }; });
  l.news(); calls[1]('tin'); await tick(); assert.deepEqual(shown, ['đầu']);
  free(); await tick(); assert.deepEqual(shown, ['đầu', 'tin']);
});
test('nơi tự tải lịch của ngày: câu cũ, hoặc ngày chưa lên màn, thì không nhận', async () => {
  const s = setup();
  s.open('A'); const early = s.loader.ticket(); assert.equal(s.loader.accept(early), false); await tick(); assert.equal(s.asked.length, 2); // chỉ có lịch, thiếu nhân viên: tự tải đủ
  s.asked[0].answer(); await tick();
  const t = s.loader.ticket(); s.loader.news(); s.asked.at(-1).answer(); await tick();
  assert.deepEqual([s.loader.fresh(t), s.loader.accept(t), s.loader.accept(s.loader.ticket())], [false, false, true]);
  const old = s.loader.ticket(); s.loader.saved(); assert.equal(s.loader.accept(old), false);
});
