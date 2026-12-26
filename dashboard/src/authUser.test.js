import { test } from 'node:test';
import assert from 'node:assert/strict';

test('biết ai đang đăng nhập: đăng xuất hoặc đổi người thì khác ngay, làm mới token thì không', async () => {
  const { setSignedInUser, signedInUser } = await import('./authUser.js');
  assert.equal(signedInUser(), null);
  setSignedInUser('u1');
  const asked = signedInUser();
  setSignedInUser('u1');
  assert.equal(signedInUser(), asked);
  setSignedInUser(null);
  assert.notEqual(signedInUser(), asked);
});
