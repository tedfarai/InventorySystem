import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf-8');

test('Dirty Dozen & Eight Pillars: firestore.rules enforces strict production security', () => {
  // 1. Rules v2 and global default-deny catch-all
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/);

  // 2. Authentication required everywhere — zero open reads/writes
  assert.doesNotMatch(rulesContent, /allow\s+(read|write|get|list|create|update|delete)\s*:\s*if\s+true/);
  assert.match(rulesContent, /function\s+isSignedIn\(\)\s*\{\s*return\s+request\.auth\s*!=\s*null/);

  // 3. Users PII protection, anti-privilege-escalation, and disallow client user delete
  const usersBlock = rulesContent.match(/match\s+\/users\/\{userId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  assert.ok(usersBlock.length > 0, 'users/{userId} match block must exist');
  assert.match(usersBlock, /allow\s+get:\s*if\s*isValidId\(userId\)\s*&&\s*\(isOwner\(userId\)\s*\|\|\s*isSuperiorAdmin\(\)\)/);
  assert.match(usersBlock, /allow\s+list:\s*if\s*isSuperiorAdmin\(\)/);
  assert.match(usersBlock, /allow\s+delete:\s*if\s*false;/);
  assert.match(usersBlock, /affectedKeys\(\)\.hasOnly\(\['displayName',\s*'updatedAt'\]\)/);
  assert.match(usersBlock, /isBootstrapCreate\(\)/);

  // 4. Products non-negative quantity, createdBy/updatedBy audit attribution, and server timestamps
  const productsBlock = rulesContent.match(/match\s+\/products\/\{productId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  assert.ok(productsBlock.length > 0, 'products/{productId} match block must exist');
  assert.match(rulesContent, /data\.quantity\s*>=\s*0/);
  assert.match(rulesContent, /data\.minStockLevel\s*>=\s*0/);
  assert.match(productsBlock, /incoming\(\)\.createdBy\s*==\s*request\.auth\.uid/);
  assert.match(productsBlock, /incoming\(\)\.updatedBy\s*==\s*request\.auth\.uid/);
  assert.match(productsBlock, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(productsBlock, /allow\s+delete:\s*if\s*isValidId\(productId\)\s*&&\s*isSuperiorAdmin\(\)/);

  // 5. Stock movements strictly immutable + performedBy == request.auth.uid + server time
  const movementsBlock = rulesContent.match(/match\s+\/stock_movements\/\{movementId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  assert.ok(movementsBlock.length > 0, 'stock_movements/{movementId} match block must exist');
  assert.match(movementsBlock, /allow\s+update,\s*delete:\s*if\s*false;/);
  assert.match(rulesContent, /data\.performedBy\s*==\s*request\.auth\.uid/);
  assert.match(rulesContent, /data\.timestamp\s*==\s*request\.time/);

  // 6. Voucher documents immutable
  assert.match(rulesContent, /match\s+\/issued_documents\/\{docId\}[\s\S]*?allow\s+update,\s*delete:\s*if\s*false;/);
  assert.match(rulesContent, /match\s+\/received_documents\/\{docId\}[\s\S]*?allow\s+update,\s*delete:\s*if\s*false;/);
  assert.match(rulesContent, /match\s+\/adjustment_documents\/\{docId\}[\s\S]*?allow\s+update,\s*delete:\s*if\s*false;/);
});

test('Every blueprint collection has an explicit match block in firestore.rules', () => {
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8'));
  const paths = Object.keys(blueprint.firestore || {});
  assert.ok(paths.length >= 10, 'Expected at least 10 Firestore paths in blueprint');
  for (const collectionPath of paths) {
    const collectionName = collectionPath.split('/')[1];
    assert.ok(
      rulesContent.includes(`match /${collectionName}/`),
      `Missing firestore.rules match block for blueprint collection: ${collectionName}`
    );
  }
});

test('Core inventory writes are restricted to active inventory roles', () => {
  const productsBlock = rulesContent.match(/match\s+\/products\/\{productId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  const movementsBlock = rulesContent.match(/match\s+\/stock_movements\/\{movementId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  const departmentsBlock = rulesContent.match(/match\s+\/departments\/\{deptId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';
  const managersBlock = rulesContent.match(/match\s+\/managers\/\{managerId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';

  assert.match(rulesContent, /function\s+isActiveUser\(\)/);
  assert.match(rulesContent, /function\s+hasInventoryPermission\(permission\)/);
  assert.match(productsBlock, /allow\s+create:\s*if\s+hasInventoryPermission\('createStockItems'\)/);
  assert.match(productsBlock, /hasInventoryPermission\('editStockItems'\)/);
  assert.match(productsBlock, /hasLinkedMovement\(productId\)/);
  assert.match(movementsBlock, /hasLinkedProductUpdate\(incoming\(\)\)/);
  assert.match(movementsBlock, /hasInventoryPermission\('receiveStock'\)/);
  assert.match(movementsBlock, /hasInventoryPermission\('issueStock'\)/);
  assert.match(departmentsBlock, /allow\s+create,\s*update:\s*if\s+isSuperiorAdmin\(\)/);
  assert.match(managersBlock, /allow\s+create,\s*update:\s*if\s+isSuperiorAdmin\(\)/);
  assert.doesNotMatch(productsBlock, /allow\s+(create|update):\s*if\s+isSignedIn\(\)/);
});

test('Adjustment requests are scoped to their requester outside the admin role', () => {
  const requestsBlock = rulesContent.match(/match\s+\/adjustment_requests\/\{requestId\}\s*\{[\s\S]*?\n\s{4}\}/)?.[0] ?? '';

  assert.match(requestsBlock, /allow\s+get:\s*if\s+isActiveUser\(\)[\s\S]*?isSuperiorAdmin\(\)\s*\|\|\s*existing\(\)\.requesterUid\s*==\s*request\.auth\.uid/);
  assert.match(requestsBlock, /allow\s+list:\s*if\s+isActiveUser\(\)[\s\S]*?isSuperiorAdmin\(\)\s*\|\|\s*existing\(\)\.requesterUid\s*==\s*request\.auth\.uid/);
});
