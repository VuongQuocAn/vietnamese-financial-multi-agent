import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formula,
  explanation,
  operandRows,
  publicText,
} from "../lib/reading.ts";
const x = {
  period: "2025",
  value: "-395123456789012345.0700",
  unit: "VND",
  citation: 1,
  label: "Chi phí",
};
const y = { ...x, value: "1.500", period: "2024", citation: 2, scale: "1000" };
const p = { expression: "(x-y)/y*100", display: "−3,10 %", operands: { y, x } };
test("format only, preserve decimal strings, sign, scale and order", () => {
  const tokens = formula(p);
  assert.deepEqual(
    tokens.filter((t) => t.op).map((t) => t.op.citation),
    [1, 2, 2],
  );
  assert.equal(
    tokens.map((t) => t.text).join(""),
    "((−395.123.456.789.012.345,0700) − (1,500 × 1.000)) ÷ (1,500 × 1.000) × 100",
  );
  assert.match(explanation(p), /2024/);
  assert.doesNotMatch(
    explanation({ ...p, expression: "(x-y)/x*100" }),
    /kỳ gốc/,
  );
  assert.equal(formula({ ...p, expression: "x+UNKNOWN" }).length, 0);
});
test("same page or value does not imply same source or period", () => {
  const result = operandRows([
    p,
    p,
    { ...p, operands: { x: { ...x, citation: 3 } } },
  ]);
  assert.equal(result.length, 3);
  assert.equal(result.find((o) => o.citation === 1).unit, "VND");
  assert.deepEqual(result.map((o) => o.period).sort(), [
    "2024",
    "2025",
    "2025",
  ]);
  assert.equal(publicText("DOC766BACA165B3_2025", "Yêu cầu"), "Yêu cầu");
  assert.equal(publicText("Số dư (3,20 %)"), "Số dư (3,20 %)");
});
