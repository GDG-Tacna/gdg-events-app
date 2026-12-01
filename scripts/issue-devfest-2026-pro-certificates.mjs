#!/usr/bin/env node
// Idempotent script for DevFest Tacna 2026: three Pro ticket buyers missing from the imported list.
// For each person:
// 1) Upserts `events/devfest-2026/ticketHolders/{encodedEmail}` with type "pro"
// 2) If they have a cadet profile with another ticket, sets `ticketType` to "pro" (audited as `cadet.ticket`)
// 3) Issues the `participacion` certificate (linked to the account when one exists; otherwise uid null)
//
// Usage:
//   node --env-file=.env.local scripts/issue-devfest-2026-pro-certificates.mjs --dry-run
//   node --env-file=.env.local scripts/issue-devfest-2026-pro-certificates.mjs --apply

import { randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const APPLY = process.argv.includes("--apply");
const EVENT_ID = "devfest-2026";
const ACTOR_EMAIL = "sebberrios99@gmail.com";
const TEMPLATE_ID = "participacion";

const PEOPLE = [
  { email: "heydi.hi99@gmail.com", recipientName: "Heydi Híllary Chávez Condori" },
  { email: "salimelendezhuarachi@gmail.com", recipientName: "Salim Fernando Melendez Huarachi" },
  { email: "aquimasamuel@gmail.com", recipientName: "Samuel Pablo Aquima Ibáñez" },
];

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // same as CERTIFICATE_CODE_ALPHABET (no L)
function generateCode() {
  const bytes = randomBytes(10);
  let chars = "";
  for (let i = 0; i < 10; i += 1) chars += ALPHABET[bytes[i] % ALPHABET.length];
  return `GDG-${chars.slice(0, 5)}-${chars.slice(5, 10)}`;
}

async function findUid(auth, email) {
  try {
    return (await auth.getUserByEmail(email)).uid;
  } catch (cause) {
    if (cause?.code === "auth/user-not-found") return null;
    throw cause;
  }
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
const actorUid = (await auth.getUserByEmail(ACTOR_EMAIL)).uid;

const templateSnap = await eventRef.collection("certificateTemplates").doc(TEMPLATE_ID).get();
if (!templateSnap.exists) {
  console.error(`Error: no existe la plantilla '${TEMPLATE_ID}' en ${EVENT_ID}`);
  process.exit(1);
}
const base = templateSnap.data();

console.log(`=== MODO: ${APPLY ? "APPLY (ESCRITURA REAL)" : "DRY-RUN (SOLO LECTURA)"} ===`);
console.log(`Evento: ${EVENT_ID} (${eventName}) | Actor auditoría: ${ACTOR_EMAIL} (${actorUid})\n`);

const summary = [];
let holdersWritten = 0;

for (const person of PEOPLE) {
  const email = person.email.trim().toLowerCase();
  console.log(`--- ${person.recipientName} <${email}> ---`);

  // 1. Pro ticket holder
  const holderRef = eventRef.collection("ticketHolders").doc(encodeURIComponent(email));
  const holderSnap = await holderRef.get();
  const holder = holderSnap.data();
  if (holderSnap.exists && holder?.type === "pro" && holder?.fullName === person.recipientName) {
    console.log("[SKIP] ticketHolders ya tiene entrada Pro.");
  } else {
    console.log(`[UPSERT HOLDER] type ${holder?.type ?? "none"} -> pro`);
    if (APPLY) {
      await holderRef.set({ email, fullName: person.recipientName, type: "pro", updatedAt: now });
      holdersWritten += 1;
    }
  }

  // 2. Account
  const uid = await findUid(auth, email);
  console.log(uid ? `[ACCOUNT] uid=${uid}` : "[ACCOUNT] sin cuenta en Firebase Auth");

  // 3. Cadet ticket
  if (uid) {
    const participantRef = eventRef.collection("participants").doc(uid);
    const participantSnap = await participantRef.get();
    if (!participantSnap.exists) {
      console.log("[INFO] sin perfil de cadete en esta edición.");
    } else {
      const from = participantSnap.data()?.ticketType ?? "general";
      const attendedAt = participantSnap.data()?.attendedAt ?? null;
      console.log(`[INFO] perfil de cadete: ticket=${from}, asistencia=${attendedAt ? "sí" : "no"}`);
      if (from === "pro") {
        console.log("[SKIP] el cadete ya tiene ticket Pro.");
      } else {
        console.log(`[CADET TICKET] ${from} -> pro`);
        if (APPLY) {
          await participantRef.update({ ticketType: "pro" });
          await db.collection("audit").add({
            action: "cadet.ticket",
            actorUid,
            targetUid: uid,
            details: { from, to: "pro", via: "script" },
            at: now,
          });
        }
      }
    }
  }

  // 4. Certificate
  let existingCode = null;
  if (uid) {
    const claimSnap = await eventRef.collection("certificateClaims").doc(`${uid}_${TEMPLATE_ID}`).get();
    if (claimSnap.exists) existingCode = claimSnap.data()?.code ?? "(sin código)";
  }
  if (!existingCode) {
    const byEmail = await db
      .collection("certificates")
      .where("recipientEmail", "==", email)
      .where("eventId", "==", EVENT_ID)
      .get();
    const match = byEmail.docs.find((doc) => doc.data().templateId === TEMPLATE_ID);
    if (match) existingCode = match.id;
  }
  if (existingCode) {
    console.log(`[SKIP] ya tiene certificado: ${existingCode}`);
    summary.push({ ...person, code: existingCode, status: "ya existía" });
    console.log("");
    continue;
  }

  console.log(`[ISSUE] certificado '${TEMPLATE_ID}' para "${person.recipientName}"${uid ? "" : " (sin uid: solo verificable por código)"}`);
  if (!APPLY) {
    summary.push({ ...person, code: "(dry-run)", status: "por emitir" });
    console.log("");
    continue;
  }

  const claimRef = uid ? eventRef.collection("certificateClaims").doc(`${uid}_${TEMPLATE_ID}`) : null;
  const code = await db.runTransaction(async (tx) => {
    if (claimRef) {
      const claimCheck = await tx.get(claimRef);
      if (claimCheck.exists) return claimCheck.data().code;
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateCode();
      const certRef = db.collection("certificates").doc(candidate);
      const collision = await tx.get(certRef);
      if (collision.exists) continue;
      tx.create(certRef, {
        code: candidate,
        eventId: EVENT_ID,
        eventName,
        templateId: TEMPLATE_ID,
        templateName: base.name || "Certificado de participación",
        credentialTitle: base.credentialTitle || `${eventName} - Certificado de Participación`,
        organizationName: base.organizationName || "GDG Tacna",
        linkedinOrganizationId: base.linkedinOrganizationId ?? null,
        uid,
        recipientName: person.recipientName,
        recipientEmail: email,
        issuedAt: now,
        issueDate: base.issueDate ?? now,
        issueDateText: base.issueDateText ?? null,
        revokedAt: null,
        revokedReason: null,
        nameEditedByAdminAt: null,
        updatedAt: now,
      });
      if (claimRef) {
        tx.set(claimRef, { code: candidate, uid, templateId: TEMPLATE_ID, recipientName: person.recipientName, issuedAt: now });
      }
      return candidate;
    }
    throw new Error("Could not allocate certificate code");
  });
  await db.collection("audit").add({
    action: "certificate.issued-manual",
    actorUid,
    targetUid: code,
    details: { templateId: TEMPLATE_ID, recipientName: person.recipientName },
    at: now,
  });
  console.log(`[ISSUED] ${code}\n`);
  summary.push({ ...person, code, status: uid ? "emitido (en su app)" : "emitido (sin cuenta)" });
}

if (APPLY && holdersWritten > 0) {
  await db.collection("audit").add({
    action: "tickets.imported",
    actorUid,
    targetUid: EVENT_ID,
    details: { total: String(holdersWritten), pro: String(holdersWritten), via: "script" },
    at: now,
  });
}

console.log("--- Resumen ---");
for (const row of summary) console.log(`${row.code}  ${row.recipientName} <${row.email}>  [${row.status}]`);
console.log(`\n=== FIN (${APPLY ? "CAMBIOS APLICADOS" : "DRY-RUN COMPLETADO SIN ESCRITURAS"}) ===`);
