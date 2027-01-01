-- =========================================================
-- 0090  PLZ als Zahl, und die Orte eines Mandanten
-- =========================================================
--
-- Zwei Wünsche vom 02.01.2027 an die Filter der Adressliste: eine
-- "von – bis"-Angabe bei der PLZ und eine Auswahl beim Ort.
--
-- ---------------------------------------------------------
-- 1) Warum die PLZ eine zweite Spalte bekommt
-- ---------------------------------------------------------
-- `plz` ist Text, und das bleibt richtig: Führende Nullen gibt es
-- (01067 Dresden), und Formate wie "L-1234" oder "A-6900" kommen vor.
--
-- Ein "von – bis" auf Text vergleicht aber Zeichen für Zeichen. Bei
-- vierstelligen Schweizer Zahlen ist das dasselbe wie ein Vergleich von
-- Zahlen; bei gemischten Längen nicht mehr: "79576" steht vor "8001",
-- weil "7" vor "8" kommt. Ein deutscher Kunde im Bestand, und der
-- Filter "8000 bis 9000" liefert stillschweigend Falsches.
--
-- Heute hat jede der 33 Adressen vier Ziffern, das Problem ist also
-- keines – noch nicht. Es zu bauen, wenn es auftritt, hiesse: Es fällt
-- auf, wenn jemand eine falsche Liste verschickt hat.
--
-- Die Spalte wird von der Datenbank gepflegt (generated … stored) und
-- nicht von der Anwendung: Sonst gäbe es einen Weg, die PLZ zu ändern,
-- ohne die Zahl nachzuziehen – den Import zum Beispiel.
alter table kunden
  add column if not exists plz_zahl int
  generated always as (
    -- Nur die Ziffern, höchstens neun davon. Die Begrenzung ist kein
    -- Schönheitsfehler: Ohne sie liesse sich die Anwendung mit einer
    -- langen Ziffernfolge im PLZ-Feld zum Absturz bringen, weil der
    -- Wert nicht mehr in ein int passt.
    nullif(left(regexp_replace(coalesce(plz, ''), '[^0-9]', '', 'g'), 9), '')::int
  ) stored;

comment on column kunden.plz_zahl is
  'Die Ziffern der PLZ als Zahl, von der Datenbank gepflegt. Nur für '
  'den "von – bis"-Filter: Ein Textvergleich stellt "79576" vor "8001".';

create index if not exists idx_kunden_org_plz_zahl
  on kunden (organisation_id, plz_zahl);

-- ---------------------------------------------------------
-- 2) Die Orte, die wirklich vorkommen
-- ---------------------------------------------------------
-- Damit die Maske eine Auswahlliste anbieten kann statt eines
-- Textfelds. Wer "Oftringen" tippen muss, tippt irgendwann
-- "Oftringen " oder "oftringen" und findet nichts.
--
-- AUSDRÜCKLICH ohne security definer: Die Funktion läuft mit den
-- Rechten des Aufrufers, also greifen die Sichtbarkeitsregeln von
-- `kunden` – sie sieht die Orte des eigenen Mandanten und keine
-- anderen. Mit `definer` wäre das eine Liste aller Ortschaften aller
-- Betriebe, und genau so entsteht ein Leck aus einer Bequemlichkeit.
create or replace function orte_der_organisation()
returns table (ort text, anzahl bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select k.ort, count(*)::bigint as anzahl
  from kunden k
  where k.ort is not null and k.ort <> ''
  group by k.ort
  order by k.ort;
$$;

comment on function orte_der_organisation() is
  'Die vorkommenden Ortschaften des eigenen Mandanten mit Anzahl, für '
  'die Auswahlliste im Filter der Adressliste.';

-- ---------------------------------------------------------
-- 3) Sichtbare Bestätigung
-- ---------------------------------------------------------
-- raise notice verschluckt der SQL-Editor – deshalb ein SELECT.
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'kunden'
      and column_name = 'plz_zahl') as spalte_plz_zahl,
  (select count(*) from pg_indexes
    where schemaname = 'public' and indexname = 'idx_kunden_org_plz_zahl') as index_plz,
  (select count(*) from pg_proc
    where proname = 'orte_der_organisation') as funktion_orte,
  (select count(*) from kunden where plz is not null and plz_zahl is null) as plz_ohne_zahl;
