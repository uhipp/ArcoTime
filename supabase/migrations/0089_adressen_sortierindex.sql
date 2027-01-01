-- =========================================================
-- 0089  Die Adressliste sortiert über einen Index
-- =========================================================
--
-- Frage des Nutzers am 02.01.2027: Nach dem Import stehen 27 Adressen
-- da, und der Wechsel in der Liste links dauert schon einen Moment.
-- Wie ist das bei 10'000?
--
-- Gemessen wurde zuerst, nicht geraten. Eine Abfrage an die Datenbank
-- in Zürich kostet rund 35 ms, und zwar fast nur Laufzeit: Bei zwölf
-- Adressen dauert die Listenabfrage genauso lang wie die Abfrage einer
-- einzelnen Adresse. Der spürbare Moment kommt also nicht von der
-- Datenmenge, sondern von der ZAHL der Abfragen hintereinander – die
-- ist im Code behoben worden.
--
-- Was mit dem Bestand aber wirklich wächst, steht hier: Jede Liste
-- sortiert nach `name`, und dafür gab es keinen Index. Vorhanden war
-- nur idx_kunden_organisation(organisation_id). Postgres holt damit
-- ALLE Adressen des Mandanten, sortiert sie und nimmt die ersten 300 –
-- bei jedem Klick auf eine andere Adresse. Bei 27 Zeilen ist das
-- nichts, bei 10'000 ist es ein Sortierlauf über 10'000 Zeilen, immer
-- und immer wieder.
--
-- Der zusammengesetzte Index liefert die Reihenfolge fertig mit: Die
-- ersten 300 werden gelesen und nicht errechnet. Die Spalte
-- organisation_id steht vorn, weil jede Abfrage durch die
-- RLS-Bedingung ohnehin darauf eingeschränkt ist.

create index if not exists idx_kunden_org_name
  on kunden (organisation_id, name);

comment on index idx_kunden_org_name is
  'Trägt die Sortierung der Adresslisten. Ohne ihn sortiert Postgres '
  'bei jedem Listenaufruf den ganzen Bestand des Mandanten.';

-- Dasselbe für die Aufträge: Auch ihre Liste sortiert nach Bezeichnung,
-- und es gibt mehr Aufträge als Adressen. Was hier richtig ist, ist es
-- dort aus demselben Grund.
create index if not exists idx_projekte_org_bezeichnung
  on projekte (organisation_id, bezeichnung);

comment on index idx_projekte_org_bezeichnung is
  'Gegenstück zu idx_kunden_org_name für die Auftragsliste.';

-- ---------------------------------------------------------
-- Sichtbare Bestätigung
-- ---------------------------------------------------------
-- raise notice verschluckt der SQL-Editor – deshalb ein SELECT.
select
  (select count(*) from pg_indexes
    where schemaname = 'public' and indexname = 'idx_kunden_org_name') as index_adressen,
  (select count(*) from pg_indexes
    where schemaname = 'public' and indexname = 'idx_projekte_org_bezeichnung') as index_auftraege;
