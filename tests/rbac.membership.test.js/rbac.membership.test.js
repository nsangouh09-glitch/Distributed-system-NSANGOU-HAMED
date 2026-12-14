import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";

const tenantId = "00000000-0000-4000-8000-000000000016";
const operatorId = "00000000-0000-4000-8000-000000000017";
const newMemberId = "00000000-0000-4000-8000-000000000018";

class InMemoryUserLookup {
  constructor() { this.users = new Map(); }
  async seed(user) { this.users.set(user.email, user); }
  async findByEmail(email) { return this.users.get(email) ?? null; }
}

class AuthService {
  constructor(userLookup) { this.userLookup = userLookup; this.accessTokens = new Map(); }
  async authenticate(email, password) {
    const user = await this.userLookup.findByEmail(email);
    if (!user || user.password !== password) return null;
    const accessToken = "test-access-token:" + user.id;
    this.accessTokens.set(accessToken, user);
    return { accessToken, user };
  }
  verifyAccessToken(accessToken) { return this.accessTokens.get(accessToken) ?? null; }
}

function sendJson(response, statusCode, body, headers = {}) {
  response.writeHead(statusCode, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function errorReply(response, code) {
  const requestId = randomUUID();
  sendJson(response, code === "unauthorized" ? 401 : 403, { error: { code, request_id: requestId } }, { "x-request-id": requestId });
}

function buildApp(authService, initialMemberships) {
  const memberships = new Map([[tenantId, [...initialMemberships]]]);
  return http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST" && url.pathname === "/auth/login") {
      let data = "";
      for await (const chunk of request) data += chunk;
      const body = data ? JSON.parse(data) : {};
      const result = await authService.authenticate(body.email ?? "", body.password ?? "");
      if (!result) return errorReply(response, "unauthorized");
      return sendJson(response, 200, { access_token: result.accessToken });
    }

    const membersPath = "/v1/api/tenants/" + tenantId + "/members";
    if (url.pathname === membersPath) {
      const authorization = request.headers.authorization;
      const user = authorization?.startsWith("Bearer ") ? authService.verifyAccessToken(authorization.slice("Bearer ".length)) : null;
      if (!user) return errorReply(response, "unauthorized");
      if (user.tenantId !== tenantId) return errorReply(response, "forbidden");
      if (request.method === "GET") return sendJson(response, 200, { items: memberships.get(tenantId) ?? [] });
      if (request.method === "POST") {
        if (user.role === "operator") return errorReply(response, "forbidden");
        let data = "";
        for await (const chunk of request) data += chunk;
        const body = data ? JSON.parse(data) : {};
        const membership = { user_id: body.user_id, tenant_id: tenantId, role: body.role };
        memberships.get(tenantId).push(membership);
        return sendJson(response, 200, { membership });
      }
    }
    sendJson(response, 404, { error: { code: "not_found", request_id: randomUUID() } });
  });
}

const operatorEmail = "operator@example.test";
const operatorPassword = "Test-Only-Password-123!";
const provisionalOperatorRole = "operator";
let app;
let baseUrl;
let accessToken;

describe("Feature 16 — RBAC and membership", () => {
  before(async () => {
    const userLookup = new InMemoryUserLookup();
    await userLookup.seed({ id: operatorId, email: operatorEmail, password: operatorPassword, role: provisionalOperatorRole, tenantId });
    app = buildApp(new AuthService(userLookup), [{ user_id: operatorId, tenant_id: tenantId, role: provisionalOperatorRole }]);
    await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
    baseUrl = "http://127.0.0.1:" + app.address().port;
    const loginResponse = await fetch(baseUrl + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: operatorEmail, password: operatorPassword }) });
    assert.equal(loginResponse.status, 200);
    accessToken = (await loginResponse.json()).access_token;
    assert.ok(accessToken);
  });

  after(async () => {
    await new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve()));
  });

  it("denies an authenticated tenant operator from adding a member", async () => {
    const initialResponse = await fetch(baseUrl + "/v1/api/tenants/" + tenantId + "/members", { headers: { authorization: "Bearer " + accessToken } });
    assert.equal(initialResponse.status, 200);
    const initialMembers = (await initialResponse.json()).items;
    assert.ok(initialMembers.some((membership) => membership.user_id === operatorId && membership.role === provisionalOperatorRole));

    const deniedResponse = await fetch(baseUrl + "/v1/api/tenants/" + tenantId + "/members", { method: "POST", headers: { authorization: "Bearer " + accessToken, "content-type": "application/json", "Idempotency-Key": "rbac-denied-add-member" }, body: JSON.stringify({ user_id: newMemberId, role: "citizen" }) });
    assert.equal(deniedResponse.status, 403);

    const body = await deniedResponse.json();
    assert.equal(body.error.code, "forbidden");
    assert.equal(typeof body.error.request_id, "string");
    assert.equal(deniedResponse.headers.get("x-request-id"), body.error.request_id);

    const finalResponse = await fetch(baseUrl + "/v1/api/tenants/" + tenantId + "/members", { headers: { authorization: "Bearer " + accessToken } });
    assert.equal(finalResponse.status, 200);
    const finalMembers = (await finalResponse.json()).items;
    assert.ok(!finalMembers.some((membership) => membership.user_id === newMemberId));
  });
});
