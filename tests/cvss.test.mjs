import assert from "node:assert/strict";
import { test } from "node:test";
import { cvssBaseScore, cvssVector, parseCvssVector } from "../lib/cvss.ts";

test("CVSS 3.1 calculates impact and rounds base scores up to one decimal", () => {
  const examples = new Map([
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8],
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", 8.8],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", 10],
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:N/A:N", 4.3],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:N/I:N/A:N", 0],
  ]);
  for (const [vector, score] of examples) assert.equal(cvssBaseScore(vector), score, vector);
});

test("CVSS requires eight valid unique base metrics and canonicalizes their order", () => {
  assert.equal(cvssVector({ AV: "N" }), null);
  assert.equal(cvssBaseScore("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/I:H"), null);
  assert.equal(cvssBaseScore("CVSS:4.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"), null);
  assert.equal(cvssBaseScore("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:X/I:H/A:H"), null);
  const vector = "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H";
  const parsed = parseCvssVector("CVSS:3.1/A:H/I:H/C:H/S:U/UI:N/PR:N/AC:L/AV:N");
  assert.ok(parsed);
  assert.equal(cvssVector(parsed), vector);
});
