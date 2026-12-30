/**
 * Tài khoản của một điện thoại còn được nhận thông báo không (chủ 30/12): bị cấm, đã xóa hoặc không còn quyền thì không.
 * Bị khóa tạm vì gõ sai mật khẩu nhiều lần (locked) thì vẫn nhận: nhân viên dùng chung tài khoản, người lạ gõ sai sẽ làm cả tiệm mất thông báo.
 * Clerk lỗi hoặc chậm → vẫn gửi, và chỉ chờ tối đa LIMIT_MS cho cả lần gửi.
 */
const { ROLE_LEVEL } = require('../middleware/auth');

const KEEP_MS = 5 * 60 * 1000; // nhớ câu trả lời của Clerk
const RETRY_MS = 60 * 1000;    // Clerk vừa lỗi hoặc chậm: tạm coi là được, chưa hỏi lại
const LIMIT_MS = 2000;

function createAccountCheck({ getUser, clock = Date.now, limitMs = LIMIT_MS }) {
  const known = new Map(); // userId → { allowed, until }
  const asking = new Map(); // userId → lần hỏi đang chạy

  function ask(userId) {
    if (!asking.has(userId)) {
      asking.set(userId, Promise.resolve().then(() => getUser(userId)).then(
        user => ({ allowed: !!user && !user.banned && (ROLE_LEVEL[user.publicMetadata?.role] || 0) > 0, until: clock() + KEEP_MS }),
        err => ({ allowed: err?.status !== 404, until: clock() + (err?.status === 404 ? KEEP_MS : RETRY_MS) }) // 404 = tài khoản đã xóa
      ).then((answer) => { known.set(userId, answer); asking.delete(userId); return answer.allowed; }));
    }
    return asking.get(userId);
  }

  /** @returns {Promise<Set<string>>} các tài khoản không được nhận nữa */
  return async function blockedAccounts(userIds) {
    const blocked = new Set();
    let timer;
    const late = new Promise((go) => { timer = setTimeout(go, limitMs, 'late'); });
    await Promise.all([...new Set(userIds.filter(Boolean))].map(async (id) => {
      const hit = known.get(id);
      const answer = hit && hit.until > clock() ? hit.allowed : await Promise.race([ask(id), late]);
      if (answer === false) blocked.add(id);
      if (answer === 'late') known.set(id, { allowed: true, until: clock() + RETRY_MS }); // câu trả lời tới muộn sẽ ghi đè
    }));
    clearTimeout(timer);
    return blocked;
  };
}

module.exports = { createAccountCheck };
