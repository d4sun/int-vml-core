# Runbook: Stripe webhooks, replay and reconciliation

For whoever is on call. It describes what the app does, what to look at, and the
safe steps. Each claim points at the code that makes it true.

## Logs

Logs are one JSON object per line (`lib/observability/log.ts`), with `time`,
`level` and `event`. The events to filter on:

| `event`                 | Written when                                    | Fields                                                    |
| ----------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| `stripe_webhook_failed` | a Stripe event's handler threw (Stripe retries) | `message`, `errorName`, `errorMessage`, `eventId`, `type` |
| `job_failed`            | a background job threw                          | `message`, `errorName`, `errorMessage`, plus job fields   |
| `job`                   | a background job reported progress              | `message`, plus job fields                                |

Errors are reduced to a name and a message: no stack and no payload is logged.

## Stripe webhooks

Endpoint: `/api/webhooks/stripe` (`lib/webhooks/stripe.ts`).

- A bad signature answers 400 and changes nothing.
- An event type nobody handles answers 200 and is not stored.
- Each event id is recorded once, in the same transaction as its handler.
  A second delivery answers 200 with `duplicate` and changes nothing.
- A handler that throws rolls the whole event back and answers 500, so Stripe
  retries it later. Handlers that wait for something to be written first
  (a payment, a refund or a dispute that we have not recorded yet) throw on
  purpose, so the retry lands after our write.

### Replaying an event

Stripe can resend any event from its dashboard (Developers → Events → Resend).
Replaying is safe: a delivery we already processed is `duplicate` and does
nothing, and a delivery that failed earlier is processed now.

1. Find the event in Stripe and note its id and type.
2. Check the `WebhookEvent` table for the id. A row means it was processed.
3. Resend it from the dashboard. Expect `200` with `processed` (or `duplicate`).
4. If it answers `500` again, read the `stripe_webhook_failed` log line for
   that `eventId`. The `errorMessage` names the missing record.

## Reconciliation of vendor transfers

The job `transfer.reconcile` runs every 10 minutes (`lib/jobs/schedules.ts`,
`lib/services/transfer-reconciliation.ts`).

- Every failed send writes a `transfer.failed` audit row. The job counts those
  rows per transfer.
- A failed transfer with fewer than 3 failures is reset to pending and sent
  again, through the same keyed path as the first send, so it cannot be paid twice.
- At 3 failures the job writes one `transfer.unresolved` audit row and stops.
  The transfer stays `failed`, and it shows as failed in the ledger.

To look at them: `/admin/ledger` (filter by kind `transfer`), or the audit log
for `transfer.unresolved`. Fix the cause (for example, the vendor's payout
setup or a suspended vendor), then decide with the owner whether to send it
again. Sending again means putting the transfer back to `pending`; nothing in
the app does that automatically once it is flagged.

## Refunds that need attention

A refund's reversal can be blocked when the vendor's balance cannot cover it.
The visitor is still refunded, and the refund stays `pending`.

- The audit log has `refund.reversal_blocked` for it.
- `/admin/bookings/[id]` shows the refund with a "could not cover the reversal"
  notice and a **Retry reversal** button. Top up the vendor, then retry.
  Retrying uses the same keys, so it cannot send the reversal twice.

## Disputes

`/admin/disputes` lists chargebacks recorded from `charge.dispute.*` events.
A dispute does not move money or change the booking; it is handled in Stripe.

## Jobs

| Job                  | Schedule         | What it does                              |
| -------------------- | ---------------- | ----------------------------------------- |
| `booking.cleanup`    | every 5 minutes  | cancels unpaid bookings past their window |
| `transfer.settle`    | every minute     | sends pending vendor transfers            |
| `transfer.reconcile` | every 10 minutes | retries failed transfers, up to 3 sends   |

`email.send` and `hold.expire` log `job_failed` when they throw. The periodic
jobs above do not write to this log yet: a failure there is kept in pg-boss's
own schema (its job state), so look there for a stuck or failing periodic job.

## Configuration

- `TRUSTED_PROXY_CIDRS`: the address of the reverse proxy in front of the app
  (for example Traefik or Coolify). Without it, rate limits cannot tell visitors
  apart. See `.env.example`.

## Not set up

- **Error tracking (Sentry or similar):** no hook is configured. The structured
  log lines above are the only error record until a decision is made about it.
- **Real Stripe test mode:** the webhook and refund shapes are checked against
  the in-memory fake. Confirm them with a Stripe test account before relying on
  them.
