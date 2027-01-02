"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { bereichsende } from "@/lib/filter-bereich";

export type FilterEintrag = {
  key: string;
  titel: string;
  art: "vorhanden" | "bereich" | "auswahl";
  /** Nur bei „auswahl": die Werte, die im Bestand vorkommen. */
  werte?: { wert: string; anzahl: number }[];
};

// Filter je Spalte.
//
// Steht neben „Spalten", weil es dieselbe Art Entscheidung ist – was
// sehe ich, was nicht –, und weil der Wunsch beim Draufschauen
// entsteht: „Wen können wir eigentlich anschreiben?"
//
// „Gefüllt oder leer" kann jede Spalte – das ist die Frage nach der
// Datenqualität, und sie stellt sich überall. PLZ und Ort können
// zusätzlich mehr: einen Bereich und eine Auswahl der vorkommenden
// Werte. Wer einen Ort sucht, will ihn auswählen und nicht
// buchstabieren; wer nach 4000 bis 4999 fragt, will keine Liste aller
// Postleitzahlen.
//
// Beides zugleich wäre widersprüchlich („Ort: Oftringen" und „ohne
// Ort"), deshalb hebt das eine das andere auf – still, aber sichtbar:
// Das andere Feld steht danach auf „alle".

// Ab wie vielen Werten die Auswahlliste ein Suchfeld bekommt. Darunter
// sieht man die ganze Liste auf einen Blick, und ein Suchfeld wäre ein
// Bedienschritt für nichts.
const SUCHE_AB = 12;

export function SpaltenFilter({ alle }: { alle: FilterEintrag[] }) {
  const [offen, setOffen] = useState(false);
  const router = useRouter();
  const params = useSearchParams();

  /**
   * Was in den „von – bis"-Feldern steht, solange niemand navigiert hat.
   *
   * Die Felder waren unkontrolliert (`defaultValue`), und React schreibt
   * einen solchen Wert nach dem ersten Mal nicht mehr neu. „Alle Filter
   * entfernen" nahm den Filter also weg, liess die Zahlen aber stehen,
   * bis man das Fenster schloss und wieder öffnete – die Maske behauptete
   * einen Filter, den die Liste nicht hatte.
   *
   * Jetzt zeigt das Feld den Entwurf, wenn es einen gibt, sonst den Wert
   * aus der Adresse. Nach jeder Navigation ist der Entwurf weg.
   */
  const [entwurf, setEntwurf] = useState<Record<string, string>>({});

  // Zurücksetzen beim Rendern und nicht in einem Effekt: Ein Effekt
  // liefe NACH dem Zeichnen, und für einen Augenblick stünde die alte
  // Zahl im Feld. React nennt das „Zustand anpassen, wenn sich etwas
  // geändert hat"; `gesehen` merkt sich, welche Adresse schon verarbeitet
  // ist.
  const adresse = params.toString();
  const [gesehen, setGesehen] = useState(adresse);
  if (gesehen !== adresse) {
    setGesehen(adresse);
    setEntwurf({});
  }

  /** Die Sucheingabe über einer Auswahlliste. Gehört zur Ansicht und
   *  nicht in die Adresse: Sie filtert die LISTE, nicht die Daten. */
  const [suche, setSuche] = useState<Record<string, string>>({});

  function bereichswert(name: string) {
    return entwurf[name] ?? bereichsende(params.get(name)) ?? "";
  }

  function uebernimm(key: string, name: string, roh: string) {
    const wert = bereichsende(roh) ?? "";
    setEntwurf((a) => ({ ...a, [name]: wert }));
    setze(key, name, wert);
  }

  function schliesse() {
    setOffen(false);
    setSuche({});
  }

  const anzahlAktiv = alle.filter((s) => {
    const w = params.get(`f_${s.key}`);
    if (w === "mit" || w === "ohne") return true;
    if (s.art === "bereich")
      return (
        bereichsende(params.get(`fv_${s.key}`)) !== null ||
        bereichsende(params.get(`fb_${s.key}`)) !== null
      );
    if (s.art === "auswahl") return Boolean(params.get(`fw_${s.key}`));
    return false;
  }).length;

  /**
   * Setzt einen Filter – und räumt weg, was ihm widerspricht.
   *
   * „Ort: Oftringen" und „ohne Ort" schliessen sich aus. Statt die
   * Kombination zu verbieten und eine Meldung anzuzeigen, gewinnt die
   * letzte Eingabe und das andere Feld geht auf „alle" zurück. Das
   * sieht man, und man muss es nicht verstehen.
   */
  function setze(key: string, name: string, wert: string) {
    const neu = new URLSearchParams(params.toString());
    if (wert === "") neu.delete(name);
    else neu.set(name, wert);

    if (wert !== "") {
      if (name.startsWith("f_")) {
        neu.delete(`fv_${key}`);
        neu.delete(`fb_${key}`);
        neu.delete(`fw_${key}`);
      } else {
        neu.delete(`f_${key}`);
      }
    }
    router.push(`?${neu.toString()}`);
  }

  function alleWeg() {
    const neu = new URLSearchParams(params.toString());
    for (const s of alle) {
      neu.delete(`f_${s.key}`);
      neu.delete(`fv_${s.key}`);
      neu.delete(`fb_${s.key}`);
      neu.delete(`fw_${s.key}`);
    }
    router.push(`?${neu.toString()}`);
  }

  if (alle.length === 0) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOffen((o) => !o)}
        aria-expanded={offen}
        className={`rounded border px-3 py-1.5 text-sm ${
          anzahlAktiv > 0
            ? "border-arcos-steel bg-arcos-steel/10 text-arcos-navy"
            : "bg-white text-gray-600 hover:bg-gray-50"
        }`}
      >
        Filter
        {anzahlAktiv > 0 && (
          <span className="ml-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-arcos-steel px-1 text-xs font-medium text-white">
            {anzahlAktiv}
          </span>
        )}
      </button>

      {offen && (
        <div className="absolute right-0 z-20 mt-1 w-96 max-h-[70vh] overflow-y-auto rounded-lg border bg-white p-4 shadow-lg">
          <ul className="space-y-3">
            {alle.map((s) => (
              <li key={s.key}>
                <label
                  className="block text-sm font-medium mb-1"
                  htmlFor={`filter-${s.key}`}
                >
                  {s.titel}
                </label>

                <div className="space-y-1.5">
                  <select
                    id={`filter-${s.key}`}
                    value={params.get(`f_${s.key}`) ?? ""}
                    onChange={(e) => setze(s.key, `f_${s.key}`, e.target.value)}
                    className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                  >
                    <option value="">alle</option>
                    <option value="mit">nur mit {s.titel}</option>
                    <option value="ohne">nur ohne {s.titel}</option>
                  </select>

                  {s.art === "bereich" && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`${s.titel} von`}
                        value={bereichswert(`fv_${s.key}`)}
                        onChange={(e) =>
                          setEntwurf((a) => ({ ...a, [`fv_${s.key}`]: e.target.value }))
                        }
                        onBlur={(e) => uebernimm(s.key, `fv_${s.key}`, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        placeholder="von"
                        className="w-24 rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                      />
                      <span className="text-gray-400">–</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`${s.titel} bis`}
                        value={bereichswert(`fb_${s.key}`)}
                        onChange={(e) =>
                          setEntwurf((a) => ({ ...a, [`fb_${s.key}`]: e.target.value }))
                        }
                        onBlur={(e) => uebernimm(s.key, `fb_${s.key}`, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        placeholder="bis"
                        className="w-24 rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                      />
                      {/* Eines von beiden genügt – „ab 4000" ist eine
                          ebenso übliche Frage wie „4000 bis 4999". */}
                      <span className="text-xs text-gray-400">eines genügt</span>
                    </div>
                  )}

                  {s.art === "auswahl" &&
                    (() => {
                      const werte = s.werte ?? [];
                      const gewaehlt = params.get(`fw_${s.key}`) ?? "";
                      const text = (suche[s.key] ?? "").trim().toLowerCase();

                      // Der gewählte Wert bleibt IMMER in der Liste, auch
                      // wenn die Suche ihn nicht trifft. Sonst stünde im
                      // Feld nichts, während die Liste daneben gefiltert
                      // ist – das sieht aus wie „kein Filter".
                      const sichtbar = text
                        ? werte.filter(
                            (w) =>
                              w.wert.toLowerCase().includes(text) || w.wert === gewaehlt,
                          )
                        : werte;
                      const treffer = text
                        ? sichtbar.filter((w) => w.wert.toLowerCase().includes(text))
                        : sichtbar;

                      // Wie viele Zeilen die Liste offen zeigt. Solange
                      // gesucht wird, bleibt sie offen – auch beim LETZTEN
                      // Treffer. Sie dort zuklappen zu lassen hiesse: erst
                      // zu Ende tippen, dann die Liste wieder aufklappen,
                      // um das zu wählen, was als Einziges dasteht.
                      // Mindestens zwei Zeilen, weil `size={1}` wieder wie
                      // ein zugeklapptes Feld aussieht.
                      const zeilen =
                        text && sichtbar.length > 0
                          ? Math.min(Math.max(sichtbar.length + 1, 2), 8)
                          : undefined;

                      return (
                        <div className="space-y-1.5">
                          {werte.length >= SUCHE_AB && (
                            <input
                              type="search"
                              aria-label={`${s.titel} in der Liste suchen`}
                              value={suche[s.key] ?? ""}
                              onChange={(e) =>
                                setSuche((a) => ({ ...a, [s.key]: e.target.value }))
                              }
                              // Bleibt genau einer übrig, setzt die
                              // Eingabetaste ihn. Wer den Ort ganz
                              // ausschreibt, hat sich entschieden und soll
                              // nicht noch in die Liste greifen müssen.
                              onKeyDown={(e) => {
                                if (e.key !== "Enter") return;
                                e.preventDefault();
                                if (treffer.length === 1)
                                  setze(s.key, `fw_${s.key}`, treffer[0].wert);
                              }}
                              placeholder={`${s.titel} suchen – grenzt die Liste ein`}
                              className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                            />
                          )}

                          <select
                            aria-label={`${s.titel} auswählen`}
                            value={gewaehlt}
                            onChange={(e) => setze(s.key, `fw_${s.key}`, e.target.value)}
                            size={zeilen}
                            className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                          >
                            <option value="">– bestimmten {s.titel} wählen –</option>
                            {sichtbar.map((w) => (
                              <option key={w.wert} value={w.wert}>
                                {w.wert} ({w.anzahl})
                              </option>
                            ))}
                          </select>

                          {text && treffer.length === 0 && (
                            <p className="text-xs text-gray-500">
                              Kein {s.titel} mit „{suche[s.key]}“.
                            </p>
                          )}
                        </div>
                      );
                    })()}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between border-t pt-3">
            <button
              type="button"
              onClick={alleWeg}
              disabled={anzahlAktiv === 0}
              className="text-sm text-gray-500 hover:underline disabled:opacity-50 disabled:no-underline"
            >
              Alle Filter entfernen
            </button>
            <button
              type="button"
              onClick={schliesse}
              className="rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
            >
              Schliessen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
