import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdminRole } from './roles.js';

// Ai được thêm chi nhánh (#54): chỉ admin và dev, giống trang /branches
test('admin và dev là quản trị', () => {
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isAdminRole('dev'), true);
});

test('nhân viên, rỗng hoặc chưa có vai trò thì không', () => {
  for (const r of ['staff', '', undefined, null]) assert.equal(isAdminRole(r), false);
});
