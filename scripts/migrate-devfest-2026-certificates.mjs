#!/usr/bin/env node
// Idempotent migration script for DevFest Tacna 2026 certificates and roles:
// 1) Seeds the 4 draft templates (speaker, voluntario, sponsor, organizador) cloning layout from `participacion`
// 2) Writes persistent recognition roles in `events/devfest-2026/certificateRoles/{encodedEmail}`
// 3) Updates operational roles:
//    - 8 volunteers + 1 sponsor -> back to cadets (`attendee`, or cleared claim if no participant doc)
//    - 3 global admins kept (`sebberrios99`, `jeysonfuentes`, `jlescanoguevara`)
//    - 3 global admins demoted to edition `organizer` (`angelokta7`, `diegobricep`, `luis.alonso.cn`)
//    - 3 edition organizers kept (`analuzcotrado`, `mars.nunez.arenas`, `nayeliquispe826`)
// 4) Issues participation certificate for Alejandro Joao Benavente Joaquín (`joao9312@gmail.com`)
// 5) Corrects recipient name on `GDG-5FYRE-TGS6R` -> "Rodrigo Pedro Dueñas del Carpio"
//
// Usage:
//   node --env-file=.env.local scripts/migrate-devfest-2026-certificates.mjs --dry-run
//   node --env-file=.env.local scripts/migrate-devfest-2026-certificates.mjs --apply

import { randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const APPLY = process.argv.includes("--apply");
const EVENT_ID = "devfest-2026";
const ACTOR_EMAIL = "sebberrios99@gmail.com";

const VOLUNTEER_EMAILS = [
  "delpinofabiana93@gmail.com",
  "eduardoorm79@gmail.com",
  "lunaj9652@gmail.com",
  "mrcchire@gmail.com",
  "octubre.kfjl@gmail.com",
  "rodelgado2901@gmail.com",
  "saponte99@gmail.com",
  "vaniayesenia20@gmail.com",
];

const SPONSORS = [
  { email: "louis.lgga@gmail.com", displayName: "Louis3D" },
];

const KEEP_GLOBAL_ADMINS = [
  "sebberrios99@gmail.com",
  "jeysonfuentes@gmail.com",
  "jlescanoguevara@gmail.com",
];

const DEMOTE_TO_ORGANIZER = [
  "angelokta7@gmail.com",
  "diegobricep@gmail.com",
  "luis.alonso.cn@gmail.com",
];

const KEEP_ORGANIZERS = [
  "analuzcotrado@gmail.com",
  "mars.nunez.arenas@gmail.com",
  "nayeliquispe826@gmail.com",
];

const ALL_ORGANIZERS = [...KEEP_GLOBAL_ADMINS, ...DEMOTE_TO_ORGANIZER, ...KEEP_ORGANIZERS];

const JOAO = {
  email: "joao9312@gmail.com",
  recipientName: "Alejandro Joao Benavente Joaquín",
  templateId: "participacion",
};

const RODRIGO = {
  code: "GDG-5FYRE-TGS6R",
  recipientName: "Rodrigo Pedro Dueñas del Carpio",
};

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // same as CERTIFICATE_CODE_ALPHABET (no L)
function generateCode() {
  const bytes = randomBytes(10);
  let chars = "";
  for (let i = 0; i < 10; i += 1) chars += ALPHABET[bytes[i] % ALPHABET.length];
  return `GDG-${chars.slice(0, 5)}-${chars.slice(5, 10)}`;
}

const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!rawKey) {
  console.error("Error: falta FIREBASE_SERVICE_ACCOUNT_KEY en .env.local");
  process.exit(1);
}
const key = JSON.parse(rawKey);
const app = getApps()[0] ?? initializeApp({ credential: cert(key), projectId: key.project_id });
const auth = getAuth(app);
const db = getFirestore(app);
const now = new Date();

const eventRef = db.collection("events").doc(EVENT_ID);
const eventSnap = await eventRef.get();
if (!eventSnap.exists) {
  console.error(`Error: no existe el evento ${EVENT_ID}`);
  process.exit(1);
}
const eventName = eventSnap.data()?.name || "DevFest Tacna 2026";
const actorUser = await auth.getUserByEmail(ACTOR_EMAIL);
const actorUid = actorUser.uid;

console.log(`=== MODO: ${APPLY ? "APPLY (ESCRITURA REAL)" : "DRY-RUN (SOLO LECTURA)"} ===`);
console.log(`Evento: ${EVENT_ID} (${eventName}) | Actor auditoría: ${ACTOR_EMAIL} (${actorUid})\n`);

// 1. Seed the 4 new draft templates cloning layout/date from `participacion`
const participacionRef = eventRef.collection("certificateTemplates").doc("participacion");
const participacionSnap = await participacionRef.get();
if (!participacionSnap.exists) {
  console.error("Error: no existe la plantilla 'participacion' en devfest-2026");
  process.exit(1);
}
const base = participacionSnap.data();

const newTemplates = [
  {
    id: "speaker",
    name: "Certificado de Speaker",
    credentialTitle: "DevFest Tacna 2026 - Certificado de Speaker",
    recipientNameMode: "person",
    order: 1,
    eligibility: {
      mode: "manual",
      allowedTickets: [],
      includeSpeakers: true,
      includeTeamRoles: [],
      includeRecognitionRoles: [],
      allowedEmails: [],
      requireAttendance: false,
    },
  },
  {
    id: "voluntario",
    name: "Certificado de Voluntario",
    credentialTitle: "DevFest Tacna 2026 - Certificado de Voluntario",
    recipientNameMode: "person",
    order: 2,
    eligibility: {
      mode: "manual",
      allowedTickets: [],
      includeSpeakers: false,
      includeTeamRoles: [],
      includeRecognitionRoles: ["volunteer"],
      allowedEmails: [],
      requireAttendance: false,
    },
  },
  {
    id: "sponsor",
    name: "Certificado de Sponsor",
    credentialTitle: "DevFest Tacna 2026 - Certificado de Sponsor",
    recipientNameMode: "organization",
    order: 3,
    eligibility: {
      mode: "manual",
      allowedTickets: [],
      includeSpeakers: false,
      includeTeamRoles: [],
      includeRecognitionRoles: ["sponsor"],
      allowedEmails: [],
      requireAttendance: false,
    },
  },
  {
    id: "organizador",
    name: "Certificado de Organizador",
    credentialTitle: "DevFest Tacna 2026 - Certificado de Organizador",
    recipientNameMode: "person",
    order: 4,
    eligibility: {
      mode: "manual",
      allowedTickets: [],
      includeSpeakers: false,
      includeTeamRoles: ["organizer"],
      includeRecognitionRoles: ["organizer"],
      allowedEmails: [],
      requireAttendance: false,
    },
  },
];

console.log("--- 1. Plantillas de certificados ---");
const createdTemplates = [];
for (const tpl of newTemplates) {
  const ref = eventRef.collection("certificateTemplates").doc(tpl.id);
  const snap = await ref.get();
  if (snap.exists) {
    console.log(`[SKIP] Plantilla '${tpl.id}' ya existe.`);
    continue;
  }
  const docData = {
    name: tpl.name,
    credentialTitle: tpl.credentialTitle,
    organizationName: base.organizationName || "GDG Tacna",
    linkedinOrganizationId: base.linkedinOrganizationId ?? null,
    issueDateText: base.issueDateText ?? "21 de noviembre de 2026",
    issueDate: base.issueDate ?? new Date("2026-11-21T12:00:00Z"),
    recipientNameMode: tpl.recipientNameMode,
    backgroundPath: null,
    width: base.width ?? 2000,
    height: base.height ?? 1414,
    fields: base.fields ?? [],
    eligibility: tpl.eligibility,
    published: false,
    order: tpl.order,
    createdAt: now,
    updatedAt: now,
  };
  console.log(`[CREATE DRAFT] ${tpl.id} -> "${tpl.name}" (mode=${tpl.recipientNameMode}, published=false)`);
  if (APPLY) {
    await ref.create(docData);
    createdTemplates.push(tpl.id);
  }
}
if (APPLY && createdTemplates.length > 0) {
  await db.collection("audit").add({
    action: "certificate.templates.seeded",
    actorUid,
    targetUid: EVENT_ID,
    details: { created: createdTemplates.join(","), count: String(createdTemplates.length) },
    at: now,
  });
}

// 2. Persistent edition recognition roles (`events/devfest-2026/certificateRoles/{encodedEmail}`)
console.log("\n--- 2. Puestos de reconocimiento (certificateRoles) ---");
const recognitionMap = new Map();
const addRec = (email, role, displayName) => {
  const key = email.trim().toLowerCase();
  const prev = recognitionMap.get(key) ?? { email: key, roles: new Set(), displayNames: {} };
  prev.roles.add(role);
  if (displayName) prev.displayNames[role] = displayName;
  recognitionMap.set(key, prev);
};
for (const email of VOLUNTEER_EMAILS) addRec(email, "volunteer");
for (const sponsor of SPONSORS) addRec(sponsor.email, "sponsor", sponsor.displayName);
for (const email of ALL_ORGANIZERS) addRec(email, "organizer");

for (const [email, rec] of recognitionMap.entries()) {
  const roles = ["volunteer", "sponsor", "organizer"].filter((r) => rec.roles.has(r));
  console.log(`[UPSERT ROLE] ${email} -> roles=[${roles.join(",")}] displayNames=${JSON.stringify(rec.displayNames)}`);
  if (APPLY) {
    await eventRef.collection("certificateRoles").doc(encodeURIComponent(email)).set({
      email,
      roles,
      displayNames: rec.displayNames,
      updatedAt: now,
    });
  }
}
if (APPLY) {
  await db.collection("audit").add({
    action: "certificate.role.saved",
    actorUid,
    targetUid: "migration:devfest-2026",
    details: { count: String(recognitionMap.size) },
    at: now,
  });
}

// 3. Operational role updates
console.log("\n--- 3. Actualización de roles operativos ---");
const staffToDemote = [...VOLUNTEER_EMAILS, ...SPONSORS.map((s) => s.email)];
for (const email of staffToDemote) {
  const user = await auth.getUserByEmail(email);
  const partSnap = await eventRef.collection("participants").doc(user.uid).get();
  const teamRef = eventRef.collection("team").doc(user.uid);
  const scopeRef = eventRef.collection("staffScopes").doc(user.uid);
  const teamSnap = await teamRef.get();
  const currentClaim = user.customClaims?.role ?? null;
  const targetClaim = partSnap.exists ? "attendee" : null;
  console.log(
    `[DEMOTE STAFF] ${email} (${user.uid}): editionTeam=${teamSnap.data()?.role ?? "none"} -> deleted, claim ${currentClaim} -> ${targetClaim} (hasParticipant=${partSnap.exists})`,
  );
  if (APPLY) {
    if (teamSnap.exists) await teamRef.delete();
    await scopeRef.delete().catch(() => {});
    const claims = { ...(user.customClaims ?? {}) };
    if (targetClaim === null) delete claims.role;
    else claims.role = targetClaim;
    if (currentClaim !== targetClaim) {
      await auth.setCustomUserClaims(user.uid, claims);
      await auth.revokeRefreshTokens(user.uid);
    }
    if (teamSnap.exists) {
      await db.collection("audit").add({
        action: "role.revoked",
        actorUid,
        targetUid: user.uid,
        details: { role: null, previous: teamSnap.data()?.role ?? "staff" },
        at: now,
      });
    }
  }
}

for (const email of DEMOTE_TO_ORGANIZER) {
  const user = await auth.getUserByEmail(email);
  const globalRef = db.collection("team").doc(user.uid);
  const editionTeamRef = eventRef.collection("team").doc(user.uid);
  const globalSnap = await globalRef.get();
  const currentClaim = user.customClaims?.role ?? null;
  console.log(
    `[ADMIN -> ORGANIZER] ${email} (${user.uid}): global=${globalSnap.data()?.role ?? "none"} -> deleted, editionTeam -> organizer, claim ${currentClaim} -> organizer`,
  );
  if (APPLY) {
    if (globalSnap.exists) await globalRef.delete();
    await editionTeamRef.set({
      email,
      displayName: user.displayName ?? null,
      role: "organizer",
      updatedAt: now,
    });
    const claims = { ...(user.customClaims ?? {}), role: "organizer" };
    if (currentClaim !== "organizer") {
      await auth.setCustomUserClaims(user.uid, claims);
      await auth.revokeRefreshTokens(user.uid);
    }
    await db.collection("audit").add({
      action: "role.granted",
      actorUid,
      targetUid: user.uid,
      details: { role: "organizer", previous: globalSnap.data()?.role ?? currentClaim },
      at: now,
    });
  }
}

for (const email of KEEP_GLOBAL_ADMINS) {
  const user = await auth.getUserByEmail(email);
  const globalSnap = await db.collection("team").doc(user.uid).get();
  console.log(`[KEEP GLOBAL ADMIN] ${email} (${user.uid}): global=${globalSnap.data()?.role ?? "none"}, claim=${user.customClaims?.role ?? "none"}`);
}

for (const email of KEEP_ORGANIZERS) {
  const user = await auth.getUserByEmail(email);
  const editionSnap = await eventRef.collection("team").doc(user.uid).get();
  console.log(`[KEEP ORGANIZER] ${email} (${user.uid}): editionTeam=${editionSnap.data()?.role ?? "none"}, claim=${user.customClaims?.role ?? "none"}`);
}

// 4. Issue participation certificate for Alejandro Joao Benavente Joaquín
console.log("\n--- 4. Emisión de certificado para Alejandro Joao Benavente Joaquín ---");
const joaoUser = await auth.getUserByEmail(JOAO.email);
const joaoClaimRef = eventRef.collection("certificateClaims").doc(`${joaoUser.uid}_${JOAO.templateId}`);
const existingJoaoClaim = await joaoClaimRef.get();
if (existingJoaoClaim.exists) {
  console.log(`[SKIP] Joao ya tiene certificado emitido: ${existingJoaoClaim.data()?.code}`);
} else {
  console.log(`[ISSUE] ${JOAO.recipientName} (${JOAO.email}, uid=${joaoUser.uid}) -> plantilla '${JOAO.templateId}'`);
  if (APPLY) {
    const code = await db.runTransaction(async (tx) => {
      const claimCheck = await tx.get(joaoClaimRef);
      if (claimCheck.exists) return claimCheck.data().code;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateCode();
        const certRef = db.collection("certificates").doc(candidate);
        const collision = await tx.get(certRef);
        if (collision.exists) continue;
        tx.create(certRef, {
          code: candidate,
          eventId: EVENT_ID,
          eventName,
          templateId: JOAO.templateId,
          templateName: base.name || "Certificado de participación",
          credentialTitle: base.credentialTitle || `${eventName} - Certificado de Participación`,
          organizationName: base.organizationName || "GDG Tacna",
          linkedinOrganizationId: base.linkedinOrganizationId ?? null,
          uid: joaoUser.uid,
          recipientName: JOAO.recipientName,
          recipientEmail: JOAO.email,
          issuedAt: now,
          issueDate: base.issueDate ?? now,
          issueDateText: base.issueDateText ?? null,
          revokedAt: null,
          revokedReason: null,
          nameEditedByAdminAt: null,
          updatedAt: now,
        });
        tx.set(joaoClaimRef, {
          code: candidate,
          uid: joaoUser.uid,
          templateId: JOAO.templateId,
          recipientName: JOAO.recipientName,
          issuedAt: now,
        });
        return candidate;
      }
      throw new Error("Could not allocate certificate code");
    });
    await db.collection("audit").add({
      action: "certificate.issued-manual",
      actorUid,
      targetUid: code,
      details: { templateId: JOAO.templateId, recipientName: JOAO.recipientName },
      at: now,
    });
    console.log(`[ISSUED] Código de Joao: ${code}`);
  }
}

// 5. Rename Rodrigo Pedro Dueñas del Carpio (`GDG-5FYRE-TGS6R`)
console.log("\n--- 5. Corrección de nombre para Rodrigo Pedro Dueñas del Carpio ---");
const rodrigoRef = db.collection("certificates").doc(RODRIGO.code);
const rodrigoSnap = await rodrigoRef.get();
if (!rodrigoSnap.exists) {
  console.error(`Error: no se encontró el certificado ${RODRIGO.code}`);
  process.exit(1);
}
const beforeName = rodrigoSnap.data().recipientName;
if (beforeName === RODRIGO.recipientName) {
  console.log(`[SKIP] ${RODRIGO.code} ya tiene el nombre correcto: "${RODRIGO.recipientName}"`);
} else {
  console.log(`[RENAME] ${RODRIGO.code}: "${beforeName}" -> "${RODRIGO.recipientName}"`);
  if (APPLY) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(rodrigoRef);
      const data = snap.data();
      tx.update(rodrigoRef, {
        recipientName: RODRIGO.recipientName,
        nameEditedByAdminAt: now,
        updatedAt: now,
      });
      if (data.uid) {
        const claimRef = eventRef.collection("certificateClaims").doc(`${data.uid}_${data.templateId}`);
        tx.set(claimRef, { recipientName: RODRIGO.recipientName }, { merge: true });
      }
    });
    await db.collection("audit").add({
      action: "certificate.renamed",
      actorUid,
      targetUid: RODRIGO.code,
      details: { from: beforeName, to: RODRIGO.recipientName },
      at: now,
    });
  }
}

console.log(`\n=== FIN (${APPLY ? "CAMBIOS APLICADOS" : "DRY-RUN COMPLETADO SIN ESCRITURAS"}) ===`);
