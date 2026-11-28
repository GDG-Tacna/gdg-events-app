"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { copy } from "@/shared/copy/es";
import { interpolate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button, ButtonLink, Card, Icon, InlineAlert, SelectField, TextAreaField, TextField } from "@/shared/ui";
import {
  CERTIFICATE_RECOGNITION_ROLES,
  type CertificateRecognitionEntry,
  type CertificateRecognitionRole,
} from "../domain/recognition";
import type {
  AddCertificateRecognitionsBatchAction,
  RemoveCertificateRecognitionAction,
  SaveCertificateRecognitionAction,
} from "./actions";

export interface CertificateRolesAdminViewProps {
  entries: readonly CertificateRecognitionEntry[];
  backHref: string;
  save: SaveCertificateRecognitionAction;
  addBatch: AddCertificateRecognitionsBatchAction;
  remove: RemoveCertificateRecognitionAction;
}

const t = copy.adminCertificates.roles;
const errors = copy.adminCertificates.errors;

const ROLE_BADGE: Record<CertificateRecognitionRole, string> = {
  volunteer: "border-cyan/60 text-foreground bg-bg-deep",
  sponsor: "border-gold/80 text-foreground bg-bg-deep",
  organizer: "border-violet text-foreground bg-bg-deep",
};

/**
 * Admin screen (`/admin/certificados/puestos`) to manage persistent per-edition recognition roles
 * (`volunteer`, `sponsor`, `organizer`) and optional brand/certificate display names (e.g. "Louis3D").
 */
export function CertificateRolesAdminView({ entries, backHref, save, addBatch, remove }: CertificateRolesAdminViewProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | CertificateRecognitionRole>("all");
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<CertificateRecognitionRole[]>(["volunteer"]);
  const [sponsorName, setSponsorName] = useState("");
  const [batchRole, setBatchRole] = useState<CertificateRecognitionRole>("volunteer");
  const [batchLines, setBatchLines] = useState("");
  const [pending, setPending] = useState<"save" | "batch" | string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const filtered = useMemo(
    () => (filter === "all" ? entries : entries.filter((entry) => entry.roles.includes(filter))),
    [entries, filter],
  );

  function toggleRole(role: CertificateRecognitionRole, checked: boolean) {
    const next = new Set(roles);
    if (checked) next.add(role);
    else next.delete(role);
    setRoles(CERTIFICATE_RECOGNITION_ROLES.filter((item) => next.has(item)));
  }

  function loadForEdit(entry: CertificateRecognitionEntry) {
    setEmail(entry.email);
    setRoles([...entry.roles]);
    setSponsorName(entry.displayNames.sponsor ?? "");
    setNotice(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending("save");
    setNotice(null);
    const result = await save({
      email,
      roles,
      displayNames: roles.includes("sponsor") && sponsorName.trim() ? { sponsor: sponsorName.trim() } : {},
    }).catch(() => ({ ok: false as const, code: "unknown" as const }));
    setPending(null);
    if (!result.ok) {
      setNotice({ kind: "error", text: errors[result.code] });
      return;
    }
    setEmail("");
    setSponsorName("");
    setNotice({ kind: "success", text: interpolate(t.savedDone, { email: result.value.email }) });
    router.refresh();
  }

  async function handleBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending("batch");
    setNotice(null);
    const result = await addBatch({ role: batchRole, rawLines: batchLines }).catch(() => ({
      ok: false as const,
      code: "unknown" as const,
    }));
    setPending(null);
    if (!result.ok) {
      setNotice({ kind: "error", text: errors[result.code] });
      return;
    }
    setBatchLines("");
    setNotice({
      kind: "success",
      text:
        result.value.invalid.length > 0
          ? interpolate(t.batchDonePartial, { n: String(result.value.savedCount), ignored: String(result.value.invalid.length) })
          : interpolate(t.batchDone, { n: String(result.value.savedCount) }),
    });
    router.refresh();
  }

  async function handleRemove(targetEmail: string) {
    if (pending) return;
    setPending(targetEmail);
    setNotice(null);
    const result = await remove({ email: targetEmail }).catch(() => ({ ok: false as const, code: "unknown" as const }));
    setPending(null);
    if (!result.ok) {
      setNotice({ kind: "error", text: errors[result.code] });
      return;
    }
    setNotice({ kind: "success", text: interpolate(t.removedDone, { email: targetEmail }) });
    router.refresh();
  }

  return (
    <div className="gap-space-6 flex flex-col">
      <div>
        <ButtonLink href={backHref} variant="ghost" size="sm" className="-ml-space-4">
          {t.back}
        </ButtonLink>
      </div>

      <header className="gap-space-1 flex flex-col">
        <h1 className="type-title-xl text-foreground">{t.title}</h1>
        <p className="type-body text-muted-foreground">{t.subtitle}</p>
      </header>

      {notice ? (
        notice.kind === "success" ? (
          <p role="status" className="type-body-sm border-accent/60 bg-accent/10 text-foreground p-space-3 rounded-md border">
            {notice.text}
          </p>
        ) : (
          <InlineAlert>{notice.text}</InlineAlert>
        )
      ) : null}

      <div className="gap-space-5 grid grid-cols-1 min-[900px]:grid-cols-2">
        <Card className="gap-space-4 flex flex-col">
          <h2 className="type-heading text-foreground">{t.addTitle}</h2>
          <form onSubmit={handleSave} noValidate className="gap-space-4 flex flex-col">
            <TextField
              label={t.emailLabel}
              placeholder={t.emailPlaceholder}
              type="email"
              value={email}
              maxLength={254}
              disabled={pending !== null}
              onChange={(event) => setEmail(event.target.value)}
            />
            <fieldset className="gap-space-2 flex flex-col" disabled={pending !== null}>
              <legend className="type-label text-foreground mb-space-1">{t.rolesLegend}</legend>
              <div className="gap-space-2 flex flex-wrap">
                {CERTIFICATE_RECOGNITION_ROLES.map((role) => (
                  <label
                    key={role}
                    className="border-line-strong bg-bg-deep px-space-3 py-space-2 type-body-sm text-foreground flex cursor-pointer items-center gap-2 rounded-md border"
                  >
                    <input
                      type="checkbox"
                      checked={roles.includes(role)}
                      onChange={(event) => toggleRole(role, event.target.checked)}
                      className="accent-primary size-4"
                    />
                    <span>{t.labels[role]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {roles.includes("sponsor") ? (
              <TextField
                label={t.sponsorNameLabel}
                placeholder={t.sponsorNamePlaceholder}
                hint={t.sponsorNameHint}
                value={sponsorName}
                maxLength={90}
                disabled={pending !== null}
                onChange={(event) => setSponsorName(event.target.value)}
              />
            ) : null}
            <Button type="submit" loading={pending === "save"} disabled={pending !== null || roles.length === 0}>
              {pending === "save" ? t.saving : t.save}
            </Button>
          </form>
        </Card>

        <Card className="gap-space-4 flex flex-col">
          <div className="gap-space-1 flex flex-col">
            <h2 className="type-heading text-foreground">{t.batchTitle}</h2>
            <p className="type-body-sm text-muted-foreground">{t.batchHelp}</p>
          </div>
          <form onSubmit={handleBatch} noValidate className="gap-space-4 flex flex-col">
            <SelectField
              label={t.batchRoleLabel}
              value={batchRole}
              disabled={pending !== null}
              options={CERTIFICATE_RECOGNITION_ROLES.map((role) => ({ value: role, label: t.labels[role] }))}
              onChange={(event) => setBatchRole(event.target.value as CertificateRecognitionRole)}
            />
            <TextAreaField
              label={t.batchLinesLabel}
              placeholder={t.batchLinesPlaceholder}
              rows={4}
              value={batchLines}
              disabled={pending !== null}
              onChange={(event) => setBatchLines(event.target.value)}
            />
            <Button type="submit" variant="secondary" loading={pending === "batch"} disabled={pending !== null || batchLines.trim() === ""}>
              {pending === "batch" ? t.batchWorking : t.batchSubmit}
            </Button>
          </form>
        </Card>
      </div>

      <Card className="gap-space-4 flex flex-col">
        <div className="gap-space-2 flex flex-wrap items-center justify-between">
          <div className="gap-space-2 flex flex-wrap" role="group" aria-label={t.rolesLegend}>
            {(["all", ...CERTIFICATE_RECOGNITION_ROLES] as const).map((item) => {
              const active = filter === item;
              const label = item === "all" ? t.filterAll : t.labels[item];
              const count = item === "all" ? entries.length : entries.filter((entry) => entry.roles.includes(item)).length;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item)}
                  className={cn(
                    "type-caption rounded-pill px-space-3 py-1.5 border font-semibold transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground" : "border-line-strong bg-bg-deep text-foreground hover:bg-secondary",
                  )}
                >
                  {`${label} (${count})`}
                </button>
              );
            })}
          </div>
          <span className="type-caption text-text-subtle">{interpolate(t.count, { n: String(filtered.length) })}</span>
        </div>

        {filtered.length === 0 ? (
          <p className="type-body text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y">
            {filtered.map((entry) => (
              <li key={entry.email} className="gap-space-3 py-space-3 flex flex-wrap items-center justify-between first:pt-0 last:pb-0">
                <div className="gap-space-1 flex min-w-0 flex-col">
                  <p className="type-label text-foreground truncate">{entry.email}</p>
                  <div className="gap-space-1 flex flex-wrap items-center">
                    {entry.roles.map((role) => (
                      <span key={role} className={cn("type-caption rounded-pill px-space-2 py-0.5 border", ROLE_BADGE[role])}>
                        {t.labels[role]}
                        {entry.displayNames[role] ? ` · ${entry.displayNames[role]}` : ""}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="gap-space-2 flex shrink-0 items-center">
                  <Button type="button" variant="secondary" size="sm" disabled={pending !== null} onClick={() => loadForEdit(entry)}>
                    <Icon name="edit" size={16} />
                    {t.edit}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    loading={pending === entry.email}
                    disabled={pending !== null}
                    onClick={() => void handleRemove(entry.email)}
                  >
                    {t.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
