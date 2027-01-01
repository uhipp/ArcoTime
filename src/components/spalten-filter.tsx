"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type Eintrag = { key: string; titel: string };

// Filter je Spalte: alle, mit Wert, ohne Wert.
//
// Steht neben „Spalten", weil es dieselbe Art Entscheidung ist – was
// sehe ich, was nicht –, und weil der Wunsch beim Draufschauen
// entsteht: „Wen können wir eigentlich anschreiben?"
//
// Bewusst drei Zustände und keine Abfragesprache. Das beantwortet die
// Frage, die im Betrieb gestellt wird, und es gibt keine Eingabe, die
// man falsch machen kann. Wer mehr braucht, exportiert und filtert in
// Excel weiter – dafür ist der Knopf daneben da.
export function SpaltenFilter({ alle }: { alle: Eintrag[] }) {
  const spalten = alle;
  const [offen, setOffen] = useState(false);
  const router = useRouter();
  const params = useSearchParams();

  const aktiv = spalten.filter((s) => {
    const w = params.get(`f_${s.key}`);
    return w === "mit" || w === "ohne";
  });

  function setze(key: string, wert: string) {
    const neu = new URLSearchParams(params.toString());
    if (wert === "") neu.delete(`f_${key}`);
    else neu.set(`f_${key}`, wert);
    router.push(`?${neu.toString()}`);
  }

  function alleWeg() {
    const neu = new URLSearchParams(params.toString());
    for (const s of spalten) neu.delete(`f_${s.key}`);
    router.push(`?${neu.toString()}`);
  }

  if (spalten.length === 0) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOffen((o) => !o)}
        aria-expanded={offen}
        className={`rounded border px-3 py-1.5 text-sm ${
          aktiv.length > 0
            ? "border-arcos-steel bg-arcos-steel/10 text-arcos-navy"
            : "bg-white text-gray-600 hover:bg-gray-50"
        }`}
      >
        Filter
        {aktiv.length > 0 && (
          <span className="ml-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-arcos-steel px-1 text-xs font-medium text-white">
            {aktiv.length}
          </span>
        )}
      </button>

      {offen && (
        <div className="absolute right-0 z-20 mt-1 w-80 rounded-lg border bg-white p-4 shadow-lg">
          <p className="mb-3 text-xs text-gray-500">
            Zeigt nur Zeilen, in denen die Spalte gefüllt ist – oder nur die, in
            denen sie fehlt.
          </p>
          <ul className="space-y-2">
            {spalten.map((s) => {
              const wert = params.get(`f_${s.key}`) ?? "";
              return (
                <li key={s.key} className="flex items-center justify-between gap-3">
                  <label className="text-sm" htmlFor={`filter-${s.key}`}>
                    {s.titel}
                  </label>
                  <select
                    id={`filter-${s.key}`}
                    value={wert === "mit" || wert === "ohne" ? wert : ""}
                    onChange={(e) => setze(s.key, e.target.value)}
                    className="rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-arcos-steel"
                  >
                    <option value="">alle</option>
                    <option value="mit">nur mit</option>
                    <option value="ohne">nur ohne</option>
                  </select>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={alleWeg}
              disabled={aktiv.length === 0}
              className="text-sm text-gray-500 hover:underline disabled:opacity-50 disabled:no-underline"
            >
              Alle Filter weg
            </button>
            <button
              type="button"
              onClick={() => setOffen(false)}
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
