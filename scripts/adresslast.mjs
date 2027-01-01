/**
 * Wie schnell bleibt die Adressmaske, wenn der Bestand wächst?
 *
 * Die Frage kam am 02.01.2027 vom Nutzer: Bei 27 Adressen dauert der
 * Wechsel in der Liste links schon einen Moment – wie ist das bei
 * 10'000 Kunden?
 *
 * Geraten wird nicht. Dieses Skript legt einen Mandanten mit beliebig
 * vielen Adressen an und misst die Abfragen, die die Detailmaske
 * tatsächlich ausführt – mit einer ECHTEN Anmeldung, nicht mit dem
 * Dienstschlüssel: Der umgeht RLS, und gerade die Sichtbarkeitsregeln
 * sind der Teil, der mit der Datenmenge teurer wird.
 *
 * Aufruf:
 *   node --env-file=.env.local scripts/adresslast.mjs --anlegen [--adressen 10000]
 *   node --env-file=.env.local scripts/adresslast.mjs --messen [--laeufe 7]
 *   node --env-file=.env.local scripts/adresslast.mjs --loeschen
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!URL || !DIENST || !ANON) {
  console.error("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY und NEXT_PUBLIC_SUPABASE_ANON_KEY nötig.");
  process.exit(1);
}

const MANDANT = "ZZ Adresslast (löschbar)";
const MAILDOMAIN = "arcotime-adresslast.invalid";

const arg = (name, vorgabe) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : vorgabe;
};
const hat = (name) => process.argv.includes(`--${name}`);
const db = createClient(URL, DIENST, { auth: { persistSession: false } });

async function organisationSuchen() {
  const { data } = await db.from("organisationen").select("id, name").eq("name", MANDANT).maybeSingle();
  return data ?? null;
}

async function einfuegen(tabelle, zeilen, blockgroesse = 500) {
  for (let i = 0; i < zeilen.length; i += blockgroesse) {
    const { error } = await db.from(tabelle).insert(zeilen.slice(i, i + blockgroesse));
    if (error) {
      console.error(`\n  ${tabelle}: ${error.message}`);
      process.exit(1);
    }
    process.stdout.write(`\r  ${tabelle}: ${Math.min(i + blockgroesse, zeilen.length)}/${zeilen.length}   `);
  }
  console.log();
}

// Namen, die sich über das Alphabet verteilen – sonst sortiert die
// Datenbank eine Liste, in der alles gleich heisst, und das misst nichts.
const SILBEN = ["Bau", "Holz", "Stein", "Metall", "Glas", "Farb", "Dach", "Rohr", "Kabel", "Strom"];
const ENDUNGEN = ["ner", "mann", "berger", "egger", "müller", "meier", "hofer", "wyss", "keller", "brunner"];
const ORTE = [
  ["4123", "Allschwil"], ["4001", "Basel"], ["8001", "Zürich"], ["3011", "Bern"],
  ["6003", "Luzern"], ["9000", "St. Gallen"], ["1007", "Lausanne"], ["6900", "Lugano"],
];

async function anlegen() {
  const anzahl = arg("adressen", 10000);
  if (await organisationSuchen()) {
    console.error(`Mandant "${MANDANT}" existiert schon. Zuerst --loeschen.`);
    process.exit(1);
  }

  console.log(`Lege "${MANDANT}" an: ${anzahl.toLocaleString("de-CH")} Adressen.\n`);
  const { data: org, error: orgFehler } = await db
    .from("organisationen")
    .insert({ name: MANDANT, status: "aktiv" })
    .select("id")
    .single();
  if (orgFehler) {
    console.error("Organisation:", orgFehler.message);
    process.exit(1);
  }
  console.log(`  Organisation ${org.id}`);

  const email = `admin@${MAILDOMAIN}`;
  const { data: benutzer, error: kontoFehler } = await db.auth.admin.createUser({
    email,
    password: `adresslast-${org.id.slice(0, 8)}`,
    email_confirm: true,
  });
  if (kontoFehler) {
    console.error(`  Konto: ${kontoFehler.message}`);
    process.exit(1);
  }
  await db.from("profiles").upsert({
    id: benutzer.user.id,
    email,
    name: "Adresslast Admin",
    vorname: "Adresslast",
    nachname: "Admin",
    role: "admin",
    organisation_id: org.id,
  });
  console.log(`  Konto ${email}`);

  const adressen = [];
  for (let i = 0; i < anzahl; i++) {
    const [plz, ort] = ORTE[i % ORTE.length];
    const silbe = SILBEN[i % SILBEN.length];
    const endung = ENDUNGEN[Math.floor(i / SILBEN.length) % ENDUNGEN.length];
    adressen.push({
      organisation_id: org.id,
      name: `${silbe}${endung} ${String(i).padStart(5, "0")} AG`,
      strasse: "Musterstrasse",
      hausnummer: String((i % 200) + 1),
      plz,
      ort,
      land: "CH",
      email: `kontakt${i}@${MAILDOMAIN}`,
      telefon: "061 000 00 00",
      ist_kunde: i % 7 !== 0, // ein Teil sind Geschäftspartner ohne Kundenrolle
    });
  }
  await einfuegen("kunden", adressen);

  console.log(`\nFertig. Messen:`);
  console.log(`  node --env-file=.env.local scripts/adresslast.mjs --messen`);
  console.log(`\nAnmelden in der Maske: ${email} / adresslast-${org.id.slice(0, 8)}`);
}

async function alsPerson(email) {
  const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Sitzung für ${email}: ${error.message}`);
  const nutzer = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: sf } = await nutzer.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: "magiclink",
  });
  if (sf) throw new Error(`Anmeldung ${email}: ${sf.message}`);
  return nutzer;
}

function auswerten(zeiten) {
  const s = [...zeiten].sort((a, b) => a - b);
  return { median: s[Math.floor(s.length / 2)], schnellste: s[0], langsamste: s[s.length - 1] };
}

async function messung(name, laeufe, fn) {
  const zeiten = [];
  let zeilen = 0;
  for (let i = 0; i < laeufe; i++) {
    const start = performance.now();
    const ergebnis = await fn();
    zeiten.push(performance.now() - start);
    if (ergebnis?.error) {
      console.log(`  ${name.padEnd(46)} FEHLER: ${ergebnis.error.message}`);
      return;
    }
    zeilen = Array.isArray(ergebnis?.data) ? ergebnis.data.length : (ergebnis?.count ?? zeilen);
  }
  const a = auswerten(zeiten);
  console.log(
    `  ${name.padEnd(46)} ${String(Math.round(a.median)).padStart(5)} ms   ` +
      `(${Math.round(a.schnellste)}–${Math.round(a.langsamste)})   ${zeilen} Zeilen`
  );
}

async function messen() {
  const laeufe = arg("laeufe", 7);
  const org = await organisationSuchen();
  if (!org) {
    console.error(`Mandant "${MANDANT}" fehlt. Zuerst --anlegen.`);
    process.exit(1);
  }
  const { count: bestand } = await db
    .from("kunden")
    .select("id", { count: "exact", head: true })
    .eq("organisation_id", org.id);

  const nutzer = await alsPerson(`admin@${MAILDOMAIN}`);
  // Eine Adresse aus der Mitte – nicht die erste, die im Index vorne liegt.
  const { data: mitte } = await db
    .from("kunden")
    .select("id, name")
    .eq("organisation_id", org.id)
    .order("name")
    .range(Math.floor((bestand ?? 1) / 2), Math.floor((bestand ?? 1) / 2));
  const kundeId = mitte?.[0]?.id;

  console.log(`\nMandant "${MANDANT}" – ${(bestand ?? 0).toLocaleString("de-CH")} Adressen`);
  console.log(`Gemessen mit echter Anmeldung, Median aus ${laeufe} Läufen\n`);

  await messung("Liste links (limit 300, nach Name)", laeufe, () =>
    nutzer.from("kunden").select("id, name, vorname, plz, ort, ist_kunde").order("name").limit(300)
  );
  await messung("Liste links mit Suche (name.ilike 'Bau%')", laeufe, () =>
    nutzer
      .from("kunden")
      .select("id, name, vorname, plz, ort, ist_kunde")
      .or("name.ilike.Bau%,vorname.ilike.Bau%,ort.ilike.Bau%")
      .order("name")
      .limit(300)
  );
  await messung("Die gewählte Adresse (select * where id)", laeufe, () =>
    nutzer.from("kunden").select("*").eq("id", kundeId).single()
  );
  await messung("Standorte der Adresse", laeufe, () =>
    nutzer.from("standorte").select("*").eq("kunde_id", kundeId).order("bezeichnung")
  );
  await messung("Ansprechpersonen der Adresse", laeufe, () =>
    nutzer.from("ansprechpersonen").select("*").eq("kunde_id", kundeId).order("name")
  );
  await messung("Aufträge der Adresse", laeufe, () =>
    nutzer.from("projekte").select("*").eq("kunde_id", kundeId).order("bezeichnung")
  );
  await messung("Zeiteinträge der Adresse (v_zeiteintraege)", laeufe, () =>
    nutzer.from("v_zeiteintraege").select("*").eq("kunde_id", kundeId).order("datum").limit(1000)
  );
  await messung("Ganze Liste /kunden (limit 300)", laeufe, () =>
    nutzer.from("kunden").select("id, name, vorname, plz, ort, ist_kunde, email, telefon, adress_schluessel").order("name").limit(300)
  );
  await messung("Zählung für die Seitenangabe (count exact)", laeufe, () =>
    nutzer.from("kunden").select("id", { count: "exact", head: true })
  );

  console.log(`\nGemessene Adresse: ${mitte?.[0]?.name ?? "?"}`);
  console.log(`Maske im Browser:  /kunden/${kundeId}`);
}

async function loeschen() {
  const org = await organisationSuchen();
  if (!org) {
    console.log(`Mandant "${MANDANT}" ist nicht da – nichts zu tun.`);
    return;
  }
  const { data: umfang } = await db.rpc("zaehle_organisation_daten", { p_organisation: org.id });
  console.log(`Lösche "${MANDANT}" (${org.id})`);
  if (umfang) console.log(`  Umfang: ${JSON.stringify(umfang)}`);
  const { data: profile } = await db.from("profiles").select("id").eq("organisation_id", org.id);
  const { error } = await db.rpc("loesche_organisation", { p_organisation: org.id });
  if (error) {
    console.error("  Löschen fehlgeschlagen:", error.message);
    process.exit(1);
  }
  for (const p of profile ?? []) await db.auth.admin.deleteUser(p.id);
  console.log(`  Gelöscht, inklusive ${profile?.length ?? 0} Konten.`);
}

if (hat("anlegen")) await anlegen();
else if (hat("messen")) await messen();
else if (hat("loeschen")) await loeschen();
else {
  console.log("Aufruf: --anlegen [--adressen 10000] | --messen [--laeufe 7] | --loeschen");
  process.exit(1);
}
