import "server-only";
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import { getActiveEventId, type ActiveEventResolver } from "@/shared/lib/firebase/active-event";
import { getAdminFirestore } from "@/shared/lib/firebase/admin";
import { CERTIFICATE_ROLES_COLLECTION, eventCollection } from "@/shared/lib/firebase/collections";
import { logServerError } from "@/shared/lib/log";
import { err, ok, type Result } from "@/shared/lib/result";
import type { CertificateRecognitionStore } from "../../domain/ports";
import {
  CERTIFICATE_RECOGNITION_ROLES,
  isCertificateRecognitionRole,
  normalizeRecognitionEmail,
  type CertificateRecognitionEntry,
  type CertificateRecognitionRole,
} from "../../domain/recognition";
import { toDate } from "./certificate.mapper";

export const recognitionDocId = (email: string) => encodeURIComponent(email.trim().toLowerCase());

export function mapRecognitionDoc(docId: string, data: DocumentData | undefined): CertificateRecognitionEntry | null {
  if (!data) return null;
  const rawEmail = typeof data.email === "string" ? data.email : decodeURIComponent(docId);
  const email = normalizeRecognitionEmail(rawEmail);
  if (!email) return null;
  const rawRoles = Array.isArray(data.roles) ? data.roles.filter(isCertificateRecognitionRole) : [];
  const roles = CERTIFICATE_RECOGNITION_ROLES.filter((role) => rawRoles.includes(role));
  if (roles.length === 0) return null;

  const displayNames: Partial<Record<CertificateRecognitionRole, string>> = {};
  if (data.displayNames && typeof data.displayNames === "object") {
    const rawNames = data.displayNames as Record<string, unknown>;
    for (const role of roles) {
      const value = rawNames[role];
      if (typeof value === "string" && value.trim() !== "") {
        displayNames[role] = value.trim();
      }
    }
  }

  return {
    email,
    roles,
    displayNames,
    updatedAt: toDate(data.updatedAt) ?? new Date(0),
  };
}

/** Firestore adapter (Admin SDK) over `events/{eventId}/certificateRoles/{encodedEmail}`. */
export class FirestoreCertificateRecognitionStore implements CertificateRecognitionStore {
  constructor(
    private readonly getDb: () => Firestore = getAdminFirestore,
    private readonly getEventId: ActiveEventResolver = getActiveEventId,
  ) {}

  private async collection() {
    return eventCollection(this.getDb(), await this.getEventId(), CERTIFICATE_ROLES_COLLECTION);
  }

  async list(): Promise<Result<readonly CertificateRecognitionEntry[], { code: string }>> {
    try {
      const snapshot = await (await this.collection()).get();
      const entries = snapshot.docs
        .flatMap((doc) => mapRecognitionDoc(doc.id, doc.data()) ?? [])
        .sort((a, b) => a.email.localeCompare(b.email));
      return ok(entries);
    } catch (cause) {
      logServerError("certificates.recognitions.list", cause);
      return err({ code: "unknown" });
    }
  }

  async upsert(input: {
    email: string;
    roles: readonly CertificateRecognitionRole[];
    displayNames: Partial<Record<CertificateRecognitionRole, string>>;
    now: Date;
  }): Promise<Result<CertificateRecognitionEntry, { code: string }>> {
    try {
      const email = input.email.trim().toLowerCase();
      const roles = CERTIFICATE_RECOGNITION_ROLES.filter((role) => input.roles.includes(role));
      const displayNames: Partial<Record<CertificateRecognitionRole, string>> = {};
      for (const role of roles) {
        const name = input.displayNames[role];
        if (typeof name === "string" && name.trim() !== "") displayNames[role] = name.trim();
      }
      const entry: CertificateRecognitionEntry = { email, roles, displayNames, updatedAt: input.now };
      await (await this.collection()).doc(recognitionDocId(email)).set({
        email,
        roles,
        displayNames,
        updatedAt: input.now,
      });
      return ok(entry);
    } catch (cause) {
      logServerError("certificates.recognitions.upsert", cause);
      return err({ code: "unknown" });
    }
  }

  async addRoles(input: {
    email: string;
    roles: readonly CertificateRecognitionRole[];
    displayNames?: Partial<Record<CertificateRecognitionRole, string>>;
    now: Date;
  }): Promise<Result<CertificateRecognitionEntry, { code: string }>> {
    try {
      const db = this.getDb();
      const eventId = await this.getEventId();
      const email = input.email.trim().toLowerCase();
      const ref = eventCollection(db, eventId, CERTIFICATE_ROLES_COLLECTION).doc(recognitionDocId(email));

      return await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const existing = snap.exists ? mapRecognitionDoc(snap.id, snap.data()) : null;
        const mergedRoleSet = new Set<CertificateRecognitionRole>([...(existing?.roles ?? []), ...input.roles]);
        const roles = CERTIFICATE_RECOGNITION_ROLES.filter((role) => mergedRoleSet.has(role));
        const displayNames: Partial<Record<CertificateRecognitionRole, string>> = { ...(existing?.displayNames ?? {}) };
        if (input.displayNames) {
          for (const role of roles) {
            const value = input.displayNames[role];
            if (typeof value === "string" && value.trim() !== "") displayNames[role] = value.trim();
          }
        }
        const entry: CertificateRecognitionEntry = { email, roles, displayNames, updatedAt: input.now };
        tx.set(ref, { email, roles, displayNames, updatedAt: input.now });
        return ok(entry);
      });
    } catch (cause) {
      logServerError("certificates.recognitions.addRoles", cause);
      return err({ code: "unknown" });
    }
  }

  async remove(email: string): Promise<Result<void, { code: string }>> {
    try {
      await (await this.collection()).doc(recognitionDocId(email)).delete();
      return ok(undefined);
    } catch (cause) {
      logServerError("certificates.recognitions.remove", cause);
      return err({ code: "unknown" });
    }
  }
}
