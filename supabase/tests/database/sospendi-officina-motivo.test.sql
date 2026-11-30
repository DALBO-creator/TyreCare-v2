-- Test di sospendi_officina(uuid, text): il motivo nell'avviso ai titolari (T450). Richiede seed.sql.
-- Eseguire con: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

-- Simula una richiesta dal client (null = anonimo). p_aal: 'aal2' = verifica in due passaggi, 'aal1' =
-- solo password (l'admin con aal1 non è admin per is_admin()).
create function pg_temp.come(p_utente uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  reset role;
  if p_utente is null then
    set local role anon;
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  else
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', p_utente, 'role', 'authenticated', 'aal', p_aal)::text,
      true
    );
  end if;
end;
$$;

-- Notifiche già presenti: i controlli guardano solo quelle nuove.
create temp table prima as select id from public.notifiche;

-- Riporta l'officina ATTIVA senza utente (dritta T100) e azzera il conteggio delle notifiche nuove.
create function pg_temp.riparti(p_officina_id uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update public.officine set stato_affiliazione = 'ATTIVA' where id = p_officina_id;
  insert into pg_temp.prima
    select n.id from public.notifiche n where n.id not in (select id from pg_temp.prima);
end;
$$;

-- Letture senza RLS (utente dei test, dopo reset role).
create function pg_temp.nuovi(p_destinatario uuid) returns int language sql as $$
  select count(*)::int from public.notifiche n
  where n.destinatario_id = p_destinatario
    and n.tipo = 'AFFILIAZIONE_SOSPESA'
    and n.id not in (select id from pg_temp.prima);
$$;
create function pg_temp.nuovi_totali() returns int language sql as $$
  select count(*)::int from public.notifiche n
  where n.tipo = 'AFFILIAZIONE_SOSPESA'
    and n.id not in (select id from pg_temp.prima);
$$;
-- Con più di un avviso nuovo i valori vengono uniti da " | " e il confronto fallisce in chiaro.
create function pg_temp.nuovo_testo(p_destinatario uuid) returns text language sql as $$
  select string_agg(n.testo, ' | ') from public.notifiche n
  where n.destinatario_id = p_destinatario
    and n.tipo = 'AFFILIAZIONE_SOSPESA'
    and n.id not in (select id from pg_temp.prima);
$$;
create function pg_temp.stato(p_officina_id uuid) returns text language sql as $$
  select stato_affiliazione::text from public.officine where id = p_officina_id;
$$;
-- Testi attesi, costruiti con la ragione sociale del seed («Gomme Rossi S.n.c.»).
create function pg_temp.testo_senza_motivo(p_officina_id uuid) returns text language sql as $$
  select ragione_sociale
    || ' non è più visibile ai clienti. Per sapere perché scrivici con «Invia un commento».'
  from public.officine where id = p_officina_id;
$$;
create function pg_temp.testo_con_motivo(p_officina_id uuid, p_motivo text) returns text language sql as $$
  select ragione_sociale
    || ' non è più visibile ai clienti. Per domande scrivici con «Invia un commento». Motivo: '
    || p_motivo
  from public.officine where id = p_officina_id;
$$;

\set rossi '''b0000000-0000-4000-8000-000000000001'''
\set admin '''a0000000-0000-4000-8000-000000000001'''
\set titolare '''a0000000-0000-4000-8000-000000000002'''

-- ---------------------------------------------------------------- preparazione (dritta T100)
select is(pg_temp.stato(:rossi), 'ATTIVA', 'preparazione: Gomme Rossi parte ATTIVA nel seed');

-- ---------------------------------------------------------------- accesso negato
select pg_temp.come(:titolare);
select throws_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, 'Prova'),
  '42501', 'Accesso riservato',
  'il titolare (non admin) non può sospendere la sua officina con un motivo'
);
-- Il controllo admin viene prima di quello sulla lunghezza: un non admin non riceve la chiave.
select throws_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, repeat('a', 301)),
  '42501', 'Accesso riservato',
  'il titolare con un motivo troppo lungo riceve 42501, non MOTIVO_TROPPO_LUNGO'
);
select pg_temp.come(:admin, 'aal1');
select throws_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, 'Prova'),
  '42501', 'Accesso riservato',
  'l''admin senza la verifica in due passaggi (aal1) non può sospendere'
);
select pg_temp.come(null);
select throws_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, 'Prova'),
  '42501', null,
  'l''anonimo non può eseguire sospendi_officina(uuid, text)'
);
reset role;
select is(pg_temp.stato(:rossi), 'ATTIVA', 'dopo i tentativi negati Gomme Rossi resta ATTIVA');
select is(pg_temp.nuovi_totali(), 0, 'i tentativi negati non mandano avvisi');

-- ---------------------------------------------------------------- motivo troppo lungo (admin)
select pg_temp.come(:admin);
select throws_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, repeat('a', 301)),
  'P0001', 'MOTIVO_TROPPO_LUNGO',
  'un motivo di 301 caratteri è rifiutato'
);
reset role;
select is(pg_temp.stato(:rossi), 'ATTIVA', 'col motivo troppo lungo Gomme Rossi resta ATTIVA');
select is(pg_temp.nuovi_totali(), 0, 'col motivo troppo lungo nessun avviso');

-- ---------------------------------------------------------------- con motivo (admin)
select pg_temp.come(:admin);
select lives_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, '  Documenti non in regola  '),
  'l''admin sospende Gomme Rossi con un motivo'
);
reset role;
select is(pg_temp.stato(:rossi), 'SOSPESA', 'con motivo: Gomme Rossi è SOSPESA');
select is(pg_temp.nuovi(:titolare), 1, 'con motivo: il titolare riceve un solo avviso');
select is(
  pg_temp.nuovo_testo(:titolare),
  pg_temp.testo_con_motivo(:rossi, 'Documenti non in regola'),
  'con motivo: testo esatto, col motivo senza gli spazi ai lati'
);
select is(
  pg_temp.nuovi_totali(),
  (select count(*)::int from public.officina_utenti
   where officina_id = :rossi and ruolo = 'TITOLARE'),
  'con motivo: un avviso per ogni titolare e per nessun altro'
);

-- ---------------------------------------------------------------- motivo di soli spazi
select pg_temp.riparti(:rossi);
select is(pg_temp.stato(:rossi), 'ATTIVA', 'preparazione: Gomme Rossi di nuovo ATTIVA');
select pg_temp.come(:admin);
select lives_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, '   '),
  'l''admin sospende con un motivo di soli spazi'
);
reset role;
select is(
  pg_temp.nuovo_testo(:titolare),
  pg_temp.testo_senza_motivo(:rossi),
  'motivo di soli spazi: testo identico a quello senza motivo'
);

-- ---------------------------------------------------------------- motivo di 300 caratteri (limite)
select pg_temp.riparti(:rossi);
select is(pg_temp.stato(:rossi), 'ATTIVA', 'preparazione: Gomme Rossi di nuovo ATTIVA (300)');
select pg_temp.come(:admin);
select lives_ok(
  format('select public.sospendi_officina(%L, %L)', :rossi, repeat('a', 300)),
  'un motivo di 300 caratteri è accettato'
);
reset role;
select is(
  pg_temp.nuovo_testo(:titolare),
  pg_temp.testo_con_motivo(:rossi, repeat('a', 300)),
  'motivo di 300 caratteri: testo esatto, motivo intero'
);

-- ---------------------------------------------------------------- firma a un argomento
select pg_temp.riparti(:rossi);
select is(pg_temp.stato(:rossi), 'ATTIVA', 'preparazione: Gomme Rossi di nuovo ATTIVA (un argomento)');
select pg_temp.come(:admin);
select lives_ok(
  format('select public.sospendi_officina(%L)', :rossi),
  'la firma a un argomento sospende ancora'
);
reset role;
select is(pg_temp.stato(:rossi), 'SOSPESA', 'un argomento: Gomme Rossi è SOSPESA');
select is(pg_temp.nuovi(:titolare), 1, 'un argomento: il titolare riceve un solo avviso');
select is(
  pg_temp.nuovo_testo(:titolare),
  pg_temp.testo_senza_motivo(:rossi),
  'un argomento: testo identico a quello di prima'
);

-- ---------------------------------------------------------------- permessi sul catalogo
select ok(
  not has_function_privilege('anon', 'public.sospendi_officina(uuid, text)', 'execute')
    and has_function_privilege('authenticated', 'public.sospendi_officina(uuid, text)', 'execute'),
  'sospendi_officina(uuid, text): niente execute ad anon, execute ad authenticated'
);

select * from finish();
rollback;
