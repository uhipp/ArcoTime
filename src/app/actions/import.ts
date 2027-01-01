"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/get-profile";
import { darf } from "@/lib/berechtigungen";
import { mitErfolg } from "@/lib/erfolg";
import { ImportFehler, leseImportdatei, type Importdatei } from "@/lib/import/datei";
import { ZIELE, schlageZuordnungVor } from "@/lib/import/felder";
import {
  ADRESS_SPALTEN,
  alsWahl,
  baueImportplan,
  ladeVorhandeneAdressen,
  pruefeZuordnung,
  type Adresswerte,
  type GeplanteZeile,
  type Modus,
  type Wahlmoeglichkeit,
  type Zeilenwahl,
} from "@/lib/import/adressen";

// Der Datenimport in drei Schritten: Datei lesen, Plan zeigen, ausführen.
//
// Die Datei wird bei jedem Schritt neu hochgeladen und neu gelesen. Das
// sieht nach doppelter Arbeit aus, ist aber der einfachste Weg, der nicht
// still falsch wird: Würden die geparsten Zeilen zwischen Browser und
// Server hin- und hergeschickt, hinge die Richtigkeit des Imports an
// Daten, die im Browser lagen – und die Obergrenze für die Dateigrösse
// wäre plötzlich die Obergrenze für eine Server-Aktion.

const ZEILEN_IN_DER_VORSCHAU = 200;

/** Wie viele Zeilen auf einmal geschrieben werden. */
const STAPEL = 200;

/** Wie viele Einzelabfragen gleichzeitig laufen dürfen. */
const GLEICHZEITIG = 10;

export type DateiErgebnis =
  | {
      ok: true;
      dateiname: string;
      spalten: string[];
      /** Die ersten Zeilen, nur zum Anschauen und für die Beispielwerte. */
      beispiele: string[][];
      anzahl: number;
      abgeschnitten: number;
      vorschlag: Record<string, string>;
    }
  | { ok: false; fehler: string };

export type PlanErgebnis =
  | {
      ok: true;
      neu: number;
      aktualisieren: number;
      uebersprungen: number;
      fehler: number;
      zeilen: GeplanteZeile[];
      weitere: number;
      /**
       * Alle bestehenden Adressen – damit der Anwender eine Zeile auch
       * an eine hängen kann, die ArcoTime nicht von selbst vorschlägt.
       * Bei sehr vielen bleibt die Liste weg; dann stehen nur die
       * ähnlich heissenden zur Wahl.
       */
      adressen: Wahlmoeglichkeit[];
    }
  | { ok: false; fehler: string };

/** Ab so vielen Adressen wird die Auswahlliste unbrauchbar statt hilfreich. */
const HOECHSTENS_ZUR_WAHL = 2000;

async function nurAdmin() {
  const profil = await getCurrentProfile();
  if (!darf(profil, "einstellungen.verwalten")) {
    throw new Error("Nur Admins dürfen Daten importieren.");
  }
}

function zuordnungAus(formData: FormData): Record<string, string> {
  try {
    const roh = JSON.parse(String(formData.get("zuordnung") ?? "{}"));
    if (!roh || typeof roh !== "object" || Array.isArray(roh)) return {};
    const sauber: Record<string, string> = {};
    for (const [feld, spalte] of Object.entries(roh as Record<string, unknown>)) {
      if (typeof spalte === "string" && spalte !== "") sauber[feld] = spalte;
    }
    return sauber;
  } catch {
    return {};
  }
}

function optionenAus(formData: FormData) {
  return {
    schluesselSpeichern: formData.get("schluesselSpeichern") === "true",
    wahl: wahlAus(formData),
  };
}

/**
 * Was der Anwender je Zeile entschieden hat. Derselbe Bezug wie bei den
 * abgewählten Feldern: die Zeilennummer in der Datei.
 */
function wahlAus(formData: FormData): Record<number, Zeilenwahl> {
  const karte: Record<number, Zeilenwahl> = {};
  try {
    const roh = JSON.parse(String(formData.get("zeilenwahl") ?? "{}"));
    if (!roh || typeof roh !== "object") return karte;
    for (const [zeile, wert] of Object.entries(roh as Record<string, unknown>)) {
      const nummer = Number(zeile);
      if (!Number.isFinite(nummer) || !wert || typeof wert !== "object") continue;
      const w = wert as { art?: unknown; zielId?: unknown };
      if (w.art !== "neu" && w.art !== "anpassen" && w.art !== "uebergehen") continue;
      karte[nummer] = {
        art: w.art,
        zielId: typeof w.zielId === "string" ? w.zielId : undefined,
      };
    }
  } catch {
    // Unbrauchbare Auswahl heisst: keine Auswahl. Lieber die Vorgabe
    // als stillschweigend etwas anderes als in der Vorschau stand.
  }
  return karte;
}

/**
 * Felder, die der Anwender in der Vorschau abgewählt hat: je
 * Zeilennummer die Felder, die BLEIBEN sollen, wie sie sind.
 *
 * Die Zeilennummer ist der Bezug und nicht eine laufende Nummer der
 * Vorschau: Sie ändert sich nicht, solange dieselbe Datei und dieselbe
 * Zuordnung gelten – und ändert der Anwender eines von beiden, wirft
 * die Maske die Auswahl ohnehin weg.
 */
function ausnahmenAus(formData: FormData): Map<number, Set<string>> {
  const karte = new Map<number, Set<string>>();
  try {
    const roh = JSON.parse(String(formData.get("ausnahmen") ?? "{}"));
    if (!roh || typeof roh !== "object") return karte;
    for (const [zeile, felder] of Object.entries(roh as Record<string, unknown>)) {
      const nummer = Number(zeile);
      if (!Number.isFinite(nummer) || !Array.isArray(felder)) continue;
      karte.set(nummer, new Set(felder.filter((f): f is string => typeof f === "string")));
    }
  } catch {
    // Unbrauchbare Auswahl heisst: keine Ausnahme. Lieber alles
    // übernehmen, was die Vorschau gezeigt hat, als stillschweigend
    // etwas anderes zu tun als dort stand.
  }
  return karte;
}

async function dateiAus(formData: FormData): Promise<Importdatei> {
  const datei = formData.get("datei");
  if (!(datei instanceof File) || datei.size === 0) {
    throw new ImportFehler("Bitte zuerst eine Datei auswählen.");
  }
  return leseImportdatei(datei);
}

// ---------------------------------------------------------------------
// Schritt 1: Datei lesen
// ---------------------------------------------------------------------

export async function leseDatei(formData: FormData): Promise<DateiErgebnis> {
  try {
    await nurAdmin();
    const datei = formData.get("datei");
    if (!(datei instanceof File) || datei.size === 0) {
      return { ok: false, fehler: "Bitte eine Datei auswählen." };
    }
    const gelesen = await leseImportdatei(datei);

    if (gelesen.zeilen.length === 0) {
      return {
        ok: false,
        fehler:
          "Unter der Überschriftenzeile steht keine einzige Datenzeile. Steht die " +
          "Überschrift vielleicht nicht in Zeile 1?",
      };
    }

    return {
      ok: true,
      dateiname: datei.name,
      spalten: gelesen.spalten,
      beispiele: gelesen.zeilen.slice(0, ZEILEN_IN_DER_VORSCHAU),
      anzahl: gelesen.zeilen.length,
      abgeschnitten: gelesen.abgeschnitten,
      vorschlag: schlageZuordnungVor(ZIELE.adressen, gelesen.spalten),
    };
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e) };
  }
}

// ---------------------------------------------------------------------
// Schritt 2: Plan zeigen
// ---------------------------------------------------------------------

export async function planeImport(formData: FormData): Promise<PlanErgebnis> {
  try {
    await nurAdmin();
    const zuordnung = zuordnungAus(formData);
    const mangel = pruefeZuordnung(zuordnung);
    if (mangel) return { ok: false, fehler: mangel };

    const modus = (String(formData.get("modus") ?? "nur_neue") as Modus) === "aktualisieren"
      ? "aktualisieren"
      : "nur_neue";

    const datei = await dateiAus(formData);
    const supabase = await createClient();
    const { daten: vorhandene, fehler } = await ladeVorhandeneAdressen(supabase);
    if (fehler) return { ok: false, fehler };

    const plan = baueImportplan(datei, zuordnung, modus, vorhandene, optionenAus(formData));

    // Fehler und Änderungen zuerst: Wer 500 Zeilen importiert, schaut
    // nicht die ganze Liste durch – er schaut, was auffällt.
    const rang = { fehler: 0, aktualisieren: 1, neu: 2, uebersprungen: 3 } as const;
    const sortiert = [...plan.zeilen].sort(
      (a, b) => rang[a.befund.art] - rang[b.befund.art] || a.nummer - b.nummer
    );

    return {
      ok: true,
      neu: plan.neu,
      aktualisieren: plan.aktualisieren,
      uebersprungen: plan.uebersprungen,
      fehler: plan.fehler,
      zeilen: sortiert.slice(0, ZEILEN_IN_DER_VORSCHAU),
      weitere: Math.max(0, sortiert.length - ZEILEN_IN_DER_VORSCHAU),
      adressen:
        vorhandene.length <= HOECHSTENS_ZUR_WAHL
          ? vorhandene.map(alsWahl).sort((x, y) => x.name.localeCompare(y.name, "de-CH"))
          : [],
    };
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e) };
  }
}

// ---------------------------------------------------------------------
// Schritt 3: Ausführen
// ---------------------------------------------------------------------

export async function fuehreImportAus(formData: FormData): Promise<PlanErgebnis> {
  let meldung = "";

  try {
    await nurAdmin();
    const zuordnung = zuordnungAus(formData);
    const mangel = pruefeZuordnung(zuordnung);
    if (mangel) return { ok: false, fehler: mangel };

    const modus = (String(formData.get("modus") ?? "nur_neue") as Modus) === "aktualisieren"
      ? "aktualisieren"
      : "nur_neue";
    const dateiname = String(formData.get("dateiname") ?? "") || null;

    const datei = await dateiAus(formData);
    const supabase = await createClient();
    const { daten: vorhandene, fehler: ladeFehler } = await ladeVorhandeneAdressen(supabase);
    if (ladeFehler) return { ok: false, fehler: ladeFehler };

    const plan = baueImportplan(datei, zuordnung, modus, vorhandene, optionenAus(formData));
    const ausnahmen = ausnahmenAus(formData);

    if (plan.neu === 0 && plan.aktualisieren === 0) {
      return {
        ok: false,
        fehler:
          "Es gibt nichts zu tun: keine neue Adresse und nichts zu aktualisieren. " +
          "Die Übersicht oben sagt, woran es liegt.",
      };
    }

    // Die alten Werte sammeln, BEVOR etwas geschrieben wird. Ohne sie
    // gäbe es keinen Rückweg (siehe 0088).
    const vorher: { id: string; neu: boolean; werte?: Adresswerte }[] = [];

    // --- Aktualisieren ---
    // Die abgewählten Felder fliegen raus, BEVOR irgendetwas geschrieben
    // wird. Bleibt danach nichts mehr übrig, ist die Zeile keine
    // Änderung mehr – sie zu zählen und eine leere Aktualisierung zu
    // schreiben wäre beides falsch.
    const zuAendern = plan.zeilen.filter((z) => {
      if (z.befund.art !== "aktualisieren") return false;
      const abgewaehlt = ausnahmen.get(z.nummer);
      if (abgewaehlt) for (const feld of abgewaehlt) delete z.befund.werte[feld];
      return Object.keys(z.befund.werte).length > 0;
    });
    const nichtsMehr = plan.aktualisieren - zuAendern.length;

    // Alles abgewählt und nichts Neues: Dann ist auch nichts zu tun.
    // Ohne diese Prüfung stünde danach ein Lauf über 0 Adressen in der
    // Liste, und der Anwender hielte das für ein Ergebnis.
    if (plan.neu === 0 && zuAendern.length === 0) {
      return {
        ok: false,
        fehler:
          "Nichts zu tun: Bei allen gefundenen Adressen ist jedes abweichende Feld " +
          "abgewählt. Es gibt nichts anzulegen und nichts zu ändern.",
      };
    }

    if (zuAendern.length > 0) {
      const ids = zuAendern.map((z) => (z.befund as { treffer: { id: string } }).treffer.id);
      for (let i = 0; i < ids.length; i += STAPEL) {
        // Es kommen nie mehr Zeilen zurück, als Ids hineingehen.
        // abfrage-ok: durch die Stapelgrösse begrenzt.
        const { data, error } = await supabase
          .from("kunden")
          .select(["id", ...ADRESS_SPALTEN].join(", "))
          .in("id", ids.slice(i, i + STAPEL));
        if (error) return { ok: false, fehler: `Alte Werte nicht lesbar: ${error.message}` };
        for (const zeile of (data ?? []) as unknown as (Adresswerte & { id: string })[]) {
          const werte: Adresswerte = {};
          for (const spalte of ADRESS_SPALTEN) werte[spalte] = zeile[spalte] ?? null;
          vorher.push({ id: String(zeile.id), neu: false, werte });
        }
      }

      // Einzeln und nicht als upsert: Jede Zeile setzt andere Spalten –
      // nur die, die in IHRER Dateizeile gefüllt sind. Ein upsert über
      // alle würde die übrigen mit null überschreiben und damit still
      // Daten löschen, die in der Datei bloss nicht vorkamen.
      //
      // Einzeln heisst aber nicht nacheinander: 500 Aktualisierungen in
      // Reihe wären 500 Wartezeiten hintereinander. Zehn gleichzeitig
      // bringen das auf ein erträgliches Mass, ohne die Datenbank zu
      // überrennen.
      for (let i = 0; i < zuAendern.length; i += GLEICHZEITIG) {
        const gruppe = zuAendern.slice(i, i + GLEICHZEITIG);
        const ergebnisse = await Promise.all(
          gruppe.map((zeile) => {
            const b = zeile.befund as { werte: Adresswerte; treffer: { id: string } };
            return supabase
              .from("kunden")
              .update(b.werte)
              .eq("id", b.treffer.id)
              .then(({ error }) => ({ zeile, error }));
          })
        );
        const gescheitert = ergebnisse.find((e) => e.error);
        if (gescheitert?.error) {
          return {
            ok: false,
            fehler:
              `Zeile ${gescheitert.zeile.nummer} (${gescheitert.zeile.anzeige}) liess sich nicht ` +
              `aktualisieren: ${gescheitert.error.message}. Was bis hierher geändert wurde, ist ` +
              "nicht protokolliert und lässt sich nicht auf Knopfdruck zurücknehmen.",
          };
        }
      }
    }

    // --- Anlegen ---
    const anzulegen = plan.zeilen
      .filter((z) => z.befund.art === "neu")
      .map((z) => (z.befund as { werte: Adresswerte }).werte);

    for (let i = 0; i < anzulegen.length; i += STAPEL) {
      const { data, error } = await supabase
        .from("kunden")
        .insert(anzulegen.slice(i, i + STAPEL))
        .select("id");
      if (error) {
        return {
          ok: false,
          fehler:
            `Ab Zeile ${i + 1} der anzulegenden Adressen ging es nicht weiter: ${error.message}. ` +
            "Was vorher durchging, steht im Lauf unten und lässt sich rückgängig machen.",
        };
      }
      for (const z of data ?? []) vorher.push({ id: z.id, neu: true });
    }

    const { error: protokollFehler } = await supabase.from("import_laeufe").insert({
      ziel: "adressen",
      dateiname,
      angelegt: anzulegen.length,
      aktualisiert: zuAendern.length,
      uebersprungen: plan.uebersprungen + nichtsMehr,
      vorher,
    });
    if (protokollFehler) {
      // Die Daten stehen, nur die Spur fehlt. Das muss gesagt werden –
      // es heisst, dass dieser Lauf sich nicht zurücknehmen lässt.
      return {
        ok: false,
        fehler:
          `Der Import ist durchgelaufen (${anzulegen.length} angelegt, ${zuAendern.length} ` +
          `aktualisiert), aber der Lauf liess sich nicht protokollieren: ${protokollFehler.message}. ` +
          "Dieser Lauf lässt sich deshalb nicht auf Knopfdruck rückgängig machen.",
      };
    }

    meldung =
      `${anzulegen.length} Adressen angelegt` +
      (zuAendern.length > 0 ? `, ${zuAendern.length} aktualisiert` : "") +
      (plan.uebersprungen + nichtsMehr > 0
        ? `, ${plan.uebersprungen + nichtsMehr} übersprungen`
        : "") +
      (plan.fehler > 0 ? `, ${plan.fehler} fehlerhaft` : "") +
      ".";
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e) };
  }

  revalidatePath("/kunden");
  revalidatePath("/import");
  redirect(mitErfolg("/import", meldung));
}

// ---------------------------------------------------------------------
// Rückweg
// ---------------------------------------------------------------------

export async function widerrufeImportLauf(id: string) {
  await nurAdmin();
  const supabase = await createClient();

  const { data: lauf, error } = await supabase
    .from("import_laeufe")
    .select("id, vorher, rueckgaengig_am")
    .eq("id", id)
    .single();

  if (error || !lauf) {
    redirect(`/import?error=${encodeURIComponent("Der Lauf wurde nicht gefunden.")}`);
  }
  if (lauf.rueckgaengig_am) {
    redirect(`/import?error=${encodeURIComponent("Dieser Lauf ist bereits rückgängig gemacht.")}`);
  }

  const eintraege = (lauf.vorher ?? []) as { id: string; neu: boolean; werte?: Adresswerte }[];
  const zuLoeschen = eintraege.filter((e) => e.neu).map((e) => e.id);
  const zurueckzuschreiben = eintraege.filter((e) => !e.neu && e.werte);

  for (const e of zurueckzuschreiben) {
    const { error: updateFehler } = await supabase
      .from("kunden")
      .update(e.werte as Adresswerte)
      .eq("id", e.id);
    if (updateFehler) {
      redirect(
        `/import?error=${encodeURIComponent(
          `Eine Adresse liess sich nicht zurückschreiben: ${updateFehler.message}`
        )}`
      );
    }
  }

  // Angelegte Adressen löschen – aber nur, solange nichts daran hängt.
  // Wer seit dem Import einen Auftrag darauf erfasst hat, will diesen
  // Auftrag nicht verlieren; dann bleibt die Adresse stehen und wird
  // benannt.
  const geblieben: string[] = [];
  for (let i = 0; i < zuLoeschen.length; i += GLEICHZEITIG) {
    const ergebnisse = await Promise.all(
      zuLoeschen.slice(i, i + GLEICHZEITIG).map((kundeId) =>
        supabase
          .from("kunden")
          .delete()
          .eq("id", kundeId)
          .then(({ error: loeschFehler }) => ({ kundeId, loeschFehler }))
      )
    );
    for (const e of ergebnisse) if (e.loeschFehler) geblieben.push(e.kundeId);
  }

  const { data: profil } = await supabase.auth.getUser();
  await supabase
    .from("import_laeufe")
    .update({
      rueckgaengig_am: new Date().toISOString(),
      rueckgaengig_von: profil.user?.id ?? null,
    })
    .eq("id", id);

  revalidatePath("/kunden");
  revalidatePath("/import");

  if (geblieben.length > 0) {
    redirect(
      `/import?error=${encodeURIComponent(
        `${zuLoeschen.length - geblieben.length} von ${zuLoeschen.length} angelegten Adressen ` +
          `entfernt. ${geblieben.length} blieben stehen, weil inzwischen Aufträge, Anfragen oder ` +
          "Dokumente daran hängen – die müssten zuerst weg."
      )}`
    );
  }

  redirect(mitErfolg("/import", "Der Import wurde rückgängig gemacht."));
}

// ---------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------

// Beide Vorlagen-Aktionen leiten BEWUSST nicht weiter, sondern geben ein
// Ergebnis zurück. Eine Weiterleitung lädt die Seite neu, und damit wäre
// die gewählte Datei aus dem Dateifeld verschwunden – ein Browser kann
// sie aus Sicherheitsgründen nicht wieder hineinsetzen. Die natürliche
// Reihenfolge ist aber: Datei wählen, zuordnen, Zuordnung merken,
// importieren. Wer dafür die Datei zweimal suchen muss, merkt sich die
// Zuordnung beim nächsten Mal nicht mehr.
export type VorlagenErgebnis = { ok: true; meldung: string } | { ok: false; fehler: string };

export async function speichereVorlage(formData: FormData): Promise<VorlagenErgebnis> {
  try {
    await nurAdmin();
    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { ok: false, fehler: "Bitte der Vorlage einen Namen geben." };

    const zuordnung = zuordnungAus(formData);
    if (Object.keys(zuordnung).length === 0) {
      return { ok: false, fehler: "Die Vorlage wäre leer – bitte zuerst Felder zuordnen." };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("import_vorlagen")
      .upsert(
        { ziel: "adressen", name, zuordnung },
        { onConflict: "organisation_id,ziel,name" }
      );

    if (error) return { ok: false, fehler: error.message };

    revalidatePath("/import");
    return { ok: true, meldung: `Vorlage „${name}“ gespeichert.` };
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e) };
  }
}

export async function loescheVorlage(id: string): Promise<VorlagenErgebnis> {
  try {
    await nurAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("import_vorlagen").delete().eq("id", id);
    if (error) return { ok: false, fehler: error.message };
    revalidatePath("/import");
    return { ok: true, meldung: "Vorlage gelöscht." };
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e) };
  }
}
