import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { linkToken } from "../lib/link-token.ts";

const pattern = /^[A-Za-z0-9_-]{43}$/;

test("removes backslashes a mail viewer added before underscores", () => {
  const token = "Ab_cdefghijklmnopqrstuvwxyz0123456789-ABC_D";
  assert.equal(linkToken(token.replace(/_/g, "\\_")), token);
  assert.match(linkToken(token.slice(0, 2) + "\\" + token.slice(2)), pattern);
});

test("keeps generated tokens unchanged", () => {
  for (let i = 0; i < 200; i++) {
    const token = randomBytes(32).toString("base64url");
    assert.equal(linkToken(token), token);
  }
});

test("ignores missing and repeated query values", () => {
  assert.equal(linkToken(undefined), undefined);
  assert.equal(linkToken(["a", "b"]), undefined);
});

test("does not turn other invalid input into a token", () => {
  assert.doesNotMatch(linkToken("not a token") ?? "", pattern);
  assert.doesNotMatch(linkToken("%5C" + "a".repeat(43)) ?? "", pattern);
});
