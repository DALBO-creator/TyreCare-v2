-- Test dell'eliminazione di un gruppo di errori dell'app dal pannello admin (migrazione
-- "elimina_errori_app", T457). Richiede seed.sql. Eseguire con: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- Simula una richiesta dal client (null = anonimo). p_aal: 'aal2' = con la verifica in due passaggi,
-- 'aal1' = solo password.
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

-- Torna a postgres, senza utente: i conteggi si leggono sopra la RLS.
create function pg_temp.come_postgres() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

create function pg_temp.errori(p_messaggio text) returns bigint language sql as
  $$select count(*) from public.errori_app where messaggio = p_messaggio$$;

-- Utenti del seed: …01 admin, …02 titolare di Gomme Rossi, …04 cliente Giulia
\set admin '''a0000000-0000-4000-8000-000000000001'''
\set titolare '''a0000000-0000-4000-8000-000000000002'''
\set cliente '''a0000000-0000-4000-8000-000000000004'''

-- ---------------------------------------------------------------- preparazione (come postgres)
-- Due errori con lo stesso messaggio e uno diverso, a nome del cliente.
insert into public.errori_app (id, autore_id, percorso, messaggio, dettaglio, versione, agente)
values
  ('e0000000-0000-4000-8000-000000000101', :cliente, '/garage/:id', 'T457: errore da togliere',
   'at mostraGarage (garage.ts:10)', '20261130000300', 'Firefox 140'),
  ('e0000000-0000-4000-8000-000000000102', :cliente, '/garage', 'T457: errore da togliere',
   'at mostraGarage (garage.ts:10)', '20261130000300', 'Firefox 140'),
  ('e0000000-0000-4000-8000-000000000103', :cliente, '/garage', 'T457: errore da tenere',
   'at mostraGarage (garage.ts:20)', '20261130000300', 'Firefox 140');

select is(pg_temp.errori('T457: errore da togliere'), 2::bigint, 'preparazione: due errori da togliere');
select is(pg_temp.errori('T457: errore da tenere'), 1::bigint, 'preparazione: un errore da tenere');

-- ---------------------------------------------------------------- accessi negati
select pg_temp.come(:admin, 'aal1');
select throws_ok(
  $$select public.elimina_errori_app('T457: errore da togliere')$$,
  '42501', null,
  'admin senza la verifica in due passaggi (aal1): non elimina'
);

select pg_temp.come(:titolare);
select throws_ok(
  $$select public.elimina_errori_app('T457: errore da togliere')$$,
  '42501', null,
  'titolare: non elimina'
);

select pg_temp.come(:cliente);
select throws_ok(
  $$select public.elimina_errori_app('T457: errore da togliere')$$,
  '42501', null,
  'cliente (autore degli errori): non elimina'
);

select pg_temp.come(null);
select throws_ok(
  $$select public.elimina_errori_app('T457: errore da togliere')$$,
  '42501', null,
  'anonimo: non elimina'
);

select pg_temp.come_postgres();
select is(
  pg_temp.errori('T457: errore da togliere'),
  2::bigint,
  'dopo i rifiuti: i due errori ci sono ancora'
);

-- ---------------------------------------------------------------- admin con aal2
select pg_temp.come(:admin);
select is(
  public.elimina_errori_app('T457: errore da togliere'),
  2,
  'admin: elimina il gruppo e riceve 2'
);
select is(
  public.elimina_errori_app('T457: messaggio che non c''è'),
  0,
  'admin: messaggio che non c''è → 0'
);

select pg_temp.come_postgres();
select is(pg_temp.errori('T457: errore da togliere'), 0::bigint, 'admin: i due errori non ci sono più');
select is(pg_temp.errori('T457: errore da tenere'), 1::bigint, 'admin: l''errore diverso resta');

-- ---------------------------------------------------------------- registro admin
select is(
  (select count(*) from public.admin_registro where azione = 'elimina_errori_app'),
  1::bigint,
  'registro: una sola riga (la chiamata a 0 righe non si annota)'
);
select is(
  (select dettagli from public.admin_registro where azione = 'elimina_errori_app'),
  jsonb_build_object('messaggio', 'T457: errore da togliere', 'righe', 2),
  'registro: messaggio e numero di righe tolte'
);
select is(
  (select admin_id from public.admin_registro where azione = 'elimina_errori_app'),
  :admin::uuid,
  'registro: annota l''admin che ha eliminato'
);

select * from finish();
rollback;
