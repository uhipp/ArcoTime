/**
 * Lastprobe: legt einen Mandanten mit realistischer Datenmenge an und misst,
 * wie lange die wichtigsten Masken brauchen.
 *
 * Entstanden aus einer Frage, die sich nicht durch Nachdenken beantworten
 * lässt: Wird ArcoTime bei wachsendem Datenbestand langsam? Statisch sichtbar
 * waren drei Verdachtsmomente (ungekapselte Policy-Aufrufe, Listen ohne
 * Begrenzung, kein zusammengesetzter Index). Verdacht ist keine Messung.
 *
 * Aufruf:
 *   node --env-file=.env.local scripts/lastprobe.mjs --anlegen [--mitarbeiter 10] [--jahre 2]
 *   node --env-file=.env.local scripts/lastprobe.mjs --messen   [--laeufe 7]
 *   node --env-file=.env.local scripts/lastprobe.mjs --loeschen
 *
 * ANLEGEN schreibt mit dem Dienstschlüssel – beim Befüllen ist RLS nur im
 * Weg. MESSEN meldet sich als echte Person an, denn genau die Regeln, die
 * der Dienstschlüssel umgeht, stehen hier zur Debatte (siehe
 * scripts/mandanten-pruefen.mjs).
 *
 * LÖSCHEN ruft dieselbe Funktion wie scripts/mandant-loeschen.mjs. Der
 * Mandant heisst mit Absicht auffällig, damit niemand ihn für echt hält.
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!URL || !DIENST || !ANON) {
  console.error("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY und NEXT_PUBLIC_SUPABASE_ANON_KEY nötig.");
  process.exit(1);
}

const MANDANT = "ZZ Lastprobe (löschbar)";
const MAILDOMAIN = "arcotime-lastprobe.invalid"; // .invalid wird nie zugestellt

const arg = (name, vorgabe) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : vorgabe;
};
const hat = (name) => process.argv.includes(`--${name}`);

const db = createClient(URL, DIENST, { auth: { persistSession: false } });

// ---------------------------------------------------------------------------

async function organisationSuchen() {
  const { data } = await db.from("organisationen").select("id, name").eq("name", MANDANT).maybeSingle();
  return data;
}

function werktage(vonJahre) {
  const tage = [];
  const heute = new Date();
  const start = new Date(heute);
  start.setFullYear(start.getFullYear() - vonJahre);
  for (const d = new Date(start); d <= heute; d.setDate(d.getDate() + 1)) {
    const wt = d.getDay();
    if (wt !== 0 && wt !== 6) tage.push(d.toISOString().slice(0, 10));
  }
  return tage;
}

// Einfügen in Blöcken: Ein Aufruf je Zeile wäre über die Distanz zur
// Datenbank sinnlos langsam, und gemessen werden soll nachher das Lesen.
async function einfuegen(tabelle, zeilen, blockgroesse = 500) {
  for (let i = 0; i < zeilen.length; i += blockgroesse) {
    const block = zeilen.slice(i, i + blockgroesse);
    const { error } = await db.from(tabelle).insert(block);
    if (error) {
      console.error(`\n  ${tabelle}: ${error.message}`);
      console.error(`  Beispielzeile: ${JSON.stringify(block[0]).slice(0, 300)}`);
      process.exit(1);
    }
    process.stdout.write(`\r  ${tabelle}: ${Math.min(i + blockgroesse, zeilen.length)}/${zeilen.length}   `);
  }
  console.log();
}

// ---------------------------------------------------------------------------

async function anlegen() {
  const anzahlMitarbeiter = arg("mitarbeiter", 10);
  const jahre = arg("jahre", 2);

  if (await organisationSuchen()) {
    console.error(`Mandant "${MANDANT}" existiert schon. Zuerst --loeschen.`);
    process.exit(1);
  }

  console.log(`Lege "${MANDANT}" an: ${anzahlMitarbeiter} Mitarbeitende, ${jahre} Jahre.\n`);

  const { data: org, error: orgFehler } = await db
    .from("organisationen")
    .insert({
      name: MANDANT,
      status: "aktiv",
      modul_disposition: true,
      modul_zeitkonto: true,
      standorte_aktiv: true,
    })
    .select("id")
    .single();
  if (orgFehler) {
    console.error("Organisation:", orgFehler.message);
    process.exit(1);
  }
  const orgId = org.id;
  console.log(`  Organisation ${orgId}`);

  // Personen – echte Konten, weil nachher echte Anmeldungen gemessen werden.
  const personen = [];
  for (let i = 0; i < anzahlMitarbeiter; i++) {
    const email = `person${i}@${MAILDOMAIN}`;
    const { data: benutzer, error } = await db.auth.admin.createUser({
      email,
      password: `lastprobe-${orgId.slice(0, 8)}-${i}`,
      email_confirm: true,
    });
    if (error) {
      console.error(`  Konto ${email}: ${error.message}`);
      process.exit(1);
    }
    personen.push({ id: benutzer.user.id, email });
    await db.from("profiles").upsert({
      id: benutzer.user.id,
      email,
      name: `Lastprobe ${i}`,
      vorname: "Last",
      nachname: `Probe ${i}`,
      role: i === 0 ? "admin" : "mitarbeiter",
      organisation_id: orgId,
    });
  }
  console.log(`  ${personen.length} Konten`);

  const { data: klasse } = await db
    .from("artikelklassen")
    .insert({ bezeichnung: "Arbeit", organisation_id: orgId, menge_summieren: true })
    .select("id")
    .single();

  const artikelZeilen = ["Montage", "Service", "Beratung", "Anfahrt", "Material"].map((b, i) => ({
    bezeichnung: b,
    klasse_id: klasse.id,
    preis: 95 + i * 5,
    einheit: "Std.",
    organisation_id: orgId,
    aktiv: true,
  }));
  const { data: artikel } = await db.from("artikel").insert(artikelZeilen).select("id");
  console.log(`  ${artikel.length} Artikel`);

  const kundenZeilen = Array.from({ length: 25 }, (_, i) => ({
    name: `Lastprobe Kunde ${String(i).padStart(2, "0")}`,
    strasse: "Teststrasse",
    hausnummer: String(i + 1),
    plz: "4000",
    ort: "Basel",
    organisation_id: orgId,
    ist_kunde: true,
  }));
  const { data: kunden } = await db.from("kunden").insert(kundenZeilen).select("id");
  console.log(`  ${kunden.length} Kunden`);

  // Standorte entstehen durch den Trigger aus 0076/0079 je Kunde.
  const { data: standorte } = await db.from("standorte").select("id, kunde_id").eq("organisation_id", orgId);
  const standortVon = Object.fromEntries((standorte ?? []).map((s) => [s.kunde_id, s.id]));
  console.log(`  ${standorte?.length ?? 0} Standorte (vom Trigger)`);

  const projektZeilen = [];
  for (let i = 0; i < 40; i++) {
    const kunde = kunden[i % kunden.length];
    projektZeilen.push({
      kunde_id: kunde.id,
      standort_id: standortVon[kunde.id],
      bezeichnung: `Auftrag ${String(i).padStart(3, "0")}`,
      status: "aktiv",
      organisation_id: orgId,
      sichtbar_fuer_alle: true,
    });
  }
  const { data: projekte } = await db.from("projekte").insert(projektZeilen).select("id");
  console.log(`  ${projekte.length} Aufträge`);

  const tage = werktage(jahre);
  console.log(`  ${tage.length} Werktage\n`);

  // Rapporte: fünf je Werktag, verteilt auf Aufträge und Personen.
  const rapportZeilen = [];
  let z = 0;
  for (const tag of tage) {
    for (let r = 0; r < 5; r++) {
      rapportZeilen.push({
        organisation_id: orgId,
        jahr: Number(tag.slice(0, 4)),
        projekt_id: projekte[z % projekte.length].id,
        datum: tag,
        mitarbeiter_id: personen[z % personen.length].id,
        status: z % 7 === 0 ? "offen" : "abgeschlossen",
        erstellt_von: personen[0].id,
      });
      z++;
    }
  }
  await einfuegen("rapporte", rapportZeilen);

  const { data: rapporte } = await db
    .from("rapporte")
    .select("id, datum, projekt_id, mitarbeiter_id")
    .eq("organisation_id", orgId);

  // Zeiteinträge: vier je Person und Werktag.
  const zeitZeilen = [];
  let k = 0;
  for (const tag of tage) {
    const tagesRapporte = rapporte.filter((r) => r.datum === tag);
    for (const person of personen) {
      for (let e = 0; e < 4; e++) {
        const rap = tagesRapporte[k % Math.max(tagesRapporte.length, 1)];
        zeitZeilen.push({
          organisation_id: orgId,
          projekt_id: rap?.projekt_id ?? projekte[0].id,
          artikel_id: artikel[k % artikel.length].id,
          user_id: person.id,
          mitarbeiter_id: person.id,
          datum: tag,
          start_zeit: `0${7 + e * 2}:00`,
          end_zeit: `0${8 + e * 2}:00`.slice(-5),
          // Genau EINE Mengengrösse, nicht beide: Der Check
          // zeiteintraege_menge_oder_dauer aus 0022/0024 verlangt entweder
          // dauer_minuten (Leistung) oder menge (Material).
          dauer_minuten: 60 + (k % 4) * 15,
          beschreibung: `Lastprobe Eintrag ${k}`,
        });
        k++;
      }
    }
  }
  await einfuegen("zeiteintraege", zeitZeilen);

  console.log(`\nFertig. Zum Messen:`);
  console.log(`  node --env-file=.env.local scripts/lastprobe.mjs --messen`);
}

// ---------------------------------------------------------------------------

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
  return {
    median: s[Math.floor(s.length / 2)],
    schnellste: s[0],
    langsamste: s[s.length - 1],
  };
}

async function messung(name, laeufe, fn) {
  const zeiten = [];
  let zeilen = 0;
  for (let i = 0; i < laeufe; i++) {
    const t = performance.now();
    const ergebnis = await fn();
    zeiten.push(performance.now() - t);
    if (ergebnis?.error) {
      console.log(`  ${name.padEnd(46)} FEHLER: ${ergebnis.error.message}`);
      return;
    }
    zeilen = ergebnis?.data?.length ?? zeilen;
  }
  const { median, schnellste, langsamste } = auswerten(zeiten);
  console.log(
    `  ${name.padEnd(46)} ${String(Math.round(median)).padStart(6)} ms  ` +
      `(${Math.round(schnellste)}–${Math.round(langsamste)})  ${String(zeilen).padStart(6)} Zeilen`
  );
}

async function messen() {
  const laeufe = arg("laeufe", 7);
  const org = await organisationSuchen();
  if (!org) {
    console.error(`Mandant "${MANDANT}" fehlt. Zuerst --anlegen.`);
    process.exit(1);
  }

  const zaehler = {};
  for (const t of ["rapporte", "zeiteintraege", "projekte", "kunden"]) {
    const { count } = await db.from(t).select("*", { count: "exact", head: true }).eq("organisation_id", org.id);
    zaehler[t] = count;
  }
  console.log(`Mandant "${MANDANT}"`);
  console.log(
    `  ${zaehler.rapporte} Rapporte · ${zaehler.zeiteintraege} Zeiteinträge · ` +
      `${zaehler.projekte} Aufträge · ${zaehler.kunden} Kunden\n`
  );

  const admin = await alsPerson(`person0@${MAILDOMAIN}`);
  const monteur = await alsPerson(`person3@${MAILDOMAIN}`);

  const heute = new Date().toISOString().slice(0, 10);
  const vorEinemMonat = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const vorEinemJahr = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);

  console.log(`Je ${laeufe} Läufe, Median und Spanne:\n`);

  // Grundlast: Was allein der Weg zur Datenbank kostet. Alles Folgende ist
  // nur dann ein Abfrageproblem, wenn es deutlich darüber liegt.
  await messung("Grundlast (eine Zeile, ein Feld)", laeufe, () =>
    admin.from("organisationen").select("id").eq("id", org.id).limit(1)
  );

  console.log();
  await messung("Rapportliste WIE HEUTE (ohne Begrenzung)", laeufe, () =>
    admin
      .from("rapporte")
      .select("*, projekte(id, bezeichnung, kunden(id, name, vorname, email)), profiles!rapporte_mitarbeiter_id_fkey(id, name)")
      .order("datum", { ascending: false })
      .order("created_at", { ascending: false })
  );
  await messung("Rapportliste mit limit(50)", laeufe, () =>
    admin
      .from("rapporte")
      .select("*, projekte(id, bezeichnung, kunden(id, name, vorname, email)), profiles!rapporte_mitarbeiter_id_fkey(id, name)")
      .order("datum", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50)
  );
  await messung("Rapportliste nur Zählung (head)", laeufe, () =>
    admin.from("rapporte").select("id", { count: "exact", head: true })
  );

  console.log();
  await messung("Zeiterfassung Monat (Monteur, eigene)", laeufe, () =>
    monteur.from("v_zeiteintraege").select("*").eq("vorlaeufig", false).gte("datum", vorEinemMonat).lte("datum", heute)
  );
  await messung("Zeiterfassung Jahr (Monteur, eigene)", laeufe, () =>
    monteur.from("v_zeiteintraege").select("*").eq("vorlaeufig", false).gte("datum", vorEinemJahr).lte("datum", heute)
  );
  await messung("Auswertung Jahr (Admin, alle Personen)", laeufe, () =>
    admin.from("v_zeiteintraege").select("*").gte("datum", vorEinemJahr).lte("datum", heute)
  );

  console.log();
  await messung("Kundenliste", laeufe, () => admin.from("kunden").select("*").order("name"));
  await messung("Auftragsliste mit Kunde", laeufe, () =>
    admin.from("projekte").select("*, kunden(id, name, vorname)").order("bezeichnung")
  );

  // -------------------------------------------------------------------
  // Eingrenzung: Woher kommt die Zeit?
  // -------------------------------------------------------------------
  // Dieselbe Abfrage einmal als Admin und einmal als Monteur. Die
  // Sicherheitsregel lautet
  //   organisation_id = current_organisation_id()
  //   and (user_id = auth.uid() or mitarbeiter_id = auth.uid() or is_admin())
  // Beim Admin ist is_admin() wahr und der Rest entfällt. Beim Monteur muss
  // jede Zeile durch das ODER – samt is_admin(), das selbst in profiles
  // nachschlägt. Wenn das die Ursache ist, muss der Unterschied hier stehen.
  console.log("\nEingrenzung – dieselbe Abfrage, zwei Rollen:\n");

  await messung("Sicht, Monat, als ADMIN", laeufe, () =>
    admin.from("v_zeiteintraege").select("*").gte("datum", vorEinemMonat).lte("datum", heute)
  );
  await messung("Sicht, Monat, als MONTEUR", laeufe, () =>
    monteur.from("v_zeiteintraege").select("*").gte("datum", vorEinemMonat).lte("datum", heute)
  );
  await messung("Grundtabelle, Monat, als ADMIN", laeufe, () =>
    admin.from("zeiteintraege").select("*").gte("datum", vorEinemMonat).lte("datum", heute)
  );
  await messung("Grundtabelle, Monat, als MONTEUR", laeufe, () =>
    monteur.from("zeiteintraege").select("*").gte("datum", vorEinemMonat).lte("datum", heute)
  );
  await messung("Grundtabelle, ein Tag, als MONTEUR", laeufe, () =>
    monteur.from("zeiteintraege").select("*").eq("datum", heute)
  );

  // Zeitkonto: alter Weg gegen neuen (Migration 0086). Beide als Monteur,
  // denn genau dort war der alte Weg teuer.
  console.log("\nZeitkonto – alter Weg gegen neuen:\n");
  const jahrVon = `${new Date().getFullYear()}-01-01`;
  const jahrBis = `${new Date().getFullYear()}-12-31`;
  const { data: ich } = await monteur.auth.getUser();

  await messung("ALT: Sicht, Einträge einer Person/Jahr", laeufe, () =>
    monteur
      .from("v_zeiteintraege")
      .select("datum, menge_stunden")
      .eq("mitarbeiter_id", ich.user.id)
      .eq("vorlaeufig", false)
      .gte("datum", jahrVon)
      .lte("datum", jahrBis)
  );
  await messung("NEU: zeitkonto_ist_je_tag()", laeufe, () =>
    monteur.rpc("zeitkonto_ist_je_tag", {
      p_mitarbeiter: ich.user.id,
      p_von: jahrVon,
      p_bis: jahrBis,
    })
  );
  await messung("NEU: zeitkonto_buchungen_je_monat()", laeufe, () =>
    monteur.rpc("zeitkonto_buchungen_je_monat", {
      p_mitarbeiter: ich.user.id,
      p_von: jahrVon,
      p_bis: jahrBis,
    })
  );

  // Gibt PostgREST überhaupt alles heraus? Zwei Messungen oben endeten bei
  // exakt 1000 Zeilen – das riecht nach einer Obergrenze, nicht nach Zufall.
  const { count: echteAnzahl } = await admin
    .from("rapporte")
    .select("*", { count: "exact", head: true });
  const { data: wirklichGeliefert } = await admin.from("rapporte").select("id");
  console.log(
    `\n  Rapporte in der Datenbank: ${echteAnzahl} – von PostgREST geliefert: ${wirklichGeliefert?.length}`
  );

  await admin.auth.signOut();
  await monteur.auth.signOut();
}

// ---------------------------------------------------------------------------

/**
 * Prüft das seitenweise Laden gegen die Wirklichkeit.
 *
 * Zwei Fragen, und die zweite ist die unangenehme:
 *   1) Holt das Blättern wirklich ALLE Zeilen?
 *   2) Ist die Sortierfalle echt – liefert eine nicht eindeutige
 *      Sortierung tatsächlich Doppelte?
 *
 * Die Logik hier spiegelt src/lib/alle-zeilen.ts. Sie wird gegen die
 * exakte Zeilenzahl geprüft, nicht gegen eine Erwartung.
 */
async function pruefen() {
  const org = await organisationSuchen();
  if (!org) {
    console.error(`Mandant "${MANDANT}" fehlt. Zuerst --anlegen.`);
    process.exit(1);
  }

  const { count: soll } = await db
    .from("zeiteintraege")
    .select("*", { count: "exact", head: true })
    .eq("organisation_id", org.id);
  console.log(`In der Tabelle: ${soll} Zeiteinträge\n`);

  const blaettern = async (sortierung) => {
    const alle = [];
    const gesehen = new Set();
    let doppelte = 0;
    for (let von = 0; ; von += 1000) {
      let q = db.from("zeiteintraege").select("id").eq("organisation_id", org.id);
      for (const feld of sortierung) q = q.order(feld, { ascending: true });
      const { data, error } = await q.range(von, von + 999);
      if (error) return { fehler: error.message };
      if (!data.length) break;
      for (const z of data) {
        if (gesehen.has(z.id)) doppelte++;
        gesehen.add(z.id);
      }
      alle.push(...data);
      if (data.length < 1000) break;
      if (alle.length > 200000) break;
    }
    return { geholt: alle.length, verschieden: gesehen.size, doppelte };
  };

  const eindeutig = await blaettern(["datum", "id"]);
  console.log("Sortierung datum + id (eindeutig)");
  console.log(`  geholt: ${eindeutig.geholt}  verschieden: ${eindeutig.verschieden}  doppelt: ${eindeutig.doppelte}`);
  console.log(`  ${eindeutig.verschieden === soll ? "VOLLSTÄNDIG" : "UNVOLLSTÄNDIG – " + (soll - eindeutig.verschieden) + " fehlen"}\n`);

  const unsicher = await blaettern(["datum"]);
  console.log("Sortierung nur datum (nicht eindeutig)");
  console.log(`  geholt: ${unsicher.geholt}  verschieden: ${unsicher.verschieden}  doppelt: ${unsicher.doppelte}`);
  if (unsicher.verschieden === soll && unsicher.doppelte === 0) {
    console.log("  Diesmal gutgegangen – das ist Glück, keine Zusicherung.");
    console.log("  PostgreSQL darf die Reihenfolge bei gleichem Datum jederzeit ändern.");
  } else {
    console.log(`  FALLE BESTÄTIGT: ${unsicher.doppelte} Zeilen doppelt, ${soll - unsicher.verschieden} fehlen.`);
  }
}

// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------

if (hat("anlegen")) await anlegen();
else if (hat("messen")) await messen();
else if (hat("pruefen")) await pruefen();
else if (hat("loeschen")) await loeschen();
else {
  console.log("Aufruf: --anlegen [--mitarbeiter 10] [--jahre 2] | --messen [--laeufe 7] | --pruefen | --loeschen");
  process.exit(1);
}
