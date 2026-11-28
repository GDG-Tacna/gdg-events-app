import type { Metadata } from "next";
import Link from "next/link";
import { adminAreaCards } from "@/app-shell/admin-nav";
import { readUserCertificates } from "@/app-shell/composition/certificates.server";
import { insightsDeps } from "@/app-shell/composition/insights.server";
import { requireRole, teamPlayState } from "@/app-shell/guards";
import { moduleSwitches } from "@/app-shell/modules.server";
import { sectionLevels } from "@/app-shell/permissions.server";
import { TeamPlayCallout } from "@/features/attendee";
import { CertificatesDashboardCard } from "@/features/certificates";
import { InsightsPanel } from "@/features/insights";
import { getInsights } from "@/features/insights/server";
import { FEATURES } from "@/shared/config/features";
import { ROUTES } from "@/shared/config/routes";
import { copy } from "@/shared/copy/es";
import { ButtonLink, Icon, InlineAlert, ScreenEnter } from "@/shared/ui";

export const metadata: Metadata = { title: copy.admin.nav.home };

export default async function AdminHomePage() {
  const session = await requireRole(["admin"]);
  // The numbers decorate the home: if they cannot be read, the shortcuts still work.
  const [insights, modules, levels, play, certificates] = await Promise.all([
    getInsights(insightsDeps, { uid: session.uid, role: session.role }),
    moduleSwitches(),
    sectionLevels(session),
    teamPlayState(session.role, session.uid),
    FEATURES.certificates
      ? readUserCertificates({
          uid: session.uid,
          email: session.verifiedEmail ?? null,
          displayName: session.displayName,
        }).catch(() => null)
      : null,
  ]);
  const certCounts = certificates?.ok ? { claimable: certificates.value.claimable.length, issued: certificates.value.issued.length } : null;
  const showCertificates = certCounts !== null && (certCounts.claimable > 0 || certCounts.issued > 0);

  return (
    <ScreenEnter>
      <div className="gap-space-6 flex flex-col">
        <header className="gap-space-1 flex flex-col">
          <h1 className="type-title-xl text-foreground">{copy.admin.home.title}</h1>
          <p className="type-body text-muted-foreground">{copy.admin.home.intro}</p>
          <div className="mt-space-3 gap-space-2 flex flex-wrap items-center">
            <ButtonLink href={ROUTES.teamCode} variant="secondary">
              {copy.teamCode.open}
            </ButtonLink>
            {showCertificates ? (
              <ButtonLink href={ROUTES.certificates} variant="secondary" className="gap-space-2">
                <Icon name="certificate" size={18} />
                {copy.certificates.title}
              </ButtonLink>
            ) : null}
          </div>
        </header>

        {showCertificates ? (
          <CertificatesDashboardCard claimableCount={certCounts.claimable} issuedCount={certCounts.issued} href={ROUTES.certificates} />
        ) : null}

        {play !== "off" ? <TeamPlayCallout kind={play === "play" ? "toCadet" : "join"} href={play === "play" ? ROUTES.dashboard : ROUTES.onboarding} /> : null}

        {insights.ok ? <InsightsPanel overview={insights.value} cadetsHref={levels.cadets !== "none" ? ROUTES.adminCadets : undefined} /> : <InlineAlert>{copy.admin.home.error}</InlineAlert>}

        <section aria-labelledby="admin-shortcuts" className="gap-space-3 flex flex-col">
          <h2 id="admin-shortcuts" className="type-pixel-heading text-cyan-ink">
            {copy.admin.home.shortcutsTitle}
          </h2>
          {groupedCards(adminAreaCards((module) => modules[module], levels)).map((group) => (
            <div key={group.label} className="gap-space-2 flex flex-col">
              <h3 className="type-caption text-text-subtle tracking-wider uppercase">{group.label}</h3>
              <ul aria-label={group.label} className="gap-space-3 grid grid-cols-2 min-[560px]:grid-cols-3 min-[1024px]:grid-cols-5">
                {group.cards.map((area) => (
                  <li key={area.href}>
                    <Link
                      href={area.href}
                      title={area.description}
                      className="bg-surface border-border hover:border-cyan focus-visible:ring-ring gap-space-2 p-space-4 flex h-full flex-col items-center rounded-lg border text-center transition-colors focus-visible:ring-[3px] focus-visible:outline-none"
                    >
                      <span aria-hidden="true" className="border-cyan/40 text-cyan-ink bg-bg-deep grid size-12 place-items-center rounded-md border">
                        <Icon name={area.icon} size={22} />
                      </span>
                      <span className="type-label text-foreground">{area.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>
    </ScreenEnter>
  );
}

/** The shortcuts in their menu groups, in order. */
function groupedCards<T extends { group: string }>(cards: readonly T[]): Array<{ label: string; cards: T[] }> {
  const groups: Array<{ label: string; cards: T[] }> = [];
  for (const card of cards) {
    const last = groups.at(-1);
    if (last && last.label === card.group) last.cards.push(card);
    else groups.push({ label: card.group, cards: [card] });
  }
  return groups;
}
