// proxy.ts matches /api/* too, so Next buffers request bodies there and cuts them at 10 MB by default: a mod's zip sent to the Go API (which takes up to 64 MB) then arrived broken
// and "Send to map app" did not reach the map. The limit has to be at least what the API takes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the body limit of the proxy is as big as what the API takes (64 MB)", () => {
  const src = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const m = src.match(/proxyClientMaxBodySize:\s*"(\d+)mb"/i);
  assert.ok(m, "proxyClientMaxBodySize is set");
  assert.ok(Number(m[1]) >= 64);
});
