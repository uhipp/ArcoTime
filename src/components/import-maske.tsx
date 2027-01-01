"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import type { Importfeld } from "@/lib/import/felder";
import {
  fuehreImportAus,
  leseDatei,
  loescheVorlage,
  planeImport,
  speichereVorlage,
  widerrufeImportLauf,
  type DateiErgebnis,
  type PlanErgebnis,
} from "@/app/actions/import";

// Die Importmaske: links die Zuordnung, rechts die Daten.
//
// Die Anordnung ist aus einem Grund so, wie sie ist: Wer zuordnet, muss
// SEHEN, was in der Spalte steht. Eine Auswahlliste mit Spaltennamen
// allein reicht nicht – "Adresse2" sagt nichts, "Baselmattweg 45" sagt
// alles. Deshalb steht neben jedem Feld ein Beispielwert aus der Datei,
// und die ganze Datei steht daneben.
//
// Die Datei bleibt im Browser und wird bei jedem Schritt neu hochgeladen
// (siehe actions/import.ts). Das ist der Grund für den Dateiverweis hier
// statt eines Zustands auf dem Server.

export type Vorlage = { id: string; name: string; zuordnung: Record<string, string> };

export type Lauf = {
  id: string;
  dateiname: string | null;
  ausgefuehrt_am: string;
  angelegt: number;
  aktualisiert: number;
  uebersprungen: number;
  rueckgaengig_am: string | null;
  profiles: { name: string } | null;
};

const BEFUND_FARBE: Record<string, string> = {
  neu: "bg-green-50 text-green-800",
  aktualisieren: "bg-blue-50 text-blue-800",
  uebersprungen: "bg-gray-100 text-gray-600",
  fehler: "bg-red-50 text-red-700",
};

const BEFUND_WORT: Record<string, string> = {
  neu: "Neu",
  aktualisieren: "Ändern",
  uebersprungen: "Übergehen",
  fehler: "Fehler",
};

export function ImportMaske({
  felder,
  vorlagen,
  laeufe,
  fehler,
}: {
  felder: Importfeld[];
  vorlagen: Vorlage[];
  laeufe: Lauf[];
  /** Meldung aus einer Aktion, die weitergeleitet hat (Vorlage, Widerruf). */
  fehler?: string;
}) {
  const dateiFeld = useRef<HTMLInputElement>(null);
  const [gelesen, setGelesen] = useState<DateiErgebnis | null>(null);
  const [zuordnung, setZuordnung] = useState<Record<string, string>>({});
  const [modus, setModus] = useState<"nur_neue" | "aktualisieren">("nur_neue");
  const [plan, setPlan] = useState<PlanErgebnis | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState<string | null>(null);
  const [vorlagenName, setVorlagenName] = useState("");
  const [gewaehlteVorlage, setGewaehlteVorlage] = useState("");
  const [laeuft, starte] = useTransition();
  const router = useRouter();

  const spalten = gelesen?.ok ? gelesen.spalten : [];

  /** Erster nicht leerer Wert dieser Spalte – als Beispiel neben dem Feld. */
  function beispiel(spalte: string): string {
    if (!gelesen?.ok) return "";
    const i = gelesen.spalten.indexOf(spalte);
    if (i < 0) return "";
    for (const zeile of gelesen.beispiele.slice(0, 20)) {
      if (zeile[i]) return zeile[i];
    }
    return "";
  }

  function baueFormular(): FormData | null {
    const datei = dateiFeld.current?.files?.[0];
    if (!datei) {
      setMeldung("Die Datei ist nicht mehr gewählt – bitte noch einmal auswählen.");
      return null;
    }
    const fd = new FormData();
    fd.set("datei", datei);
    fd.set("zuordnung", JSON.stringify(zuordnung));
    fd.set("modus", modus);
    fd.set("dateiname", datei.name);
    return fd;
  }

  function dateiGewaehlt() {
    const datei = dateiFeld.current?.files?.[0];
    setPlan(null);
    setMeldung(null);
    if (!datei) {
      setGelesen(null);
      setZuordnung({});
      return;
    }
    const fd = new FormData();
    fd.set("datei", datei);
    starte(async () => {
      const ergebnis = await leseDatei(fd);
      setGelesen(ergebnis);
      // Der Vorschlag ist ein Vorschlag: Er steht sichtbar in den
      // Auswahllisten und lässt sich Feld für Feld ändern.
      setZuordnung(ergebnis.ok ? ergebnis.vorschlag : {});
    });
  }

  function pruefen() {
    const fd = baueFormular();
    if (!fd) return;
    setMeldung(null);
    starte(async () => setPlan(await planeImport(fd)));
  }

  function importieren() {
    const fd = baueFormular();
    if (!fd) return;
    setMeldung(null);
    starte(async () => {
      // Geht es durch, leitet die Aktion weiter und hier kommt nichts an.
      const ergebnis = await fuehreImportAus(fd);
      if (ergebnis && !ergebnis.ok) setMeldung(ergebnis.fehler);
    });
  }

  function vorlageSpeichern() {
    const fd = new FormData();
    fd.set("name", vorlagenName);
    fd.set("zuordnung", JSON.stringify(zuordnung));
    setMeldung(null);
    setErfolg(null);
    starte(async () => {
      const ergebnis = await speichereVorlage(fd);
      if (ergebnis.ok) {
        setErfolg(ergebnis.meldung);
        setVorlagenName("");
        // Nur die Liste der Vorlagen neu holen. Die gewählte Datei bleibt
        // im Dateifeld stehen – ein Neuladen würde sie verlieren.
        router.refresh();
      } else {
        setMeldung(ergebnis.fehler);
      }
    });
  }

  function vorlageLoeschen(v: Vorlage) {
    if (!confirm(`Vorlage „${v.name}“ löschen?`)) return;
    setMeldung(null);
    setErfolg(null);
    starte(async () => {
      const ergebnis = await loescheVorlage(v.id);
      if (ergebnis.ok) {
        setErfolg(ergebnis.meldung);
        if (gewaehlteVorlage === v.id) setGewaehlteVorlage("");
        router.refresh();
      } else {
        setMeldung(ergebnis.fehler);
      }
    });
  }

  const zugeordnet = Object.keys(zuordnung).length;
  const darfPruefen = Boolean(gelesen?.ok) && Boolean(zuordnung.name) && !laeuft;

  return (
    <div data-vollbild className="h-full flex flex-col">
      <div className="shrink-0 px-4 pt-4 pb-3">
        <h1 className="text-2xl font-semibold">Datenimport</h1>
        <p className="text-sm text-gray-500 mt-1">
          Adressen aus einer Excel- oder CSV-Datei übernehmen. Links sagt ihr,
          welche Spalte welches Feld ist; rechts steht die Datei, damit ihr beim
          Zuordnen seht, was drinsteht.
        </p>
      </div>

      {(meldung || fehler || (gelesen && !gelesen.ok)) && (
        <div className="shrink-0 mx-4 mb-3 rounded bg-red-50 text-red-700 text-sm px-3 py-2">
          {meldung ?? (gelesen && !gelesen.ok ? gelesen.fehler : fehler)}
        </div>
      )}
      {erfolg && (
        <div className="shrink-0 mx-4 mb-3 rounded bg-green-50 text-green-800 text-sm px-3 py-2">
          {erfolg}
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[24rem_1fr] gap-4 px-4 pb-4">
        {/* ---------------- links: Datei und Zuordnung ---------------- */}
        <div className="min-h-0 overflow-y-auto space-y-4 pr-1">
          <section className="rounded-lg border bg-white p-4 space-y-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="datei">
                Importdatei
              </label>
              <input
                id="datei"
                ref={dateiFeld}
                type="file"
                accept=".xlsx,.xlsm,.csv,.txt"
                onChange={dateiGewaehlt}
                className="w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-arcos-steel file:px-3 file:py-1.5 file:text-sm file:text-white hover:file:bg-arcos-navy"
              />
              <p className="text-xs text-gray-400 mt-1">
                Excel (.xlsx) oder CSV. Die Feldnamen müssen in Zeile 1 stehen.
              </p>
            </div>

            {gelesen?.ok && (
              <p className="rounded bg-blue-50 text-blue-900 text-xs px-3 py-2">
                <strong>{gelesen.dateiname}</strong> · {gelesen.anzahl.toLocaleString("de-CH")}{" "}
                {gelesen.anzahl === 1 ? "Zeile" : "Zeilen"} · {gelesen.spalten.length} Spalten
                {gelesen.abgeschnitten > 0 && (
                  <>
                    {" "}
                    · <strong>{gelesen.abgeschnitten} Zeilen abgeschnitten</strong> (es werden
                    höchstens 10 000 auf einmal gelesen)
                  </>
                )}
              </p>
            )}

            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="ziel">
                Import in
              </label>
              <select
                id="ziel"
                disabled
                className="w-full rounded border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-600"
              >
                <option>Adressen (Kunden und Geschäftspartner)</option>
              </select>
            </div>

            {vorlagen.length > 0 && (
              <div>
                <label className="block text-sm font-medium mb-1" htmlFor="vorlage">
                  Gespeicherte Zuordnung
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="vorlage"
                    value={gewaehlteVorlage}
                    onChange={(e) => {
                      setGewaehlteVorlage(e.target.value);
                      const v = vorlagen.find((x) => x.id === e.target.value);
                      if (v) {
                        setZuordnung(v.zuordnung);
                        setPlan(null);
                      }
                    }}
                    className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                  >
                    <option value="">– wählen –</option>
                    {vorlagen.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                  {/* Nur zur gewählten Vorlage. Eine Liste aller Namen
                      neben der Auswahlliste, die dieselben Namen führt,
                      sagt nichts Zweites. */}
                  {gewaehlteVorlage && (
                    <button
                      type="button"
                      onClick={() => {
                        const v = vorlagen.find((x) => x.id === gewaehlteVorlage);
                        if (v) vorlageLoeschen(v);
                      }}
                      className="text-xs text-gray-400 hover:text-red-600 whitespace-nowrap"
                    >
                      entfernen
                    </button>
                  )}
                </div>
              </div>
            )}

            <fieldset>
              <legend className="block text-sm font-medium mb-1">
                Adressen, die es schon gibt
              </legend>
              <label className="flex items-start gap-2 text-sm mb-1">
                <input
                  type="radio"
                  name="modus"
                  checked={modus === "nur_neue"}
                  onChange={() => {
                    setModus("nur_neue");
                    setPlan(null);
                  }}
                  className="mt-0.5"
                />
                <span>
                  Übergehen
                  <span className="block text-xs text-gray-500">
                    Nur anlegen, was fehlt. Nichts Bestehendes wird angefasst.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="modus"
                  checked={modus === "aktualisieren"}
                  onChange={() => {
                    setModus("aktualisieren");
                    setPlan(null);
                  }}
                  className="mt-0.5"
                />
                <span>
                  Mit den Werten aus der Datei aktualisieren
                  <span className="block text-xs text-gray-500">
                    Überschreibt nur Felder, die in der Datei gefüllt sind. Leere
                    Spalten lassen den bisherigen Wert stehen.
                  </span>
                </span>
              </label>
              <p className="text-xs text-gray-400 mt-2">
                Wiedererkannt wird eine Adresse an Name und Vorname; die PLZ
                entscheidet erst, wenn mehrere gleich heissen. Umlaute und ihre
                Umschrift gelten als gleich („Grüninger“ = „Grueninger“). Heisst
                etwas nur ähnlich, wird es angelegt – mit einem Hinweis in der
                Vorschau.
              </p>
            </fieldset>
          </section>

          {/* Die Zuordnung */}
          <section className="rounded-lg border bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-500 mb-1">Feldzuordnung</h2>
            {!gelesen?.ok ? (
              <p className="text-sm text-gray-500">
                Erst die Datei wählen – danach stehen hier die Felder von ArcoTime
                und daneben die Spalten eurer Datei.
              </p>
            ) : (
              <>
                <p className="text-xs text-gray-400 mb-3">
                  {zugeordnet} von {felder.length} Feldern zugeordnet. Nicht
                  zugeordnete Felder bleiben leer bzw. behalten ihren Standardwert.
                </p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500">
                      <th className="pb-1 font-medium">Datenfeld</th>
                      <th className="pb-1 font-medium">Spalte in der Datei</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {felder.map((feld) => {
                      const gewaehlt = zuordnung[feld.schluessel] ?? "";
                      const probe = gewaehlt ? beispiel(gewaehlt) : "";
                      return (
                        <tr key={feld.schluessel}>
                          <td className="py-1.5 pr-2 align-top w-[9rem]">
                            <span className={feld.pflicht ? "font-medium" : ""}>
                              {feld.label}
                              {feld.pflicht && <span className="text-red-600"> *</span>}
                            </span>
                            {feld.hinweis && (
                              <span className="block text-[11px] leading-tight text-gray-400">
                                {feld.hinweis}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 align-top">
                            <select
                              value={gewaehlt}
                              onChange={(e) => {
                                setZuordnung((bisher) => {
                                  const neu = { ...bisher };
                                  if (e.target.value === "") delete neu[feld.schluessel];
                                  else neu[feld.schluessel] = e.target.value;
                                  return neu;
                                });
                                setPlan(null);
                              }}
                              className={`w-full rounded border px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel ${
                                feld.pflicht && !gewaehlt
                                  ? "border-red-300 bg-red-50"
                                  : "border-gray-300"
                              }`}
                            >
                              <option value="">– nicht übernehmen –</option>
                              {spalten.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            {probe && (
                              <span className="block text-[11px] leading-tight text-gray-400 truncate">
                                z.B. {probe}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={pruefen}
                    disabled={!darfPruefen}
                    className="rounded bg-arcos-steel px-4 py-2 text-sm font-medium text-white hover:bg-arcos-navy disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {laeuft ? "Einen Moment…" : "Import prüfen"}
                  </button>
                </div>

                <div className="mt-4 border-t pt-3">
                  <label className="block text-xs text-gray-500 mb-1" htmlFor="vorlagenname">
                    Diese Zuordnung für das nächste Mal merken
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="vorlagenname"
                      value={vorlagenName}
                      onChange={(e) => setVorlagenName(e.target.value)}
                      placeholder="z.B. Comatic Adressen"
                      className="flex-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                    />
                    <button
                      type="button"
                      onClick={vorlageSpeichern}
                      disabled={laeuft || vorlagenName.trim() === ""}
                      className="rounded border px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      Vorlage speichern
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Ausgeführte Läufe */}
          <section className="rounded-lg border bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-500 mb-1">Ausgeführte Importe</h2>
            <p className="text-xs text-gray-400 mb-3">
              Ein Lauf bleibt hier stehen, auch wenn er rückgängig gemacht wurde –
              die Spur ist der Zweck.
            </p>
            {laeufe.length === 0 ? (
              <p className="text-sm text-gray-500">Noch nichts importiert.</p>
            ) : (
              <ul className="divide-y">
                {laeufe.map((l) => (
                  <li key={l.id} className="py-2 flex flex-wrap items-center gap-2">
                    <span className="flex-1 min-w-[12rem]">
                      <span className="block text-sm">
                        {l.angelegt} angelegt
                        {l.aktualisiert > 0 && `, ${l.aktualisiert} geändert`}
                        {l.uebersprungen > 0 && `, ${l.uebersprungen} übergangen`}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {new Date(l.ausgefuehrt_am).toLocaleString("de-CH")} ·{" "}
                        {l.profiles?.name ?? "Unbekannt"}
                        {l.dateiname && ` · ${l.dateiname}`}
                        {l.rueckgaengig_am &&
                          ` · rückgängig gemacht am ${new Date(
                            l.rueckgaengig_am
                          ).toLocaleString("de-CH")}`}
                      </span>
                    </span>
                    {!l.rueckgaengig_am && (
                      <WiderrufKnopf lauf={l} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* ---------------- rechts: Daten und Prüfergebnis ---------------- */}
        <div className="min-h-0 flex flex-col rounded-lg border bg-white overflow-hidden">
          {plan ? (
            <Pruefergebnis
              plan={plan}
              laeuft={laeuft}
              onImportieren={importieren}
              onZurueck={() => setPlan(null)}
            />
          ) : (
            <Dateivorschau gelesen={gelesen} zuordnung={zuordnung} />
          )}
        </div>
      </div>
    </div>
  );
}

// Der Widerruf steht in einem eigenen Formular (DeleteButton), darf also
// nicht in einem anderen stecken – hier steckt keiner.
function WiderrufKnopf({ lauf }: { lauf: Lauf }) {
  return (
    <DeleteButton
      action={widerrufeImportLauf.bind(null, lauf.id)}
      label="Rückgängig machen"
      confirmText={
        `Diesen Import rückgängig machen? Die ${lauf.angelegt} angelegten Adressen werden ` +
        `gelöscht` +
        (lauf.aktualisiert > 0
          ? `, die ${lauf.aktualisiert} geänderten auf den Stand von vorher zurückgesetzt`
          : "") +
        ". Adressen, an denen inzwischen Aufträge hängen, bleiben stehen."
      }
    />
  );
}

function Dateivorschau({
  gelesen,
  zuordnung,
}: {
  gelesen: DateiErgebnis | null;
  zuordnung: Record<string, string>;
}) {
  if (!gelesen?.ok) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <p className="text-sm text-gray-500 max-w-sm">
          Hier steht gleich eure Datei. Wählt links eine Excel- oder CSV-Datei –
          ArcoTime liest die Überschriften aus Zeile 1 und schlägt die Zuordnung
          vor.
        </p>
      </div>
    );
  }

  const genutzt = new Set(Object.values(zuordnung));

  return (
    <>
      <div className="shrink-0 border-b px-4 py-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-500">Inhalt der Datei</h2>
        <span className="text-xs text-gray-400">
          erste {Math.min(gelesen.beispiele.length, gelesen.anzahl).toLocaleString("de-CH")} von{" "}
          {gelesen.anzahl.toLocaleString("de-CH")} Zeilen · zugeordnete Spalten sind hervorgehoben
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="text-sm whitespace-nowrap">
          <thead className="sticky top-0 bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-2 py-2 font-medium border-b">#</th>
              {gelesen.spalten.map((s) => (
                <th
                  key={s}
                  className={`px-3 py-2 font-medium border-b ${
                    genutzt.has(s) ? "text-arcos-navy bg-blue-50" : ""
                  }`}
                >
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {gelesen.beispiele.map((zeile, i) => (
              <tr key={i}>
                <td className="px-2 py-1 text-xs text-gray-400">{i + 2}</td>
                {gelesen.spalten.map((s, j) => (
                  <td
                    key={s}
                    className={`px-3 py-1 ${genutzt.has(s) ? "" : "text-gray-400"}`}
                  >
                    {zeile[j]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Pruefergebnis({
  plan,
  laeuft,
  onImportieren,
  onZurueck,
}: {
  plan: PlanErgebnis;
  laeuft: boolean;
  onImportieren: () => void;
  onZurueck: () => void;
}) {
  if (!plan.ok) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="rounded bg-red-50 text-red-700 text-sm px-3 py-2 max-w-md">{plan.fehler}</p>
        <button type="button" onClick={onZurueck} className="text-sm text-arcos-steel hover:underline">
          Zurück zur Datei
        </button>
      </div>
    );
  }

  const nichts = plan.neu === 0 && plan.aktualisieren === 0;

  return (
    <>
      <div className="shrink-0 border-b px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Zahl wert={plan.neu} wort="neu" farbe="bg-green-100 text-green-800" />
          <Zahl wert={plan.aktualisieren} wort="zu ändern" farbe="bg-blue-100 text-blue-800" />
          <Zahl wert={plan.uebersprungen} wort="übergangen" farbe="bg-gray-100 text-gray-600" />
          <Zahl wert={plan.fehler} wort="fehlerhaft" farbe="bg-red-100 text-red-700" />
          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={onZurueck}
              className="text-sm text-gray-500 hover:underline"
            >
              Zurück zur Datei
            </button>
            <button
              type="button"
              onClick={onImportieren}
              disabled={laeuft || nichts}
              className="rounded bg-arcos-steel px-4 py-2 text-sm font-medium text-white hover:bg-arcos-navy disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {laeuft
                ? "Wird importiert…"
                : nichts
                  ? "Nichts zu importieren"
                  : `${plan.neu + plan.aktualisieren} Adressen importieren`}
            </button>
          </div>
        </div>
        {plan.fehler > 0 && (
          <p className="mt-2 rounded bg-amber-50 text-amber-900 text-xs px-3 py-2">
            Fehlerhafte Zeilen werden übergangen, der Rest läuft durch. Wer sie
            mitnehmen will, korrigiert sie in der Datei und importiert noch
            einmal – schon Angelegtes wird dann übergangen.
          </p>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-3 py-2 font-medium border-b">Zeile</th>
              <th className="px-3 py-2 font-medium border-b">Was passiert</th>
              <th className="px-3 py-2 font-medium border-b">Adresse</th>
              <th className="px-3 py-2 font-medium border-b">Bemerkung</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {plan.zeilen.map((z) => {
              const b = z.befund;
              const werte = "werte" in b ? b.werte : null;
              // Erst innerhalb der Zeile verbinden, dann die Teile mit
              // Komma. Sonst steht bei einer Adresse ohne Strasse ein
              // Komma am Anfang: „, 6003 Luzern".
              const ort = werte
                ? [
                    [werte.strasse, werte.hausnummer].filter(Boolean).join(" "),
                    [werte.plz, werte.ort].filter(Boolean).join(" "),
                  ]
                    .filter(Boolean)
                    .join(", ")
                : "";
              return (
                <tr key={z.nummer}>
                  <td className="px-3 py-1.5 text-xs text-gray-400">{z.nummer}</td>
                  <td className="px-3 py-1.5">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${BEFUND_FARBE[b.art]}`}
                    >
                      {BEFUND_WORT[b.art]}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <span className="font-medium">{z.anzeige}</span>
                    {ort && <span className="block text-xs text-gray-400">{ort}</span>}
                  </td>
                  <td className="px-3 py-1.5 text-xs text-gray-500">
                    {"grund" in b ? (
                      b.grund
                    ) : b.hinweis ? (
                      <span className="text-amber-700">{b.hinweis}</span>
                    ) : (
                      ""
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {plan.weitere > 0 && (
          <p className="px-3 py-3 text-xs text-gray-400">
            … und {plan.weitere.toLocaleString("de-CH")} weitere Zeilen. Die
            Zusammenfassung oben zählt alle.
          </p>
        )}
      </div>
    </>
  );
}

function Zahl({ wert, wort, farbe }: { wert: number; wort: string; farbe: string }) {
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <span
        className={`inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-full px-2 font-medium ${
          wert === 0 ? "bg-gray-100 text-gray-400" : farbe
        }`}
      >
        {wert}
      </span>
      <span className={wert === 0 ? "text-gray-400" : ""}>{wort}</span>
    </span>
  );
}
