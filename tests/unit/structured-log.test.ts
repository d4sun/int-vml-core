import { describe, expect, it } from "vitest"
import { errorFields, formatLogLine } from "@/lib/observability/log"

describe("structured log lines (X-03)", () => {
  const now = new Date("2026-11-29T12:00:00.000Z")

  it("is one JSON object with a time, a level and an event, plus the fields given", () => {
    const line = JSON.parse(
      formatLogLine("info", "job", { message: "ran", count: 3 }, now)
    )

    expect(line).toEqual({
      time: "2026-11-29T12:00:00.000Z",
      level: "info",
      event: "job",
      message: "ran",
      count: 3,
    })
  })

  it("keeps an error's name and message, and not its stack", () => {
    const error = new TypeError("boom")

    expect(errorFields(error)).toEqual({
      errorName: "TypeError",
      errorMessage: "boom",
    })
    expect(JSON.stringify(errorFields(error))).not.toMatch(/at /)
  })

  it("trims a very long error message", () => {
    expect(errorFields(new Error("x".repeat(1000))).errorMessage).toHaveLength(
      300
    )
  })
})
