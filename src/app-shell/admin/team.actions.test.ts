import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const auditAppend = vi.fn(async () => ({ ok: true }));
vi.mock("@/app-shell/composition/admin.server", () => ({
  teamDeps: { marker: "deps", now: () => new Date("2026-11-28T00:00:00Z"), audit: { append: auditAppend } },
}));
const addRoles = vi.fn(async () => ({ ok: true, value: { email: "ana@example.com", roles: ["volunteer"], displayNames: {}, updatedAt: new Date() } }));
vi.mock("@/app-shell/composition/certificates.server", () => ({
  certificateDeps: { recognitions: { addRoles } },
}));

const guards = { getSession: vi.fn() };
vi.mock("@/app-shell/guards", () => guards);

const adminServer = { grantRole: vi.fn(), revokeRole: vi.fn() };
vi.mock("@/features/admin/server", () => adminServer);

const features = vi.hoisted(() => ({ FEATURES: { admin: true } }));
vi.mock("@/shared/config/features", () => features);

const { grantRoleAction, revokeRoleAction, demoteStaffAction } = await import("./team.actions");

const session = (role: "attendee" | "staff" | "admin" | null, adminScope?: "global" | "edition") => ({ uid: "admin-1", role, displayName: null, photoUrl: null, ...(role === "admin" ? { adminScope: adminScope ?? "global" } : {}) });

describe.each([
  ["grantRoleAction", () => grantRoleAction({ email: "ana@example.com", role: "staff" }), adminServer.grantRole],
  ["revokeRoleAction", () => revokeRoleAction({ email: "ana@example.com" }), adminServer.revokeRole],
] as const)("%s", (_name, call, useCase) => {
  beforeEach(() => {
    vi.resetAllMocks();
    features.FEATURES.admin = true;
    guards.getSession.mockResolvedValue(session("admin"));
  });

  it("does nothing when the admin area is switched off", async () => {
    features.FEATURES.admin = false;

    expect(await call()).toEqual({ ok: false, code: "disabled" });
    expect(guards.getSession).not.toHaveBeenCalled();
    expect(useCase).not.toHaveBeenCalled();
  });

  it("refuses an anonymous caller", async () => {
    guards.getSession.mockResolvedValue(null);

    expect(await call()).toEqual({ ok: false, code: "unauthenticated" });
    expect(useCase).not.toHaveBeenCalled();
  });

  it.each(["attendee", "staff", null] as const)("refuses a %s session", async (role) => {
    guards.getSession.mockResolvedValue(session(role));

    expect(await call()).toEqual({ ok: false, code: "forbidden" });
    expect(useCase).not.toHaveBeenCalled();
  });

  it("takes the actor from the session and returns plain data", async () => {
    useCase.mockResolvedValue({ ok: true, value: null });

    expect(await call()).toEqual({ ok: true, member: null });
    expect(useCase.mock.calls[0][0]).toMatchObject({ marker: "deps" });
    expect(useCase.mock.calls[0][1]).toEqual({ uid: "admin-1", role: "admin", adminScope: "global" });
  });

  it("passes an organizer's edition scope, and assumes the narrower scope when it is missing", async () => {
    useCase.mockResolvedValue({ ok: true, value: null });

    guards.getSession.mockResolvedValue(session("admin", "edition"));
    await call();
    expect(useCase.mock.calls[0][1]).toEqual({ uid: "admin-1", role: "admin", adminScope: "edition" });

    guards.getSession.mockResolvedValue({ uid: "admin-1", role: "admin", displayName: null, photoUrl: null });
    await call();
    expect(useCase.mock.calls[1][1]).toMatchObject({ adminScope: "edition" });
  });

  it("maps a use case failure to its code only", async () => {
    useCase.mockResolvedValue({ ok: false, error: { code: "last-admin" } });

    expect(await call()).toEqual({ ok: false, code: "last-admin" });
  });
});

describe("input validation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    features.FEATURES.admin = true;
    guards.getSession.mockResolvedValue(session("admin"));
  });

  it("refuses a role that cannot be managed (attendee, or anything invented)", async () => {
    for (const role of ["attendee", "root", "", undefined as unknown as string]) {
      expect(await grantRoleAction({ email: "ana@example.com", role })).toEqual({ ok: false, code: "invalid-email" });
    }
    expect(adminServer.grantRole).not.toHaveBeenCalled();
  });

  it("refuses an email that is not text or is absurdly long", async () => {
    expect(await revokeRoleAction({ email: 5 as unknown as string })).toEqual({ ok: false, code: "invalid-email" });
    expect(await revokeRoleAction({ email: "a".repeat(300) })).toEqual({ ok: false, code: "invalid-email" });
    expect(adminServer.revokeRole).not.toHaveBeenCalled();
  });

  it("preserves sponsor/volunteer certificate recognition before revoking staff role and supports bulk demotion", async () => {
    addRoles.mockResolvedValue({
      ok: true,
      value: { email: "louis.lgga@gmail.com", roles: ["sponsor"], displayNames: { sponsor: "Louis3D" }, updatedAt: new Date() },
    });
    adminServer.revokeRole.mockResolvedValue({ ok: true, value: null });
    auditAppend.mockResolvedValue({ ok: true });

    const single = await revokeRoleAction({
      email: "louis.lgga@gmail.com",
      preserveRecognition: "sponsor",
      certificateDisplayName: "Louis3D",
    });
    expect(single).toEqual({ ok: true, member: null });
    expect(addRoles).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "louis.lgga@gmail.com",
        roles: ["sponsor"],
        displayNames: { sponsor: "Louis3D" },
      }),
    );

    const batch = await demoteStaffAction({
      entries: [
        { email: "vol@example.com", recognition: "volunteer" },
        { email: "louis.lgga@gmail.com", recognition: "sponsor", displayName: "Louis3D" },
      ],
    });
    expect(batch).toEqual({ ok: true, demoted: 2, preserved: 2, failed: [] });
    expect(auditAppend).toHaveBeenCalledWith(expect.objectContaining({ action: "team.staff-demoted" }));
  });
});
