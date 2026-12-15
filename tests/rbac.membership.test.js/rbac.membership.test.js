import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const tenantId = '00000000-0000-4000-8000-000000000016';
const adminId = '00000000-0000-4000-8000-000000000017';
const operatorId = '00000000-0000-4000-8000-000000000018';
const newMemberId = '00000000-0000-0000-0000-000000000019';

function authorizeMembershipChange({ caller, tenant, action }) {
  if (caller.tenantId !== tenant) return { status: 403, body: { error: { code: 'forbidden', request_id: 'contract-request-id' } } };
  if (action !== 'add-member') return { status: 400, body: { error: { code: 'bad_request', request_id: 'contract-request-id' } } };
  if (caller.role !== 'admin') return { status: 403, body: { error: { code: 'forbidden', request_id: 'contract-request-id' } } };
  return { status: 201, headers: { location: '/v1/api/tenants/' + tenant + '/members/' + newMemberId } };
}

describe('Feature 16 — RBAC membership contract', () => {
  it('allows an authenticated tenant admin to add a member', () => {
    const result = authorizeMembershipChange({ caller: { id: adminId, tenantId, role: 'admin' }, tenant: tenantId, action: 'add-member' });
    assert.equal(result.status, 201);
    assert.equal(result.headers.location, '/v1/api/tenants/' + tenantId + '/members/' + newMemberId);
  });

  it('denies an authenticated tenant operator from adding a member', () => {
    const result = authorizeMembershipChange({ caller: { id: operatorId, tenantId, role: 'operator' }, tenant: tenantId, action: 'add-member' });
    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, 'forbidden');
    assert.equal(typeof result.body.error.request_id, 'string');
  });

  it('denies a tenant mismatch before evaluating the membership write', () => {
    const result = authorizeMembershipChange({ caller: { id: operatorId, tenantId, role: 'operator' }, tenant: '00000000-0000-4000-8000-000000000099', action: 'add-member' });
    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, 'forbidden');
  });
});
