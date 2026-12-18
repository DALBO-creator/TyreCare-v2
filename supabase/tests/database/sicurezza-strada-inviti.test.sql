-- Test delle correzioni di sicurezza del 2026-12-18 (migrazione 20261218000100_sicurezza_strada_inviti):
-- coordinate dell'officina al massimo una volta ogni 24 ore, niente inviti né link del report per le
-- officine non attive, link delle notifiche, vincolo degli endpoint push valido. Richiede seed.sql.
-- Eseguire con: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

create function pg_temp.come(p_utente uuid) returns void language plpgsql as $$
begin
  reset role;
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_utente, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
end;
$$;

-- Gomme Rossi (ATTIVA, 45.070312 / 7.686856): titolare …0002. Pneus Express (IN_ATTESA): titolare2
-- …0005. Admin …0001. Franco Gialli (c…0002) è un cliente di Gomme Rossi senza account collegato.
\set rossi '''b0000000-0000-4000-8000-000000000001'''
\set express '''b0000000-0000-4000-8000-000000000002'''
\set admin '''a0000000-0000-4000-8000-000000000001'''
\set titolare '''a0000000-0000-4000-8000-000000000002'''
\set titolare2 '''a0000000-0000-4000-8000-000000000005'''
\set franco '''c0000000-0000-4000-8000-000000000002'''

-- ---------------------------------------------------------------- 1: coordinate dell'officina
select is(
  (select coordinate_cambiate_il from public.officine where id = :rossi), null,
  'partenza: Gomme Rossi non ha mai cambiato le coordinate'
);

select pg_temp.come(:titolare);
select lives_ok(
  $$update public.officine set latitudine = 45.08, longitudine = 7.69
    where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'titolare (ATTIVA): il primo cambio delle coordinate passa'
);
select is(
  (select coordinate_cambiate_il from public.officine where id = :rossi), now(),
  'il trigger segna il momento del cambio'
);
select throws_ok(
  $$update public.officine set latitudine = 45.2 where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'P0001', 'POSIZIONE_CAMBIATA_DA_POCO',
  'titolare (ATTIVA): un secondo cambio entro 24 ore è rifiutato'
);
select throws_ok(
  $$update public.officine set latitudine = null, longitudine = null
    where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'P0001', 'POSIZIONE_CAMBIATA_DA_POCO',
  'titolare (ATTIVA): anche togliere la posizione entro 24 ore è rifiutato'
);
select lives_ok(
  $$update public.officine set telefono = '+39 011 7777777', latitudine = 45.08
    where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'titolare: gli altri dati (e le stesse coordinate) si salvano sempre'
);
update public.officine set coordinate_cambiate_il = '2000-01-01'
where id = 'b0000000-0000-4000-8000-000000000001';
select is(
  (select coordinate_cambiate_il from public.officine where id = :rossi), now(),
  'titolare: la colonna coordinate_cambiate_il non si scrive dal client'
);
select is(
  (select latitudine || ' ' || longitudine from public.officine where id = :rossi), '45.080000 7.690000',
  'le coordinate sono quelle del primo cambio'
);

select pg_temp.come(:admin);
select lives_ok(
  $$update public.officine set latitudine = 45.070312, longitudine = 7.686856
    where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'admin (aal2): cambia le coordinate anche entro 24 ore'
);

reset role;
update public.officine set coordinate_cambiate_il = now() - interval '25 hours' where id = :rossi;
select pg_temp.come(:titolare);
select lives_ok(
  $$update public.officine set latitudine = 45.08, longitudine = 7.69
    where id = 'b0000000-0000-4000-8000-000000000001'$$,
  'titolare: dopo 24 ore le coordinate si cambiano di nuovo'
);

select pg_temp.come(:titolare2);
select lives_ok(
  $$update public.officine set latitudine = 45.1 where id = 'b0000000-0000-4000-8000-000000000002'$$,
  'titolare2 (IN_ATTESA): primo cambio'
);
select lives_ok(
  $$update public.officine set latitudine = 45.2 where id = 'b0000000-0000-4000-8000-000000000002'$$,
  'titolare2 (IN_ATTESA, non riceve richieste su strada): nessun limite'
);

reset role;
select is(
  (select tgenabled::text from pg_trigger
   where tgname = 'officine_proteggi_coordinate' and tgrelid = 'public.officine'::regclass),
  'O',
  'il trigger officine_proteggi_coordinate è attivo'
);

-- ---------------------------------------------------------------- 2: officine non attive
select pg_temp.come(:admin);
update public.officine set stato_affiliazione = 'IN_ATTESA' where id = 'b0000000-0000-4000-8000-000000000001';

select pg_temp.come(:titolare);
select throws_ok(
  $$select * from public.crea_invito_cliente('c0000000-0000-4000-8000-000000000002', 'franco@x.it')$$,
  'P0001', 'OFFICINA_NON_ATTIVA',
  'officina IN_ATTESA: niente inviti per i clienti'
);
select throws_ok(
  $$select public.crea_link_report(
    (select id from public.controlli where officina_id = 'b0000000-0000-4000-8000-000000000001' limit 1))$$,
  'P0001', 'OFFICINA_NON_ATTIVA',
  'officina IN_ATTESA: niente link pubblici del report'
);

select pg_temp.come(:admin);
update public.officine set stato_affiliazione = 'ATTIVA' where id = 'b0000000-0000-4000-8000-000000000001';

select pg_temp.come(:titolare);
select lives_ok(
  $$select * from public.crea_invito_cliente('c0000000-0000-4000-8000-000000000002', 'franco@x.it')$$,
  'officina ATTIVA: l''invito si crea'
);
select lives_ok(
  $$select public.crea_link_report(
    (select id from public.controlli where officina_id = 'b0000000-0000-4000-8000-000000000001' limit 1))$$,
  'officina ATTIVA: il link si crea'
);

-- ---------------------------------------------------------------- 3: link delle notifiche
reset role;
select throws_ok(
  $$insert into public.notifiche (destinatario_id, tipo, titolo, testo, link)
    values ('a0000000-0000-4000-8000-000000000004', 'STRADA_ACCETTATA', 't', 't', '/\esempio.com')$$,
  '23514', null,
  'notifiche: un link che inizia con /\ è rifiutato'
);
select lives_ok(
  $$insert into public.notifiche (destinatario_id, tipo, titolo, testo, link)
    values ('a0000000-0000-4000-8000-000000000004', 'STRADA_ACCETTATA', 't', 't', '/strada')$$,
  'notifiche: un percorso dell''app è accettato'
);

-- ---------------------------------------------------------------- 4: endpoint push
select is(
  (select convalidated from pg_constraint
   where conname = 'iscrizioni_push_endpoint_servizio_noto'
     and conrelid = 'public.iscrizioni_push'::regclass),
  true,
  'iscrizioni_push: il vincolo dei servizi push conosciuti vale anche per le righe vecchie'
);

select * from finish();
rollback;
