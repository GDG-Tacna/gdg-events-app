"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { teamDeps } from "@/app-shell/composition/admin.server";
import { certificateDeps } from "@/app-shell/composition/certificates.server";
import { getSession } from "@/app-shell/guards";
import { mayEdit } from "@/app-shell/permissions.server";
import {
  isManagedRole,
  type ChangeRoleActionResult,
  type DemoteStaffActionResult,
  type ManagedRole,
} from "@/features/admin";
import { grantRole, revokeRole, type Actor } from "@/features/admin/server";
import { validateRecipientName } from "@/features/certificates";
import { FEATURES } from "@/shared/config/features";
import { ROUTES } from "@/shared/config/routes";

const emailSchema = z.string().max(254);
const recognitionChoiceSchema = z.enum(["volunteer", "sponsor", "none"]);
const grantSchema = z.object({
  email: emailSchema,
  role: z.custom<ManagedRole>(isManagedRole),
});
const revokeSchema = z.object({
  email: emailSchema,
  preserveRecognition: recognitionChoiceSchema.optional(),
  certificateDisplayName: z.string().max(90).nullable().optional(),
});
const demoteStaffSchema = z.object({
  entries: z
    .array(
      z.object({
        email: emailSchema,
        recognition: recognitionChoiceSchema,
        displayName: z.string().max(90).nullable().optional(),
      }),
    )
    .min(1)
    .max(200),
});

/**
 * Server Actions behind the team screen. They are public endpoints: the flag, the session and the
 * input are checked here, and the actor always comes from the verified session. The use case checks
 * the admin role again, so the rule does not depend on this wrapper alone.
 */
type TeamActionFailure = Extract<ChangeRoleActionResult, { ok: false }>;

async function actor(): Promise<Actor | TeamActionFailure> {
  if (!FEATURES.admin) return { ok: false, code: "disabled" };
  const session = await getSession();
  if (!session) return { ok: false, code: "unauthenticated" };
  if (session.role !== "admin" || !(await mayEdit(session, "team"))) return { ok: false, code: "forbidden" };
  // Least privilege when the scope is somehow missing.
  return { uid: session.uid, role: session.role, adminScope: session.adminScope ?? "edition" };
}

const isFailure = (value: unknown): value is TeamActionFailure =>
  typeof value === "object" && value !== null && "ok" in value;

async function persistRecognitionIfRequested(
  email: string,
  choice: "volunteer" | "sponsor" | "none" | undefined,
  rawDisplayName: string | null | undefined,
): Promise<{ ok: true; preserved: boolean } | { ok: false; code: "unknown" }> {
  if (choice !== "volunteer" && choice !== "sponsor") return { ok: true, preserved: false };
  if (!certificateDeps.recognitions) return { ok: true, preserved: false };

  let displayNames: Partial<Record<"volunteer" | "sponsor", string>> | undefined;
  if (typeof rawDisplayName === "string" && rawDisplayName.trim() !== "") {
    const checked = validateRecipientName(rawDisplayName, "organization");
    if (checked.ok) displayNames = { [choice]: checked.value };
  }

  const saved = await certificateDeps.recognitions.addRoles({
    email: email.trim().toLowerCase(),
    roles: [choice],
    displayNames,
    now: teamDeps.now(),
  });
  return saved.ok ? { ok: true, preserved: true } : { ok: false, code: "unknown" };
}

export async function grantRoleAction(input: { email: string; role: string }): Promise<ChangeRoleActionResult> {
  const who = await actor();
  if (isFailure(who)) return who;

  const parsed = grantSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid-email" };

  const result = await grantRole(teamDeps, who, parsed.data);
  return result.ok ? { ok: true, member: result.value } : { ok: false, code: result.error.code };
}

export async function revokeRoleAction(input: {
  email: string;
  preserveRecognition?: "volunteer" | "sponsor" | "none";
  certificateDisplayName?: string | null;
}): Promise<ChangeRoleActionResult> {
  const who = await actor();
  if (isFailure(who)) return who;

  const parsed = revokeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid-email" };

  const savedRecognition = await persistRecognitionIfRequested(
    parsed.data.email,
    parsed.data.preserveRecognition,
    parsed.data.certificateDisplayName,
  );
  if (!savedRecognition.ok) return { ok: false, code: "unknown" };

  const result = await revokeRole(teamDeps, who, { email: parsed.data.email });
  if (!result.ok) return { ok: false, code: result.error.code };

  if (savedRecognition.preserved) {
    revalidatePath(ROUTES.adminCertificatesRoles);
    revalidatePath(ROUTES.certificates);
  }
  return { ok: true, member: result.value };
}

/**
 * Transitions one or more edition staff members back to cadets (`attendee`) while optionally preserving
 * their persistent certificate recognition (`volunteer` or `sponsor`, plus optional sponsor brand name).
 */
export async function demoteStaffAction(input: {
  entries: ReadonlyArray<{ email: string; recognition: "volunteer" | "sponsor" | "none"; displayName?: string | null }>;
}): Promise<DemoteStaffActionResult> {
  const who = await actor();
  if (isFailure(who)) return who;

  const parsed = demoteStaffSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid-email" };

  let demoted = 0;
  let preserved = 0;
  const failed: string[] = [];

  for (const entry of parsed.data.entries) {
    const saved = await persistRecognitionIfRequested(entry.email, entry.recognition, entry.displayName);
    if (!saved.ok) {
      failed.push(entry.email);
      continue;
    }
    const revoked = await revokeRole(teamDeps, who, { email: entry.email });
    if (!revoked.ok) {
      failed.push(entry.email);
      continue;
    }
    demoted += 1;
    if (saved.preserved) preserved += 1;
  }

  if (demoted > 0) {
    await teamDeps.audit.append({
      action: "team.staff-demoted",
      actorUid: who.uid,
      targetUid: "staff-batch",
      details: { demoted: String(demoted), preserved: String(preserved), failed: String(failed.length) },
      at: teamDeps.now(),
    });
    revalidatePath(ROUTES.adminTeam);
    revalidatePath(ROUTES.adminCertificatesRoles);
    revalidatePath(ROUTES.certificates);
  }

  return { ok: true, demoted, preserved, failed };
}
