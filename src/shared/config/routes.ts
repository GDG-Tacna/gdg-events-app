export const ROUTES = {
  home: "/",
  login: "/login",
  dashboard: "/dashboard",
  onboarding: "/onboarding",
  /** For a staff or organizer whose role is in another edition than the public one: pick where to work, or wait. */
  myEditions: "/mis-eventos",
  /** Squad reveal (optional feature: see `FEATURES.squads`). */
  squad: "/squad",
  /** The cadet's personal QR, scanned by staff at the entrance, the catering and the stands. Attendees only. */
  pass: "/pass",
  /** The jump scanner (camera). Attendees only. */
  scan: "/scan",
  /** The galaxy map: quadrants and the venue plan. Attendees only. */
  map: "/map",
  /** The missions board. Attendees only. */
  missions: "/missions",
  /** The Odisea de Código: transmissions opened by missions. Attendees only. */
  odyssey: "/odyssey",
  /** A mission's mini-game, full screen: `/minigame/{missionId}`. Attendees only. */
  minigame: "/minigame",
  /** The cadet network: the cadet's contact code and card, scanning other cadets, and their contacts. Attendees only. */
  network: "/red",
  /** The stage screen for the projector (phase 6). Admins only. */
  stage: "/escenario",
  /** The stage console: the running order, what is on the screen, the controls and the quick scenes. Admins only. */
  stageConsole: "/escenario/consola",
  /** The live poll, to vote in it. Attendees only. */
  poll: "/encuesta",
  /** The avatar editor ("Mi avatar"). Attendees only. */
  avatar: "/avatar",
  /** The attendee's badges (Logros). Attendees only. */
  achievements: "/achievements",
  /** A speaker's own code, on their phone (the account linked through their invitation link). */
  speaker: "/speaker",
  /** Staff area: pick a serving point and hand out rations. Staff and admin. */
  staff: "/staff",
  /** «Mi código»: a team member's rotating code for cadets to scan («Conoce a un organizador / voluntario»). Staff and admin. */
  teamCode: "/staff/mi-codigo",
  /** An entrance's or a stand's code on a screen (`/staff/qr/{checkpointId}`), for cadets to scan. Staff and admin. */
  staffQr: "/staff/qr",
  /** Where staff change a cadet's ticket by scanning their pass. Staff and admin. */
  staffTickets: "/staff/entradas",
  /** Admin area (Centro de control). Admin role only. */
  admin: "/admin",
  adminTeam: "/admin/team",
  /** The cadets registered in the edition, and each one's page (`/admin/cadetes/{uid}`). */
  adminCadets: "/admin/cadetes",
  /** Where the edition's list of ticket holders is loaded. */
  adminCadetTickets: "/admin/cadetes/entradas",
  /** Where a talk's QR is projected (`/admin/qr/{talkId}`); the list itself lives in Charlas. */
  adminQr: "/admin/qr",
  adminTalks: "/admin/charlas",
  adminCheckpoints: "/admin/puestos",
  /** Where an admin scans cadets' passes at one puesto (`/admin/puestos/escanear/{checkpointId}`). Admin only. */
  adminCheckpointScan: "/admin/puestos/escanear",
  adminSquads: "/admin/escuadrones",
  adminMissions: "/admin/misiones",
  /** The edition's zones (the code calls them quadrants): themes of the missions and areas of the venue. */
  adminZones: "/admin/zonas",
  /** The edition's speakers, whom talks name. */
  adminSpeakers: "/admin/speakers",
  /** The venue plan, with each zone's areas on it. */
  adminMap: "/admin/mapa",
  adminRanks: "/admin/rangos",
  adminOdyssey: "/admin/odisea",
  adminEconomy: "/admin/economia",
  adminAchievements: "/admin/logros",
  adminGlobalAchievements: "/admin/logros-globales",
  adminSquadCredits: "/admin/creditos-escuadron",
  adminMinigames: "/admin/minijuegos",
  adminStage: "/admin/escenario",
  adminRaffle: "/admin/sorteo",
  /** Live polls: prepared as drafts, opened one at a time, with their results. */
  adminPolls: "/admin/encuestas",
  /** Event certificates: visual templates, eligibility rules, edition recognition roles and issued certificates. */
  adminCertificates: "/admin/certificados",
  adminCertificatesIssued: "/admin/certificados/emitidos",
  adminCertificatesRoles: "/admin/certificados/puestos",
  adminEvent: "/admin/eventos",
  /** Signed-in user's certificates portal across current and past editions. */
  certificates: "/certificados",
  /** Public certificate verification lookup and `/verificar/{code}`. Never protected. */
  verify: "/verificar",
  /** Static fallback page the service worker serves when a navigation fails offline. Never protected. */
  offline: "/offline",
  /** Where a freshly signed-in user lands; the guards send attendees without a profile on to onboarding. */
  afterSignIn: "/dashboard",
} as const;

/** Where each role lands after signing in: attendees on their dashboard, staff on the serving points, admins on the control center. */
export function homeFor(role: "attendee" | "staff" | "organizer" | "admin" | null): string {
  switch (role) {
    case "attendee":
      return ROUTES.dashboard;
    case "staff":
      return ROUTES.staff;
    case "organizer":
    case "admin":
      return ROUTES.admin;
    default:
      // No role yet: the person has not finished registering.
      return ROUTES.onboarding;
  }
}
