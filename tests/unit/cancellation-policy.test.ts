import { describe, expect, it } from "vitest"
import {
  cancellationPolicySchema,
  evaluateCancellation,
  policyFrom,
  type CancellationPolicy,
} from "@/lib/policy/cancellation"

const H = 60 * 60 * 1000
const D = 24 * H
const base: CancellationPolicy = cancellationPolicySchema.parse({
  cancelWindowHours: 24,
  bookingCutoffHours: 2,
})
const start = new Date("2026-12-10T12:00:00.000Z")
const at = (msBefore: number) => new Date(start.getTime() - msBefore)

describe("cancellation window (E3-S2-01)", () => {
  it("is allowed while more than the window is left, and refused at exactly the window", () => {
    expect(
      evaluateCancellation({
        now: at(24 * H + 1),
        startAt: start,
        fulfilled: false,
        policy: base,
      })
    ).toMatchObject({ allowed: true, refundPercent: 100 })
    expect(
      evaluateCancellation({
        now: at(24 * H),
        startAt: start,
        fulfilled: false,
        policy: base,
      })
    ).toEqual({ allowed: false, reason: "WINDOW_CLOSED" })
  })

  it("refuses after the start, and refuses a fulfilled item at any time", () => {
    expect(
      evaluateCancellation({
        now: at(-H),
        startAt: start,
        fulfilled: false,
        policy: base,
      })
    ).toEqual({ allowed: false, reason: "STARTED" })
    expect(
      evaluateCancellation({
        now: at(10 * D),
        startAt: start,
        fulfilled: true,
        policy: base,
      })
    ).toEqual({ allowed: false, reason: "FULFILLED" })
  })

  it("counts in UTC across the British summer time change (CR-6): 24 UTC hours is 24 hours", () => {
    // 28 March 2026 to 29 March 2026: the clocks go forward in London on the 29th.
    const bstStart = new Date("2026-03-29T12:00:00.000Z")
    const now = new Date("2026-03-28T12:00:00.000Z")

    expect(
      evaluateCancellation({
        now,
        startAt: bstStart,
        fulfilled: false,
        policy: base,
      })
    ).toEqual({ allowed: false, reason: "WINDOW_CLOSED" })
    expect(
      evaluateCancellation({
        now: new Date(now.getTime() - 1),
        startAt: bstStart,
        fulfilled: false,
        policy: base,
      })
    ).toMatchObject({ allowed: true })
  })
})

describe("refund tiers by days before the start (E3-S2-01, D4)", () => {
  const tiered = cancellationPolicySchema.parse({
    cancelWindowHours: 24,
    refundTiers: [
      { minDaysBefore: 7, refundPercent: 100 },
      { minDaysBefore: 3, refundPercent: 50 },
    ],
  })

  it("gives the share of the highest tier reached by whole days left", () => {
    const pct = (days: number) =>
      evaluateCancellation({
        now: at(days * D + 5 * H),
        startAt: start,
        fulfilled: false,
        policy: tiered,
      })

    expect(pct(10)).toMatchObject({ refundPercent: 100, wholeDaysBefore: 10 })
    expect(pct(7)).toMatchObject({ refundPercent: 100 })
    expect(pct(6)).toMatchObject({ refundPercent: 50 })
    expect(pct(3)).toMatchObject({ refundPercent: 50 })
  })

  it("gives 0% when no tier applies (inside the window but before the first tier)", () => {
    const onlyLate = cancellationPolicySchema.parse({
      cancelWindowHours: 24,
      refundTiers: [{ minDaysBefore: 7, refundPercent: 80 }],
    })

    expect(
      evaluateCancellation({
        now: at(2 * D),
        startAt: start,
        fulfilled: false,
        policy: onlyLate,
      })
    ).toMatchObject({ allowed: true, refundPercent: 0 })
  })
})

describe("policy input limits (D4 platform bounds)", () => {
  it("applies the defaults and refuses values outside the platform bounds", () => {
    expect(cancellationPolicySchema.parse({})).toEqual({
      cancelWindowHours: 24,
      bookingCutoffHours: 2,
      refundTiers: [],
    })
    expect(
      cancellationPolicySchema.safeParse({ cancelWindowHours: 721 }).success
    ).toBe(false)
    expect(
      cancellationPolicySchema.safeParse({ bookingCutoffHours: 169 }).success
    ).toBe(false)
  })

  it("refuses two tiers with the same number of days, and a share over 100", () => {
    expect(
      cancellationPolicySchema.safeParse({
        refundTiers: [
          { minDaysBefore: 3, refundPercent: 50 },
          { minDaysBefore: 3, refundPercent: 20 },
        ],
      }).success
    ).toBe(false)
    expect(
      cancellationPolicySchema.safeParse({
        refundTiers: [{ minDaysBefore: 3, refundPercent: 101 }],
      }).success
    ).toBe(false)
  })

  it("reads a stored policy, and falls back to the defaults for an unreadable one", () => {
    expect(policyFrom({ cancelWindowHours: 48 }).cancelWindowHours).toBe(48)
    expect(policyFrom("nonsense").cancelWindowHours).toBe(24)
  })
})
