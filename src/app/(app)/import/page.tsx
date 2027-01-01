import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/get-profile";
import { darf } from "@/lib/berechtigungen";
import { ZIELE } from "@/lib/import/felder";
import { ImportMaske, type Lauf, type Vorlage } from "@/components/import-maske";

// Ein Import kann ein paar Sekunden laufen – fünfhundert Adressen sind
// fünfhundert Schreibvorgänge samt Trigger für den Adress-Schlüssel und
// Eintrag im Änderungsprotokoll. Die Vorgabe von 15 Sekunden wäre knapp.
export const maxDuration = 120;

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const profile = await getCurrentProfile();
  if (!darf(profile, "einstellungen.verwalten")) redirect("/");

  const supabase = await createClient();
  const [{ data: vorlagen }, { data: laeufe }] = await Promise.all([
    // Beide Listen sind je Organisation klein und fest begrenzt – eine
    // bewusste Obergrenze, keine versehentlich unbegrenzte Abfrage.
    // abfrage-ok: eigene Grenze, zwanzig Vorlagen sind genug zur Auswahl.
    supabase
      .from("import_vorlagen")
      .select("id, name, zuordnung")
      .eq("ziel", "adressen")
      .order("name")
      .limit(20),
    // abfrage-ok: eigene Grenze, die letzten zwanzig Läufe.
    supabase
      .from("import_laeufe")
      .select(
        "id, dateiname, ausgefuehrt_am, angelegt, aktualisiert, uebersprungen, rueckgaengig_am, profiles!import_laeufe_ausgefuehrt_von_fkey(name)"
      )
      .eq("ziel", "adressen")
      .order("ausgefuehrt_am", { ascending: false })
      .limit(20),
  ]);

  return (
    <ImportMaske
      fehler={error}
      felder={ZIELE.adressen.felder}
      vorlagen={(vorlagen ?? []) as unknown as Vorlage[]}
      laeufe={(laeufe ?? []) as unknown as Lauf[]}
    />
  );
}
