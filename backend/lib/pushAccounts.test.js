// Tài khoản nào còn được nhận thông báo điện thoại — docs/booking-rules.md › "Phone notifications"
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountCheck } = require('./pushAccounts');

const staff = { publicMetadata: { role: 'staff' } };
const never = () => new Promise(() => {});

test('bị cấm, không có quyền, đã xóa: không nhận; còn quyền: nhận, kể cả khi đang bị khóa tạm vì gõ sai mật khẩu', async () => {
  const users = { ok: staff, dev: { publicMetadata: { role: 'dev' } }, banned: { ...staff, banned: true }, locked: { ...staff, locked: true }, none: { publicMetadata: {} }, odd: { publicMetadata: { role: 'guest' } } };
  const check = createAccountCheck({ getUser: async (id) => { if (!users[id]) throw Object.assign(new Error('x'), { status: 404 }); return users[id]; } });
  assert.deepEqual([...await check([...Object.keys(users), 'gone', null, undefined])].sort(), ['banned', 'gone', 'none', 'odd']);
});
test('Clerk lỗi hoặc không trả lời: vẫn gửi, chờ có hạn, chưa hỏi lại ngay', async () => {
  let asked = 0, now = 0;
  const answers = { broken: async () => { throw Object.assign(new Error('x'), { status: 503 }); }, slow: never, limited: async () => { throw Object.assign(new Error('x'), { status: 429 }); }, banned: async () => ({ ...staff, banned: true }) };
  const check = createAccountCheck({ getUser: (id) => { asked++; return answers[id](); }, clock: () => now, limitMs: 30 });
  const t = Date.now();
  assert.deepEqual([...await check(Object.keys(answers))], ['banned']); // một người chậm không làm mất câu trả lời của người khác
  assert.ok(Date.now() - t < 500);
  const again = Date.now();
  await check(Object.keys(answers));
  assert.ok(Date.now() - again < 20 && asked === 4);
  now += 61000; await check(['broken', 'banned']);
  assert.equal(asked, 5); // lỗi thì hỏi lại sau một phút, câu trả lời rõ thì nhớ năm phút
});
test('trả lời muộn vẫn được nhớ cho lần sau; đổi quyền có hiệu lực sau năm phút', async () => {
  let now = 0, answer, user = { ...staff, banned: true };
  const check = createAccountCheck({ getUser: () => new Promise((go) => { answer = () => go(user); }), clock: () => now, limitMs: 10 });
  assert.equal((await check(['u'])).size, 0);
  answer(); await new Promise(go => setTimeout(go, 5));
  assert.equal((await check(['u'])).size, 1);
  now += 5 * 60000 + 1; user = staff;
  const next = check(['u']); await new Promise(go => setTimeout(go, 0)); answer();
  assert.equal((await next).size, 0);
});
