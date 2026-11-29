import type { Metadata } from "next"
import { ReviewDecisionForm } from "@/components/admin/review-decision-form"
import { SurfaceShell } from "@/components/surface-shell"
import { enforceSurface } from "@/lib/auth/enforce-surface"
import { listPendingReviews } from "@/lib/services/review-moderation"
import { moderateReviewAction } from "./actions"

export const metadata: Metadata = { title: "Reviews" }

const when = (date: Date) =>
  date.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    dateStyle: "medium",
  })

export default async function AdminReviewsPage() {
  await enforceSurface("admin", "/admin/reviews")

  const queue = await listPendingReviews()

  return (
    <SurfaceShell eyebrow="Admin · Reviews" title="Reviews to approve">
      <p className="text-sm text-muted-foreground">
        Reviews appear on their listing only once approved. A decision is final.
      </p>

      {queue.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          No reviews are waiting.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">
          {queue.map((r) => (
            <li key={r.id} className="space-y-2 p-4">
              <p className="font-semibold text-vml-ink">
                {r.listingTitle} · {r.vendorName} · {r.rating}/5
              </p>
              <p className="text-sm text-muted-foreground">
                {r.visitorName} ({r.visitorEmail}) · {when(r.createdAt)}
              </p>
              {r.body ? (
                <p className="text-sm whitespace-pre-line text-vml-ink">
                  {r.body}
                </p>
              ) : null}
              <ReviewDecisionForm
                reviewId={r.id}
                action={moderateReviewAction}
              />
            </li>
          ))}
        </ul>
      )}
    </SurfaceShell>
  )
}
