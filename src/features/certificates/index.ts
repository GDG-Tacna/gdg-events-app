// Public client-safe API of the certificates feature. Server-only code lives in `./server`.
export { normalizeCertificateCode, isValidCertificateCode } from "./domain/code";
export {
  ORGANIZATION_NAME_RECIPIENT_MIN,
  RECIPIENT_NAME_MAX,
  RECIPIENT_NAME_MIN,
  RECIPIENT_NAME_MODES,
  validateRecipientName,
  type RecipientNameErrorCode,
  type RecipientNameMode,
} from "./domain/name";
export {
  CERTIFICATE_RECOGNITION_ROLES,
  parseRecognitionBatch,
  type CertificateRecognitionEntry,
  type CertificateRecognitionRole,
} from "./domain/recognition";
export {
  buildLinkedInAddCertUrl,
  buildVerificationUrl,
  type CertificateRenderSpec,
  type ClaimableCertificateItem,
  type IssuedCertificate,
  type PublicCertificate,
  type UserCertificateItem,
} from "./domain/certificate";
export {
  CERTIFICATE_ELIGIBILITY_MODES,
  CERTIFICATE_FIELD_KINDS,
  CERTIFICATE_FONT_FAMILIES,
  CERTIFICATE_FONT_WEIGHTS,
  CERTIFICATE_TEXT_ALIGNS,
  DEFAULT_TEMPLATE_HEIGHT,
  DEFAULT_TEMPLATE_WIDTH,
  STANDARD_TEMPLATE_IDS,
  defaultCertificateEligibility,
  defaultCertificateFields,
  formatIsoDate,
  parseAllowedEmails,
  standardCertificateTemplates,
  suggestTemplateId,
  type CertificateEligibility,
  type CertificateEligibilityMode,
  type CertificateFieldKind,
  type CertificateFieldPlacement,
  type CertificateFontFamily,
  type CertificateFontWeight,
  type CertificateTeamRole,
  type CertificateTemplate,
  type CertificateTemplateDraft,
  type CertificateTemplateSummary,
  type CertificateTextAlign,
  type StandardTemplateId,
} from "./domain/template";
export type { CertificateError, CertificateErrorCode } from "./domain/error";
export type {
  AddCertificateRecognitionsBatchAction,
  CertificateActionResult,
  ClaimCertificateAction,
  DeleteCertificateTemplateAction,
  IssueManualCertificateAction,
  ReinstateCertificateAction,
  RemoveCertificateRecognitionAction,
  RenameCertificateAction,
  RevokeCertificateAction,
  SaveCertificateRecognitionAction,
  SaveCertificateTemplateAction,
  SeedStandardTemplatesAction,
  ToggleCertificatePublishedAction,
} from "./ui/actions";
export { CertificatePreview, type CertificatePreviewProps } from "./ui/CertificatePreview";
export { CertificateRolesAdminView, type CertificateRolesAdminViewProps } from "./ui/CertificateRolesAdminView";
export { CertificatesAdminView, type CertificatesAdminViewProps } from "./ui/CertificatesAdminView";
export { CertificatesDashboardCard, type CertificatesDashboardCardProps } from "./ui/CertificatesDashboardCard";
export { IssuedCertificatesView, type IssuedCertificatesViewProps } from "./ui/IssuedCertificatesView";
export { MyCertificatesView, type MyCertificatesViewProps } from "./ui/MyCertificatesView";
export { TemplateEditorView, type TemplateEditorViewProps } from "./ui/TemplateEditorView";
export { VerifyCertificateView, type VerifyCertificateViewProps } from "./ui/VerifyCertificateView";
export { VerifyLookupForm } from "./ui/VerifyLookupForm";
