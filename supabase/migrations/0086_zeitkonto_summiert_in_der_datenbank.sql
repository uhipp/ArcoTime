-- =========================================================
-- 0086  Das Zeitkonto summiert in der Datenbank
-- =========================================================
--
-- Zwei Fehler mit derselben Ursache, am 26.12.2026 gemessen.
--
-- ERSTENS, und das ist der schwere: PostgREST gibt höchstens 1000 Zeilen
-- heraus – lautlos, und nicht aufhebbar (`limit(5000)` und
-- `range(0, 4999)` lieferten bei 20'880 vorhandenen Zeilen beide exakt
-- 1000). Das Zeitkonto holte die Zeiteinträge einer Person für ein Jahr
-- und summierte sie in JavaScript. Bei vier Positionen am Tag sind das
-- rund 880 Einträge – knapp unter der Grenze. Bei fünf Positionen am Tag
-- sind es 1100, und dann fehlen Stunden im Saldo. Ohne Fehlermeldung.
--
-- Ein falscher Feriensaldo ist kein Schönheitsfehler: Er steht im
-- Monatsabschluss, den die Person unterschreibt.
--
-- ZWEITENS: Gelesen wurde aus v_zeiteintraege. Diese Sicht verknüpft
-- Kunden, Aufträge und Artikel, und für jede dieser Tabellen laufen die
-- Sichtbarkeitsregeln mit. Gemessen kostet sie eine Person OHNE
-- Adminrechte das Zehnfache pro Zeile (513 ms für 88 Zeilen gegenüber
-- 116 ms auf der Grundtabelle). Für das Zeitkonto braucht es von alledem
-- nichts: nur Datum, Dauer und die Frage, ob der Rapport schon
-- abgeschlossen ist.
--
-- Beide Funktionen laufen BEWUSST ohne security definer. Damit greifen
-- die Sichtbarkeitsregeln der aufrufenden Person wie bisher – eine
-- Person sieht ihr Zeitkonto, nicht das der anderen.

-- ---------------------------------------------------------
-- 1) Ist-Stunden je Tag
-- ---------------------------------------------------------
create or replace function zeitkonto_ist_je_tag(
  p_mitarbeiter uuid,
  p_von date,
  p_bis date
)
returns table (datum date, stunden numeric)
language sql
stable
set search_path = public, pg_temp
as $$
  select
    z.datum,
    -- Erst je Zeile runden, dann summieren – genau wie bisher in
    -- JavaScript (die Sicht liefert menge_stunden bereits gerundet).
    -- Andersherum käme ein anderer Wert heraus, und das Zeitkonto darf
    -- durch diesen Umbau keine andere Zahl zeigen.
    sum(round(z.dauer_minuten / 60.0, 2))
  from zeiteintraege z
  left join rapporte r on r.id = z.rapport_id
  where z.mitarbeiter_id = p_mitarbeiter
    and z.datum between p_von and p_bis
    -- Mengenartikel (Material, km) haben keine Dauer und zählen nicht als
    -- Arbeitszeit. Bisher fielen sie durch `menge_stunden > 0` heraus.
    and z.dauer_minuten is not null
    -- "vorläufig" wie in v_zeiteintraege (0036/0078): alles, was zu einem
    -- Rapport gehört, der noch nicht signiert oder abgeschlossen ist.
    and not coalesce(r.status is not null and r.status not in ('signiert', 'abgeschlossen'), false)
  group by z.datum
$$;

comment on function zeitkonto_ist_je_tag(uuid, date, date) is
  'Geleistete Stunden je Tag für eine Person. Summiert in der Datenbank, '
  'damit die 1000-Zeilen-Grenze von PostgREST den Saldo nicht still '
  'verfälscht, und ohne v_zeiteintraege, deren Verknüpfungen für diesen '
  'Zweck nicht gebraucht werden.';

-- ---------------------------------------------------------
-- 2) Zeitkonto-Buchungen, zusammengefasst
-- ---------------------------------------------------------
-- Die Buchungen wurden bisher ohne untere Grenze geholt – also ALLE, die
-- es je für diese Person gab. Das wächst über die Jahre und läuft
-- irgendwann ebenfalls in die Grenze.
--
-- monat = 0 bedeutet "alles vor p_von" und bildet den Startsaldo. Das ist
-- dieselbe Unterscheidung, die der Code bisher mit `b.datum < von` traf,
-- nur eine Ebene tiefer.
create or replace function zeitkonto_buchungen_je_monat(
  p_mitarbeiter uuid,
  p_von date,
  p_bis date
)
returns table (monat int, stunden numeric)
language sql
stable
set search_path = public, pg_temp
as $$
  select
    case when b.datum < p_von then 0 else extract(month from b.datum)::int end as monat,
    sum(b.stunden)
  from zeitkonto_buchungen b
  where b.mitarbeiter_id = p_mitarbeiter
    and b.datum <= p_bis
  group by 1
$$;

comment on function zeitkonto_buchungen_je_monat(uuid, date, date) is
  'Zeitkonto-Buchungen einer Person je Monat; monat = 0 steht für alles '
  'vor p_von und ergibt den Startsaldo.';

-- ---------------------------------------------------------
-- 3) Nachzählen
-- ---------------------------------------------------------
-- Die neuen Funktionen müssen dasselbe liefern wie der bisherige Weg.
-- Geprüft wird gegen die Sicht, aus der bisher gelesen wurde – für jede
-- Person und jedes Jahr, zu dem es überhaupt Einträge gibt.
do $$
declare
  v_fall record;
  v_abweichungen int := 0;
  v_geprueft int := 0;
begin
  for v_fall in
    select distinct z.mitarbeiter_id, extract(year from z.datum)::int as jahr
      from zeiteintraege z
     where z.mitarbeiter_id is not null
  loop
    v_geprueft := v_geprueft + 1;

    perform 1
      from (
        select coalesce(sum(stunden), 0) as neu
          from zeitkonto_ist_je_tag(
                 v_fall.mitarbeiter_id,
                 make_date(v_fall.jahr, 1, 1),
                 make_date(v_fall.jahr, 12, 31))
      ) a,
      (
        select coalesce(sum(v.menge_stunden), 0) as alt
          from v_zeiteintraege v
         where v.mitarbeiter_id = v_fall.mitarbeiter_id
           and v.vorlaeufig = false
           and v.datum between make_date(v_fall.jahr, 1, 1) and make_date(v_fall.jahr, 12, 31)
           and v.menge_stunden is not null
      ) b
     where a.neu <> b.alt;

    if found then
      v_abweichungen := v_abweichungen + 1;
      raise warning 'Abweichung bei Person % im Jahr %', v_fall.mitarbeiter_id, v_fall.jahr;
    end if;
  end loop;

  if v_abweichungen > 0 then
    raise exception
      'Die neue Summe weicht in % von % Fällen ab. Nicht übernehmen, bevor das geklärt ist.',
      v_abweichungen, v_geprueft;
  end if;
  raise notice '% Person-Jahre geprüft, keine Abweichung.', v_geprueft;
end $$;

-- Sichtbares Ergebnis, weil der SQL-Editor Notices verschluckt.
select
  (select count(distinct mitarbeiter_id) from zeiteintraege where mitarbeiter_id is not null)
    as personen_geprueft,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('zeitkonto_ist_je_tag', 'zeitkonto_buchungen_je_monat'))
    as neue_funktionen;
