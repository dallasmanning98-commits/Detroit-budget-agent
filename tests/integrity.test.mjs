import assert from "node:assert/strict";
import test from "node:test";

import { isBudgetPurchaseCandidate, parseCraigslistResults } from "../server.js";

test("filters non-purchase teaser listings from live ranking candidates", () => {
  const rejected = [
    { title: "2026 Toyota Corolla LE Lease Transfer: 31 months remaining", price: 404 },
    { title: "2017 Cadillac XT5 EVERY ONE GET APPROVED 0 DOWN", price: 1 },
    { title: "2008 prius for part or repair", price: 1000 },
    { title: "2004 Honda VT1100 Shadow Sabre Motorcycle", price: 2900 },
  ];

  for (const listing of rejected) {
    assert.equal(isBudgetPurchaseCandidate(listing), false, listing.title);
  }
});

test("keeps ordinary budget vehicle candidates", () => {
  assert.equal(isBudgetPurchaseCandidate({
    title: "2009 Toyota Yaris",
    price: 875,
    location: "Oakland",
  }), true);
});

test("does not parse placeholder examples as source results", () => {
  const html = "<textarea>2006 Toyota Corolla - $2,900 - 138,000 miles - Warren</textarea>";
  assert.deepEqual(parseCraigslistResults(html), []);
});
