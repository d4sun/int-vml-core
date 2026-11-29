import { z } from "zod"

/**
 * A product's cancellation policy (E3-S2-01, decisions D4). Stored as JSON on
 * `Product.policy`. The platform bounds are the limits every vendor's policy
 * must stay within.
 */
export const CANCEL_WINDOW_HOURS = { min: 0, max: 720, default: 24 } as const
export const BOOKING_CUTOFF_HOURS = { min: 0, max: 168, default: 2 } as const
export const MAX_REFUND_TIERS = 10

/** Refund share by how many whole days before the start the visitor cancels. */
export const refundTierSchema = z.strictObject({
  minDaysBefore: z.number().int().min(0).max(365),
  refundPercent: z.number().int().min(0).max(100),
})

export const cancellationPolicySchema = z.strictObject({
  cancelWindowHours: z
    .number()
    .int()
    .min(CANCEL_WINDOW_HOURS.min)
    .max(CANCEL_WINDOW_HOURS.max)
    .default(CANCEL_WINDOW_HOURS.default),
  bookingCutoffHours: z
    .number()
    .int()
    .min(BOOKING_CUTOFF_HOURS.min)
    .max(BOOKING_CUTOFF_HOURS.max)
    .default(BOOKING_CUTOFF_HOURS.default),
  refundTiers: z
    .array(refundTierSchema)
    .max(MAX_REFUND_TIERS)
    .default([])
    .refine(
      (tiers) =>
        new Set(tiers.map((t) => t.minDaysBefore)).size === tiers.length,
      "Each tier needs its own number of days"
    ),
})

export type CancellationPolicy = z.infer<typeof cancellationPolicySchema>
export type RefundTier = z.infer<typeof refundTierSchema>

export type CancellationDecision =
  | { allowed: false; reason: "FULFILLED" | "WINDOW_CLOSED" | "STARTED" }
  | { allowed: true; refundPercent: number; wholeDaysBefore: number }

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Whether a booking item can be cancelled now, and what share is refunded
 * (E3-S2-01). Pure: no database, no clock of its own.
 *
 * - A fulfilled item cannot be cancelled.
 * - Cancelling is allowed only while `now < start − cancelWindow` (strictly).
 *   The comparison is on UTC instants, so British summer time does not move
 *   the window (CR-6).
 * - Without tiers the refund is 100% inside the window (there is nothing
 *   outside it, since cancelling is refused there).
 * - With tiers, the refund is the tier with the largest `minDaysBefore` not
 *   above the whole days left before the start (UTC days, rounded down).
 *   If no tier applies, the refund is 0%.
 */
export function evaluateCancellation(input: {
  now: Date
  startAt: Date
  fulfilled: boolean
  policy: CancellationPolicy
}): CancellationDecision {
  if (input.fulfilled) return { allowed: false, reason: "FULFILLED" }

  const msLeft = input.startAt.getTime() - input.now.getTime()

  if (msLeft <= 0) return { allowed: false, reason: "STARTED" }

  if (msLeft <= input.policy.cancelWindowHours * HOUR_MS) {
    return { allowed: false, reason: "WINDOW_CLOSED" }
  }

  const wholeDaysBefore = Math.floor(msLeft / DAY_MS)

  if (input.policy.refundTiers.length === 0) {
    return { allowed: true, refundPercent: 100, wholeDaysBefore }
  }

  const applicable = input.policy.refundTiers
    .filter((t) => t.minDaysBefore <= wholeDaysBefore)
    .sort((a, b) => b.minDaysBefore - a.minDaysBefore)[0]

  return {
    allowed: true,
    refundPercent: applicable?.refundPercent ?? 0,
    wholeDaysBefore,
  }
}

/** The policy a product uses when it has none stored (or stored without some fields). */
export function policyFrom(raw: unknown): CancellationPolicy {
  const parsed = cancellationPolicySchema.safeParse(raw ?? {})

  return parsed.success ? parsed.data : cancellationPolicySchema.parse({})
}
