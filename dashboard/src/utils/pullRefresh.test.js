import test from 'node:test';
import assert from 'node:assert/strict';
import { PULL, pullAxis, pullBack, pullIcon, pullTo } from './pullRefresh.js';

test('kéo có sức ghì: luôn đi chậm hơn ngón tay, càng xa càng nặng, không quá max', () => {
  assert.equal(pullTo(0), 0);
  assert.equal(pullTo(-40), 0, 'không bao giờ đẩy màn lên');
  let last = 0, step = Infinity;
  for (let dy = 20; dy <= 800; dy += 20) {
    const y = pullTo(dy);
    assert.ok(y > last && y < dy && y < PULL.max && y - last < step);
    step = y - last; last = y;
  }
});
test('kéo khoảng 130px là đủ để tải lại, kéo ngắn thì chưa', () => {
  assert.ok(pullTo(90) < PULL.trigger);
  assert.ok(pullTo(135) >= PULL.trigger);
});
test('bắt lại giữa chừng: màn đứng đúng chỗ đang ở', () => {
  for (const y of [1, 20, 56, 90, 140]) assert.ok(Math.abs(pullTo(pullBack(y)) - y) < 0.001);
  assert.equal(pullBack(0), 0);
});
test('chỉ nhận khi kéo thẳng xuống: cuộn lên, vuốt ngang, chéo về ngang và đang giữ thì không', () => {
  const at = (dx, dy, rested = 40) => pullAxis({ dx, dy, rested });
  assert.equal(at(0, 0), null);
  assert.equal(at(0, 3), 'pull');
  assert.equal(at(4, 10), 'pull');
  assert.equal(at(0, -3), 'no');
  assert.equal(at(12, 4), 'no');
  assert.equal(at(-12, 4), 'no');
  assert.equal(at(0, 8, 450), 'no', 'chạm giữ 400 ms rồi mới kéo');
});
test('hình tròn rõ dần, tới mốc thì hiện hẳn', () => {
  assert.equal(pullIcon(5).opacity, 0);
  const mid = pullIcon(35);
  assert.ok(mid.opacity > 0 && mid.opacity < 1 && !mid.ready);
  assert.deepEqual([pullIcon(PULL.trigger).opacity, pullIcon(PULL.trigger).scale, pullIcon(PULL.trigger).ready], [1, 1, true]);
});
