// /api/v1 through the app's address: the token goes on, nothing else of the browser's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { v1Headers } from "../src/lib/v1.mjs";

test("v1Headers: the token goes on, nothing else of the browser's", () => {
  const h = v1Headers(new Headers({authorization: "Bearer bc_x", cookie: "hx_session=1", origin: "https://a.b", accept: "*/*", "if-none-match": '"v3"'}));
  assert.equal(h.get("authorization"), "Bearer bc_x");
  assert.equal(h.get("if-none-match"), '"v3"');
  assert.equal(h.get("cookie"), null);
  assert.equal(h.get("origin"), null);
});

test("v1Headers: a body keeps its type and length (writes: POST, PUT with a multipart model)", () => {
  const h = v1Headers(new Headers({authorization: "Bearer bc_x", "content-type": "multipart/form-data; boundary=x", "content-length": "1234", cookie: "a=b"}));
  assert.equal(h.get("content-type"), "multipart/form-data; boundary=x");
  assert.equal(h.get("content-length"), "1234");
  assert.equal(h.get("cookie"), null);
});

// A program can delete a building the API generated through the app's address (fs25map-creator, task #14): the method, the query and the token go on, the answer comes back as it is.
import { readFileSync } from "node:fs";
import { passV1 } from "../src/lib/v1.mjs";

const asked = (method, url, headers = {}) => ({method, nextUrl: new URL(url), headers: new Headers(headers), body: null});
const upstream = (status, body) => { const calls = []; const fetchImpl = async (target, init) => { calls.push({target, init}); return new Response(body === undefined ? null : JSON.stringify(body), {status, headers: {"content-type": "application/json"}}); }; return {calls, fetchImpl}; };

test("passV1: DELETE goes on with the token and the query, with no body, and the answer is passed back unchanged", async () => {
  for (const [status, body] of [[200, {deleted: true, id: "b1"}], [404, {error: "not_found", message: "x"}], [409, {error: "edited", message: "y"}]]) {
    const up = upstream(status, body);
    const res = await passV1(asked("DELETE", "https://app.example/api/v1/buildings/b1?force=true", {authorization: "Bearer bc_w", cookie: "a=b"}), "http://api:8080", up.fetchImpl);
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), body);
    const [{target, init}] = up.calls;
    assert.equal(target, "http://api:8080/api/v1/buildings/b1?force=true");
    assert.equal(init.method, "DELETE");
    assert.equal(init.headers.get("authorization"), "Bearer bc_w");
    assert.equal(init.headers.get("cookie"), null);
    assert.equal(init.body, undefined, "a DELETE has no body");
  }
});

test("passV1: DELETE by folder and source id keeps both in the query", async () => {
  const up = upstream(200, {deleted: true, id: "b2"});
  await passV1(asked("DELETE", "https://app.example/api/v1/buildings?folder=Hallsberg&sourceId=way%2F2", {authorization: "Bearer bc_w"}), "http://api:8080", up.fetchImpl);
  assert.equal(up.calls[0].target, "http://api:8080/api/v1/buildings?folder=Hallsberg&sourceId=way%2F2");
});

test("passV1: POST still carries its body, a refused path is 404 and a dead API is 502", async () => {
  const up = upstream(201, {status: "created"});
  const req = {...asked("POST", "https://app.example/api/v1/buildings", {authorization: "Bearer bc_w"}), body: "stream"};
  await passV1(req, "http://api:8080", up.fetchImpl);
  assert.equal(up.calls[0].init.body, "stream");
  assert.equal(up.calls[0].init.duplex, "half");
  assert.equal((await passV1(asked("DELETE", "https://app.example/elsewhere/v1/buildings"), "http://api:8080", up.fetchImpl)).status, 404);
  assert.equal((await passV1(asked("DELETE", "https://app.example/api/v1/buildings/b1"), "http://api:8080", async () => { throw new Error("down"); })).status, 502);
});

test("the route passes GET, POST, PUT, DELETE and OPTIONS on, and never PATCH (Next answers 405 to it)", () => {
  const src = readFileSync(new URL("../src/app/api/v1/[...path]/route.ts", import.meta.url), "utf8");
  assert.match(src, /export \{ pass as GET, pass as POST, pass as PUT, pass as DELETE, pass as OPTIONS \};/);
  assert.doesNotMatch(src, /as PATCH/);
  assert.match(src, /only a building the API generated/);
});
