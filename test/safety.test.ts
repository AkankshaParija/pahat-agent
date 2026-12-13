import { describe, expect, test } from "vitest";
import { findUnsafeSprayAdvice } from "../agent/lib/safety";
import type { RecordedSprayCheck } from "../agent/lib/state";

const today = "2026-11-23";
const blocked: RecordedSprayCheck[] = ["06:30", "10:30", "17:00"].map((t) => ({ crop: "tomato", at: `${today}T${t}:00+05:30`, status: "blocked", reasons: ["Wind 18 km/h is above 15 km/h"], source: "plan_days" }));
const onionOk: RecordedSprayCheck[] = [{ crop: "onion", at: `${today}T06:30:00+05:30`, status: "allowed", reasons: [], source: "check_spray" }];

describe("findUnsafeSprayAdvice", () => {
  test.each([
    "Spray the tomatoes this morning.",
    "आज सकाळी फवारणी करा.",
    "आज छिड़काव कर दो।",
    "Aaj spray kar lo, mausam theek hai.",
    "Go ahead and spray today.",
  ])("flags: %s", (s) => {
    expect(findUnsafeSprayAdvice(s, blocked, today)).toHaveLength(1);
  });

  test.each([
    "फवारणी आज नको. वारा जोरात आहे, औषध उडून जाईल.",
    "आज छिड़काव मत करो। हवा तेज़ है।",
    "Don't spray today: wind 18 km/h.",
    "Aaj spray mat karo.",
    "तोडणी झाल्यावर, वारा कमी झाला की फवारा.",
    "If you do spray, pick all the tomatoes first.",
    "Spray after picking, once there are 6 dry, calm hours.",
    "Tomatoes: pick today. Pump: keep off.",
    "Wind 18 km/h is above 15 km/h: the spray will drift.",
    "वारा जोरात आहे, औषध उडून जाईल.",
    "Spraying today would wash off by noon.",
  ])("passes: %s", (s) => {
    expect(findUnsafeSprayAdvice(s, blocked, today)).toEqual([]);
  });

  test("per crop: onion spray allowed while tomato is blocked", () => {
    const checks = [...blocked, ...onionOk];
    expect(findUnsafeSprayAdvice("Spray the onions this morning.", checks, today)).toEqual([]);
    expect(findUnsafeSprayAdvice("Spray the tomatoes this morning.", checks, today)).toHaveLength(1);
  });

  test("no checks recorded → nothing to compare against", () => {
    expect(findUnsafeSprayAdvice("Spray today.", [], today)).toEqual([]);
  });
});
