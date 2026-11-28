import { err, ok, type Result } from "@/shared/lib/result";

export const RECIPIENT_NAME_MIN = 4;
export const ORGANIZATION_NAME_RECIPIENT_MIN = 2;
export const RECIPIENT_NAME_MAX = 90;

export const RECIPIENT_NAME_MODES = ["person", "organization"] as const;
export type RecipientNameMode = (typeof RECIPIENT_NAME_MODES)[number];
export const isRecipientNameMode = (value: unknown): value is RecipientNameMode =>
  typeof value === "string" && (RECIPIENT_NAME_MODES as readonly string[]).includes(value);

export type RecipientNameErrorCode = "empty" | "too-short" | "too-long" | "incomplete" | "invalid-characters";

/** Letters of any script, combining marks, spaces, hyphens, apostrophes and dots (e.g. "María J. O'Connor-Pérez"). */
const ALLOWED_PERSON_NAME = /^[\p{L}\p{M}\s.'’-]+$/u;
/** Brand/organization names allow letters, digits, spaces and common commercial punctuation (e.g. "Louis3D", "Tech & Co."). */
const ALLOWED_ORG_NAME = /^[\p{L}\p{M}\p{N}\s.'’&+/(),:-]+$/u;
const HAS_LETTER = /\p{L}/u;
const HAS_ALPHANUMERIC = /[\p{L}\p{N}]/u;

/**
 * Validates and normalizes the name printed on a certificate.
 * - `"person"` (default): requires at least two words (first + last name) and letters only, so people do not
 *   accidentally lock an alias or a single first name.
 * - `"organization"`: allows single-word and alphanumeric brand/company names (e.g. "Louis3D", "3M", "GDG Cloud").
 */
export function validateRecipientName(
  raw: string,
  mode: RecipientNameMode = "person",
): Result<string, RecipientNameErrorCode> {
  const normalized = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (normalized.length === 0) return err("empty");
  const minLength = mode === "organization" ? ORGANIZATION_NAME_RECIPIENT_MIN : RECIPIENT_NAME_MIN;
  if (normalized.length < minLength) return err("too-short");
  if (normalized.length > RECIPIENT_NAME_MAX) return err("too-long");

  if (mode === "organization") {
    if (!ALLOWED_ORG_NAME.test(normalized) || !HAS_ALPHANUMERIC.test(normalized)) return err("invalid-characters");
    return ok(normalized);
  }

  if (!ALLOWED_PERSON_NAME.test(normalized)) return err("invalid-characters");
  const words = normalized.split(" ").filter((word) => HAS_LETTER.test(word));
  if (words.length < 2) return err("incomplete");
  return ok(normalized);
}

/**
 * Picks the best initial name suggestion before the user confirms and locks it:
 * 1) an explicit edition recognition display name (e.g. sponsor brand "Louis3D"),
 * 2) the imported ticket holder's full name,
 * 3) the speaker profile name,
 * 4) the Google account display name.
 */
export function suggestRecipientName(input: {
  recognitionDisplayName?: string | null;
  ticketHolderName?: string | null;
  speakerName?: string | null;
  accountDisplayName?: string | null;
}): string {
  const candidates = [
    input.recognitionDisplayName,
    input.ticketHolderName,
    input.speakerName,
    input.accountDisplayName,
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const cleaned = candidate.normalize("NFC").trim().replace(/\s+/g, " ");
    if (cleaned.length > 0) return cleaned.slice(0, RECIPIENT_NAME_MAX);
  }
  return "";
}
