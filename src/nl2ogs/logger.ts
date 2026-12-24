/**
 * @fileoverview Lightweight debug logger for NL2OGS workflows.
 * File Set: nl2ogs-observability
 * Responsibilities:
 * - Gate debug logs by environment flag.
 * - Sanitize structured fields before printing.
 * Boundaries:
 * - No persistence or trace aggregation.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeFields(fields: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) {
      continue;
    }
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      sanitized[key] = value;
      continue;
    }
    if (Array.isArray(value)) {
      sanitized[key] = value.slice(0, 8);
      continue;
    }
    if (isRecord(value)) {
      sanitized[key] = "[object]";
      continue;
    }
    sanitized[key] = String(value);
  }
  return sanitized;
}

function isNl2OgsDebugEnabled(): boolean {
  const value = process.env.OGSYSTEM_NL2OGS_DEBUG?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export function logNl2OgsDebug(event: string, fields?: Record<string, unknown>): void {
  if (!isNl2OgsDebugEnabled()) {
    return;
  }
  const payload = fields ? ` ${JSON.stringify(sanitizeFields(fields))}` : "";
  console.error(`[nl2ogs] ${event}${payload}`);
}
