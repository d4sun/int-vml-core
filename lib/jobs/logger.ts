import { errorFields, logEvent, type LogFields } from "@/lib/observability/log"
export type JobLogMeta = Record<string, unknown>

export interface JobLogger {
  info(message: string, meta?: JobLogMeta): void
  error(message: string, error?: unknown, meta?: JobLogMeta): void
}

export const consoleJobLogger: JobLogger = {
  info(message, meta) {
    logEvent("info", "job", { message, ...pickFields(meta) })
  },
  error(message, error, meta) {
    logEvent("error", "job_failed", {
      message,
      ...errorFields(error),
      ...pickFields(meta),
    })
  },
}

function pickFields(meta: JobLogMeta | undefined): LogFields {
  const out: LogFields = {}
  for (const [key, value] of Object.entries(meta ?? {})) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[key] = value
    }
  }

  return out
}

/** Test double: keeps worker output out of the test report. */
export const silentJobLogger: JobLogger = {
  info() {},
  error() {},
}
