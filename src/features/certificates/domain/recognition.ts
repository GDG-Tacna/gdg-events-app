import { err, ok, type Result } from "@/shared/lib/result";
import { certificateError, type CertificateError } from "./error";
import { validateRecipientName } from "./name";

/** Persistent per-edition recognition roles used for certificate eligibility even after operational staff roles end. */
export const CERTIFICATE_RECOGNITION_ROLES = ["volunteer", "sponsor", "organizer"] as const;
export type CertificateRecognitionRole = (typeof CERTIFICATE_RECOGNITION_ROLES)[number];

export const isCertificateRecognitionRole = (value: unknown): value is CertificateRecognitionRole =>
  typeof value === "string" && (CERTIFICATE_RECOGNITION_ROLES as readonly string[]).includes(value);

/** One person's persistent recognition record in a given edition (`events/{eventId}/certificateRoles/{encodedEmail}`). */
export interface CertificateRecognitionEntry {
  email: string;
  roles: readonly CertificateRecognitionRole[];
  /** Optional suggested certificate name per recognition role (e.g. `{ sponsor: "Louis3D" }`). */
  displayNames: Partial<Record<CertificateRecognitionRole, string>>;
  updatedAt: Date;
}

export interface ValidatedRecognitionInput {
  email: string;
  roles: CertificateRecognitionRole[];
  displayNames: Partial<Record<CertificateRecognitionRole, string>>;
}

const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeRecognitionEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && SIMPLE_EMAIL.test(email) ? email : null;
}

/** Validates a single recognition role assignment (email, at least one role, optional display names per role). */
export function validateRecognitionInput(input: {
  email: string;
  roles: readonly unknown[];
  displayNames?: Readonly<Record<string, string | null | undefined>>;
}): Result<ValidatedRecognitionInput, CertificateError> {
  const email = normalizeRecognitionEmail(input.email);
  if (!email) return err(certificateError("invalid-eligibility"));

  if (!Array.isArray(input.roles) || !input.roles.every(isCertificateRecognitionRole)) {
    return err(certificateError("invalid-eligibility"));
  }
  const roles = CERTIFICATE_RECOGNITION_ROLES.filter((role) => input.roles.includes(role));
  if (roles.length === 0) return err(certificateError("invalid-eligibility"));

  const displayNames: Partial<Record<CertificateRecognitionRole, string>> = {};
  if (input.displayNames) {
    for (const role of roles) {
      const rawName = input.displayNames[role];
      if (typeof rawName !== "string" || rawName.trim() === "") continue;
      const checked = validateRecipientName(rawName, "organization");
      if (!checked.ok) return err(certificateError("invalid-recipient-name"));
      displayNames[role] = checked.value;
    }
  }

  return ok({ email, roles, displayNames });
}

/**
 * Parses lines in the format `email@example.com` or `email@example.com - Display Name` / `email@example.com, Display Name`.
 * Used for quick bulk import of volunteers, sponsors (with brand names), or organizers.
 */
export function parseRecognitionBatch(raw: string): {
  entries: Array<{ email: string; displayName: string | null }>;
  invalid: string[];
} {
  const seen = new Map<string, { email: string; displayName: string | null }>();
  const invalid: string[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Support: "email@x.com (Louis3D)", "email@x.com - Louis3D", "email@x.com, Louis3D", "email@x.com\tLouis3D", or plain "email@x.com".
    const parenMatch = /^([^\s@]+@[^\s@]+\.[^\s@]{2,})\s*\(([^)]+)\)\s*$/i.exec(line);
    let rawEmail: string;
    let rawDisplayName: string | null = null;
    if (parenMatch) {
      rawEmail = parenMatch[1];
      rawDisplayName = parenMatch[2].trim() || null;
    } else {
      const sepMatch = /^([^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,})(?:\s*(?:[-,;\t]|–|—)\s*(.+))?$/i.exec(line);
      if (!sepMatch) {
        invalid.push(line);
        continue;
      }
      rawEmail = sepMatch[1];
      rawDisplayName = sepMatch[2]?.trim() || null;
    }

    const email = normalizeRecognitionEmail(rawEmail);
    if (!email) {
      invalid.push(line);
      continue;
    }
    seen.set(email, { email, displayName: rawDisplayName });
  }

  return { entries: [...seen.values()], invalid };
}
