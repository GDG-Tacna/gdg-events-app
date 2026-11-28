// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/shared/copy/es";
import { axe } from "@/test-utils/axe";
import type { TeamMember } from "../domain/team";
import type { ChangeRoleActionResult, GrantRoleAction, RevokeRoleAction, SetStaffScopeAction, SetStaffScopeActionResult, StationOption } from "./actions";
import { TeamView } from "./TeamView";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const t = copy.admin.team;
const ME: TeamMember = { uid: "me", email: "yo@example.com", displayName: "Yo Admin", role: "admin" };
const ANA: TeamMember = { uid: "ana", email: "ana@example.com", displayName: "Ana", role: "staff" };
const JOSE: TeamMember = { uid: "jose", email: "jose@example.com", displayName: "José Pérez", role: "organizer" };
const NO_NAME: TeamMember = { uid: "bruno", email: "bruno@example.com", displayName: null, role: "staff" };

function setup(members: TeamMember[] = [ME, ANA], results: { grant?: ChangeRoleActionResult; revoke?: ChangeRoleActionResult } = {}) {
  const grant = vi.fn<GrantRoleAction>(async () => results.grant ?? { ok: true, member: ANA });
  const revoke = vi.fn<RevokeRoleAction>(async () => results.revoke ?? { ok: true, member: null });
  render(<TeamView members={members} currentUid="me" grant={grant} revoke={revoke} eventId="devfest-2026" />);
  return { grant, revoke, user: userEvent.setup() };
}

const rows = () => within(screen.getByRole("list", { name: t.listLabel })).getAllByRole("listitem");
const emailField = () => screen.getByLabelText(t.emailLabel);
const grantButton = () => screen.getByRole("button", { name: t.grant });
const openGrant = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: t.grantOpen }));
const trash = (email: string) => screen.getByRole("button", { name: `${t.revoke}: ${email}` });

describe("TeamView list", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows each person with their initial, role and email, marks the viewer, and the edition", () => {
    setup([ME, ANA]);

    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent("Yo Admin");
    expect(rows()[0]).toHaveTextContent(t.you);
    expect(rows()[0]).toHaveTextContent(t.roles.admin);
    expect(rows()[1]).toHaveTextContent("ana@example.com");
    expect(rows()[1]).toHaveTextContent(t.roles.staff);
    expect(screen.getByText("Se aplica a la edición devfest-2026")).toBeInTheDocument();
  });

  it("falls back to the email when the account has no name", () => {
    setup([NO_NAME]);

    expect(screen.getByText("bruno@example.com")).toBeInTheDocument();
  });

  it("finds people by name or email, ignoring accents and case, and says when nobody matches", async () => {
    const { user } = setup([ME, ANA, JOSE]);
    const search = screen.getByRole("searchbox", { name: t.search });

    await user.type(search, "jose perez");
    expect(rows().map((row) => row.textContent)).toEqual([expect.stringContaining("José Pérez")]);
    expect(screen.getByText("1 de 3 personas")).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "ANA@");
    expect(rows()).toHaveLength(1);

    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("Nadie del equipo coincide con «zzz».")).toBeInTheDocument();
  });

  it("has no trash icon on the viewer's own row: nobody changes their own role", () => {
    setup([ME, ANA]);

    expect(screen.getAllByRole("button", { name: new RegExp(t.revoke) })).toHaveLength(1);
    expect(trash("ana@example.com")).toBeInTheDocument();
  });

  it("says so when the team is empty", () => {
    setup([]);

    expect(screen.getByText(t.empty)).toBeInTheDocument();
  });
});

describe("TeamView revoke", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks in a dialog before doing anything, and can be cancelled", async () => {
    const { revoke, user } = setup();

    await user.click(trash("ana@example.com"));
    const dialog = screen.getByRole("dialog", { name: t.confirmTitle });
    expect(dialog).toHaveTextContent("¿Quitar el rol a ana@example.com?");

    await user.click(within(dialog).getByRole("button", { name: t.cancel }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(revoke).not.toHaveBeenCalled();
  });

  it("revokes staff by email once confirmed (preserving volunteer recognition by default), announces it and refreshes", async () => {
    const { revoke, user } = setup();

    await user.click(trash("ana@example.com"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.confirm }));

    expect(revoke).toHaveBeenCalledWith({
      email: "ana@example.com",
      preserveRecognition: "volunteer",
      certificateDisplayName: null,
    });
    expect(
      await screen.findByText("Se quitó el rol a ana@example.com (regresa a cadete) y se conservó su certificado de Voluntario."),
    ).toHaveAttribute("role", "status");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("lets an admin preserve sponsor recognition with a brand name or bulk-demote all staff to cadets", async () => {
    const demoteStaff = vi.fn(async () => ({ ok: true as const, demoted: 1, preserved: 1, failed: [] }));
    const revoke = vi.fn<RevokeRoleAction>(async () => ({ ok: true, member: null }));
    render(<TeamView members={[ME, ANA]} currentUid="me" grant={vi.fn()} revoke={revoke} demoteStaff={demoteStaff} eventId="devfest-2026" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: t.demoteAllOpen }));
    const dialog = screen.getByRole("dialog", { name: t.demoteAllTitle });
    await user.selectOptions(within(dialog).getByLabelText(t.preserveLegend), "sponsor");
    await user.type(within(dialog).getByLabelText(t.preserveBrandLabel), "Louis3D");
    await user.click(within(dialog).getByRole("button", { name: t.demoteAllSubmit }));

    expect(demoteStaff).toHaveBeenCalledWith({
      entries: [{ email: "ana@example.com", recognition: "sponsor", displayName: "Louis3D" }],
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Se pasaron 1 cuentas de staff a cadetes (1 con reconocimiento de certificado conservado).",
    );
  });

  it("shows the server's reason inside the dialog, which stays open", async () => {
    const { user } = setup([ME, ANA], { revoke: { ok: false, code: "last-admin" } });

    await user.click(trash("ana@example.com"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.confirm }));

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(t.errors["last-admin"]);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("TeamView grant", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the form in a dialog, with staff selected and no error", async () => {
    const { user } = setup();

    await openGrant(user);

    expect(screen.getByRole("dialog", { name: t.grantTitle })).toHaveTextContent(t.grantHelp);
    expect(screen.getByRole("radio", { name: new RegExp(t.roles.staff) })).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("checks the email on the client first and does not call the server with a bad one", async () => {
    const { grant, user } = setup();

    await openGrant(user);
    await user.type(emailField(), "not-an-email");
    await user.click(grantButton());

    expect(emailField()).toHaveAccessibleDescription(expect.stringContaining(t.errors["invalid-email"]));
    expect(grant).not.toHaveBeenCalled();
  });

  it("gives the chosen role, closes the dialog, announces it and refreshes the list", async () => {
    const { grant, user } = setup();

    await openGrant(user);
    await user.type(emailField(), "Nueva@Example.com");
    await user.click(screen.getByRole("radio", { name: new RegExp(t.roles.admin) }));
    await user.click(grantButton());

    expect(grant).toHaveBeenCalledWith({ email: "Nueva@Example.com", role: "admin" });
    expect(await screen.findByText(/ahora es Admin\. Debe volver a iniciar sesión/)).toHaveAttribute("role", "status");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["user-not-found", t.errors["user-not-found"]],
    ["cannot-change-self", t.errors["cannot-change-self"]],
    ["unknown", t.errors.unknown],
  ] as const)("shows the %s outcome inside the dialog and keeps what was typed", async (code, message) => {
    const { user } = setup([ME], { grant: { ok: false, code } });

    await openGrant(user);
    await user.type(emailField(), "ghost@example.com");
    await user.click(grantButton());

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(message);
    expect(emailField()).toHaveValue("ghost@example.com");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("blocks the form while the change is in flight", async () => {
    let finish!: (value: ChangeRoleActionResult) => void;
    const grant = vi.fn<GrantRoleAction>(() => new Promise((resolve) => (finish = resolve)));
    render(<TeamView members={[ME]} currentUid="me" grant={grant} revoke={vi.fn()} />);
    const user = userEvent.setup();

    await openGrant(user);
    await user.type(emailField(), "ana@example.com");
    await user.click(grantButton());

    expect(screen.getByRole("button", { name: t.granting })).toBeDisabled();
    expect(emailField()).toHaveAttribute("readonly");
    finish({ ok: true, member: ANA });
    expect(await screen.findByRole("status")).toBeInTheDocument();
  });
});

describe("TeamView for an organizer", () => {
  it("offers only the staff role and only staff rows can be removed", async () => {
    render(<TeamView members={[ME, ANA, JOSE]} currentUid="other" grant={vi.fn()} revoke={vi.fn()} assignable={["staff"]} />);
    const user = userEvent.setup();

    expect(trash("ana@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `${t.revoke}: jose@example.com` })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `${t.revoke}: yo@example.com` })).not.toBeInTheDocument();
    await openGrant(user);
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["staff"]);
  });

  it("shows an admin every role, organizer included", async () => {
    const { user } = setup();

    await openGrant(user);

    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["staff", "organizer", "admin"]);
  });
});

describe("TeamView staff stations", () => {
  beforeEach(() => vi.clearAllMocks());

  const STATIONS: StationOption[] = [
    { id: "entrada-norte", name: "Entrada norte", kind: "entrance", active: true },
    { id: "almuerzo", name: "Almuerzo", kind: "catering", active: false },
    { id: "stand-louis", name: "Stand Louis 3D", kind: "stand", active: true },
  ];
  const s = t.scope;

  function scoped(scopes: Record<string, readonly string[]> = {}, result: SetStaffScopeActionResult = { ok: true, checkpointIds: ["stand-louis"] }, withAction = true) {
    const setScope = vi.fn<SetStaffScopeAction>(async () => result);
    render(<TeamView members={[ME, ANA, NO_NAME, JOSE]} currentUid="me" grant={vi.fn()} revoke={vi.fn()} staffScopes={scopes} stations={STATIONS} setScope={withAction ? setScope : undefined} />);
    return { setScope, user: userEvent.setup() };
  }

  it("shows every staff member's stations, «Todos» when not limited, and nothing for other roles", () => {
    scoped({ bruno: ["stand-louis", "gone-1"] });

    expect(rows()[1]).toHaveTextContent(s.all);
    expect(rows()[2]).toHaveTextContent(`Solo: Stand Louis 3D, ${s.unknownStation}`);
    expect(rows()[0]).not.toHaveTextContent(s.all);
    expect(rows()[3]).not.toHaveTextContent(s.all);
    expect(screen.getAllByRole("button", { name: /^Elegir puestos de/ })).toHaveLength(2);
  });

  it("only shows the stations when the viewer may not change them", () => {
    scoped({}, undefined, false);

    expect(rows()[1]).toHaveTextContent(s.all);
    expect(screen.queryByRole("button", { name: /^Elegir puestos de/ })).not.toBeInTheDocument();
  });

  it("limits a staff member to the chosen stations, says so and refreshes the list", async () => {
    const { setScope, user } = scoped();

    await user.click(screen.getByRole("button", { name: `Elegir puestos de Ana` }));
    const dialog = screen.getByRole("dialog", { name: "Puestos de Ana" });
    expect(within(dialog).getByRole("radio", { name: new RegExp(s.allOption) })).toBeChecked();
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("radio", { name: s.someOption }));
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(3);
    expect(within(dialog).getByText(`Catering · ${s.closed}`)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: /Stand Louis 3D/ }));
    await user.click(within(dialog).getByRole("button", { name: s.save }));

    expect(setScope).toHaveBeenCalledWith({ uid: "ana", checkpointIds: ["stand-louis"] });
    expect(await screen.findByRole("status")).toHaveTextContent("Puestos de Ana guardados.");
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for at least one station before calling the server", async () => {
    const { setScope, user } = scoped();

    await user.click(screen.getByRole("button", { name: `Elegir puestos de Ana` }));
    await user.click(screen.getByRole("radio", { name: s.someOption }));
    await user.click(screen.getByRole("button", { name: s.save }));

    expect(screen.getByText(s.pickOne)).toBeInTheDocument();
    expect(setScope).not.toHaveBeenCalled();
  });

  it("lifts a limit with «Todos los puestos»", async () => {
    const { setScope, user } = scoped({ ana: ["stand-louis"] }, { ok: true, checkpointIds: null });

    await user.click(screen.getByRole("button", { name: `Elegir puestos de Ana` }));
    expect(screen.getByRole("checkbox", { name: /Stand Louis 3D/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: new RegExp(s.allOption) }));
    await user.click(screen.getByRole("button", { name: s.save }));

    expect(setScope).toHaveBeenCalledWith({ uid: "ana", checkpointIds: null });
    expect(await screen.findByRole("status")).toHaveTextContent("Ana puede operar todos los puestos.");
  });

  it("shows the server's reason inside the dialog, which stays open", async () => {
    const { user } = scoped({ ana: ["stand-louis"] }, { ok: false, code: "invalid-scope" });

    await user.click(screen.getByRole("button", { name: `Elegir puestos de Ana` }));
    await user.click(screen.getByRole("button", { name: s.save }));

    expect(within(screen.getByRole("dialog")).getByText(s.errors["invalid-scope"])).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("has no detectable violations with the dialog open", async () => {
    const { user } = scoped({ ana: ["stand-louis"] });

    await user.click(screen.getByRole("button", { name: `Elegir puestos de Ana` }));
    expect((await axe(document.body)).violations).toEqual([]);
  });
});

describe("TeamView accessibility", () => {
  it("has no detectable violations, with members and with each dialog open", async () => {
    const user = userEvent.setup();
    const { container } = render(<TeamView members={[ME, ANA]} currentUid="me" grant={vi.fn()} revoke={vi.fn()} eventId="devfest-2026" />);
    expect((await axe(container)).violations).toEqual([]);

    await user.click(trash("ana@example.com"));
    expect((await axe(document.body)).violations).toEqual([]);
    await user.keyboard("{Escape}");

    await openGrant(user);
    expect((await axe(document.body)).violations).toEqual([]);
  });
});
