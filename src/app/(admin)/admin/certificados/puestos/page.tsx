import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  addCertificateRecognitionsBatchAction,
  removeCertificateRecognitionAction,
  saveCertificateRecognitionAction,
} from "@/app-shell/certificates/admin.actions";
import { certificateDeps } from "@/app-shell/composition/certificates.server";
import { requireRole } from "@/app-shell/guards";
import { moduleOn } from "@/app-shell/modules.server";
import { requireSection } from "@/app-shell/permissions.server";
import { CertificateRolesAdminView } from "@/features/certificates";
import { listEditionRecognitions } from "@/features/certificates/server";
import { FEATURES } from "@/shared/config/features";
import { ROUTES } from "@/shared/config/routes";
import { copy } from "@/shared/copy/es";
import { ScreenEnter } from "@/shared/ui";

export const metadata: Metadata = { title: copy.adminCertificates.roles.title };

export default async function AdminCertificateRolesPage() {
  if (!FEATURES.admin || !(await moduleOn("certificates"))) notFound();
  const session = await requireRole(["admin"]);
  await requireSection(session, "certificates");

  const listed = await listEditionRecognitions(certificateDeps, { uid: session.uid, role: session.role });
  if (!listed.ok) throw new Error("Could not read edition certificate recognitions");

  return (
    <ScreenEnter>
      <CertificateRolesAdminView
        entries={listed.value}
        backHref={ROUTES.adminCertificates}
        save={saveCertificateRecognitionAction}
        addBatch={addCertificateRecognitionsBatchAction}
        remove={removeCertificateRecognitionAction}
      />
    </ScreenEnter>
  );
}
