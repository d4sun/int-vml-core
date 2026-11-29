/**
 * One structured log line per event, as JSON on stdout (info) or stderr
 * (error), so a log collector can filter by `event` (X-03). Fields are what
 * the caller chooses to pass; errors are reduced to their name and message,
 * so a stack or a provider's payload is not written by accident.
 */
export type LogLevel = "info" | "error"

export type LogFields = Record<
  string,
  string | number | boolean | null | undefined
>

export type LogLine = {
  time: string
  level: LogLevel
  event: string
} & LogFields

export function errorFields(error: unknown): {
  errorName: string
  errorMessage: string
} {
  if (error instanceof Error) {
    return { errorName: error.name, errorMessage: error.message.slice(0, 300) }
  }

  return {
    errorName: "UnknownError",
    errorMessage: String(error).slice(0, 300),
  }
}

/** The JSON line for an event; exported so the format is tested on its own. */
export function formatLogLine(
  level: LogLevel,
  event: string,
  fields: LogFields,
  now: Date = new Date()
): string {
  const line: LogLine = { time: now.toISOString(), level, event, ...fields }

  return JSON.stringify(line)
}

export function logEvent(
  level: LogLevel,
  event: string,
  fields: LogFields = {}
): void {
  const text = formatLogLine(level, event, fields)

  if (level === "error") {
    console.error(text)
  } else {
    console.info(text)
  }
}
