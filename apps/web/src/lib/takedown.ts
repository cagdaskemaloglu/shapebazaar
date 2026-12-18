/** Telif/şikâyet bildirimi doğrulaması (saf fonksiyon, birim testli). Kurallar migration 019'daki CHECK'lerle aynı. */
export const TAKEDOWN_ROLES = ["owner", "agent", "other"] as const;
export const TAKEDOWN_REASONS = ["copyright", "trademark", "prohibited", "other"] as const;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TakedownInput {
  modelId: string;
  reporterName: string;
  reporterEmail: string;
  reporterRole: (typeof TAKEDOWN_ROLES)[number];
  reason: (typeof TAKEDOWN_REASONS)[number];
  originalUrl: string | null;
  description: string;
}

export type TakedownValidation = { ok: true; value: TakedownInput } | { ok: false; code: string };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function validateTakedown(body: Record<string, unknown> | null): TakedownValidation {
  if (!body) return { ok: false, code: "INVALID" };
  const modelId = str(body.modelId);
  const reporterName = str(body.reporterName);
  const reporterEmail = str(body.reporterEmail);
  const reporterRole = str(body.reporterRole);
  const reason = str(body.reason);
  const originalUrl = str(body.originalUrl);
  const description = str(body.description);

  if (!UUID_RE.test(modelId)) return { ok: false, code: "INVALID_MODEL" };
  if (reporterName.length < 2 || reporterName.length > 100) return { ok: false, code: "INVALID_NAME" };
  if (!EMAIL_RE.test(reporterEmail) || reporterEmail.length > 200) return { ok: false, code: "INVALID_EMAIL" };
  if (!(TAKEDOWN_ROLES as readonly string[]).includes(reporterRole)) return { ok: false, code: "INVALID_ROLE" };
  if (!(TAKEDOWN_REASONS as readonly string[]).includes(reason)) return { ok: false, code: "INVALID_REASON" };
  if (originalUrl && (!/^https?:\/\/\S+$/i.test(originalUrl) || originalUrl.length > 500)) return { ok: false, code: "INVALID_URL" };
  if (description.length < 10 || description.length > 5000) return { ok: false, code: "INVALID_DESCRIPTION" };
  if (body.sworn !== true) return { ok: false, code: "NOT_SWORN" };

  return {
    ok: true,
    value: {
      modelId, reporterName, reporterEmail,
      reporterRole: reporterRole as TakedownInput["reporterRole"],
      reason: reason as TakedownInput["reason"],
      originalUrl: originalUrl || null,
      description,
    },
  };
}
