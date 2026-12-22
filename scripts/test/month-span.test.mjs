// lib/date.ts formatMonthSpan: a group's date range in months, as the mini
// timeline's date column draws it at a phone's width. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { formatMonthSpan } from "../../lib/date.ts";

const at = (iso) => Date.parse(iso) / 1000;

test("one month: the month and year", () => {
  assert.equal(formatMonthSpan(at("2026-02-05T10:00:00Z"), at("2026-02-19T10:00:00Z")), "Feb '26");
});

test("one year: two months, the year once", () => {
  assert.equal(formatMonthSpan(at("2026-02-05T10:00:00Z"), at("2026-11-19T10:00:00Z")), "Feb \u2013 Nov '26");
});

test("across a year: the year on both ends", () => {
  assert.equal(formatMonthSpan(at("2025-11-30T10:00:00Z"), at("2026-02-01T10:00:00Z")), "Nov '25 \u2013 Feb '26");
});

test("ends given newest first read oldest first", () => {
  assert.equal(formatMonthSpan(at("2026-11-19T10:00:00Z"), at("2026-02-05T10:00:00Z")), "Feb \u2013 Nov '26");
});
