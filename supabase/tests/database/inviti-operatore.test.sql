-- Test degli inviti per gli operatori (migrazione "inviti_operatore", T540). Richiede i dati di seed.sql.
-- Eseguire con: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;

select plan(37);

-- Simula una richiesta dal client con il JWT dell'utente indicato (null = anonimo).
create function pg_temp.come(p_utente uuid) returns void language plpgsql as $$
begin
  reset role;
  if p_utente is null then
    set local role anon;
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  else
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', p_utente, 'role', 'authenticated', 'aal', 'aal2')::text,
      true
    );
  end if;
end;
$$;

-- Il titolare di Gomme Rossi crea un invito e salva il codice nella variabile `test.<nome>`.
create function pg_temp.invita(p_email text, p_nome text)
returns text language plpgsql as $$
declare
  v_codice text;
begin
  perform pg_temp.come('a0000000-0000-4000-8000-000000000002');
  select codice into v_codice
  from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000001', p_email);
  perform set_config('test.' || p_nome, v_codice, false);
  return v_codice;
end;
$$;

-- Un account con l'email dell'invito ma non confermata
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-0000000000e1',
   'authenticated', 'authenticated', 'nonconfermato@tyrecare.test', null);

-- ---------------------------------------------------------------- chi può invitare
select matches(
  pg_temp.invita('  Cliente@TyreCare.test ', 'primo'),
  '^[0-9a-f]{32}$',
  'titolare di Gomme Rossi: crea un invito, il codice è di 32 caratteri esadecimali'
);
select is(
  (select email from public.inviti_operatore),
  'cliente@tyrecare.test',
  'l''email è salvata pulita e in minuscolo'
);
select isnt(
  (select codice_hash from public.inviti_operatore limit 1), convert_to(current_setting('test.primo'), 'UTF8'),
  'il codice non è salvato in chiaro'
);
select throws_ok(
  $$select * from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000001', 'non-una-email')$$,
  'P0001', 'EMAIL_NON_VALIDA',
  'email non valida'
);
select throws_ok(
  $$select * from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000001',
      'Operatore@TyreCare.test')$$,
  'P0001', 'GIA_NEL_PERSONALE',
  'l''email di un account già nel personale (maiuscole diverse): non si invita'
);
select throws_ok(
  $$select * from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000002', 'a@b.it')$$,
  '42501', null,
  'titolare di Gomme Rossi: non invita per un''altra officina'
);
select throws_ok(
  $$insert into public.inviti_operatore (officina_id, email, codice_hash, scade_il)
    values ('b0000000-0000-4000-8000-000000000001', 'x@y.it', '\x00', now() + interval '1 day')$$,
  '42501', null,
  'titolare: non scrive direttamente nella tabella degli inviti'
);
select lives_ok(
  $$select pg_temp.invita('cliente@tyrecare.test', 'secondo')$$,
  'secondo invito alla stessa email'
);
select results_eq(
  $$select count(*) filter (where annullato_il is not null)::int, count(*)::int
    from public.inviti_operatore where email = 'cliente@tyrecare.test'$$,
  $$values (1, 2)$$,
  'il nuovo invito annulla il precedente'
);

select pg_temp.come('a0000000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000001', 'a@b.it')$$,
  '42501', null,
  'operatore: non invita'
);

select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  $$select * from public.crea_invito_operatore('b0000000-0000-4000-8000-000000000002', 'a@b.it')$$,
  'P0001', 'OFFICINA_NON_ATTIVA',
  'titolare di Pneus Express (IN_ATTESA): non invita'
);
select is_empty('select * from public.inviti_operatore', 'titolare di un''altra officina: non vede gli inviti');

select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select is_empty('select * from public.inviti_operatore', 'cliente: non legge gli inviti');

-- ---------------------------------------------------------------- pagina dell'invito
select pg_temp.come(null);
select results_eq(
  format('select officina, email, stato from public.info_invito_operatore(%L)', current_setting('test.secondo')),
  $$values ('Gomme Rossi S.n.c.', 'cliente@tyrecare.test', 'VALIDO')$$,
  'anonimo: legge officina, email e stato dell''invito dal codice'
);
select is(
  (select stato from public.info_invito_operatore(current_setting('test.primo'))), 'ANNULLATO',
  'il primo invito risulta annullato'
);
select is_empty(
  $$select * from public.info_invito_operatore('00000000000000000000000000000000')$$,
  'codice inesistente: nessuna informazione'
);
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.secondo')),
  '42501', null,
  'anonimo: non può accettare'
);

-- ---------------------------------------------------------------- accettare
select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.secondo')),
  'P0001', 'EMAIL_DIVERSA',
  'account con un''altra email: non accetta'
);

select pg_temp.come('a0000000-0000-4000-8000-000000000004');
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.primo')),
  'P0001', 'INVITO_ANNULLATO',
  'invito annullato da uno più nuovo: non si accetta'
);
select throws_ok(
  $$select public.accetta_invito_operatore('00000000000000000000000000000000')$$,
  'P0001', 'INVITO_NON_VALIDO',
  'codice inesistente: non si accetta'
);
select is(
  (select ruolo::text from public.profiles where id = 'a0000000-0000-4000-8000-000000000004'), 'CLIENTE',
  'prima di accettare il cliente è CLIENTE'
);
select is(
  public.accetta_invito_operatore(current_setting('test.secondo')), 'Gomme Rossi S.n.c.',
  'il cliente accetta l''invito alla sua email e riceve il nome dell''officina'
);
select results_eq(
  $$select officina_id, ruolo::text from public.officina_utenti
    where profile_id = 'a0000000-0000-4000-8000-000000000004'$$,
  $$values ('b0000000-0000-4000-8000-000000000001'::uuid, 'OPERATORE')$$,
  'dopo: è OPERATORE di Gomme Rossi'
);
select is(
  (select ruolo::text from public.profiles where id = 'a0000000-0000-4000-8000-000000000004'), 'OFFICINA',
  'dopo: il suo ruolo è OFFICINA'
);
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.secondo')),
  'P0001', 'INVITO_GIA_USATO',
  'accettare di nuovo lo stesso invito: già usato'
);
select is(
  (select stato from public.info_invito_operatore(current_setting('test.secondo'))), 'USATO',
  'dopo: l''invito risulta usato'
);
select throws_ok(
  $$update public.profiles set ruolo = 'CLIENTE' where id = 'a0000000-0000-4000-8000-000000000004'$$,
  '42501', null,
  'dopo l''accettazione: il ruolo non si cambia con un update diretto'
);
select is(
  (select ruolo::text from public.profiles where id = 'a0000000-0000-4000-8000-000000000004'), 'OFFICINA',
  'il ruolo resta OFFICINA'
);

-- Email giusta ma non confermata
select pg_temp.invita('nonconfermato@tyrecare.test', 'terzo');
select pg_temp.come('a0000000-0000-4000-8000-0000000000e1');
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.terzo')),
  'P0001', 'EMAIL_DIVERSA',
  'account con l''email dell''invito ma non confermata: non accetta'
);

-- Già membro di un'altra officina
select pg_temp.invita('titolare2@tyrecare.test', 'quarto');
select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.quarto')),
  'P0001', 'GIA_IN_OFFICINA',
  'titolare di Pneus Express invitato: è già in un''officina'
);

-- ---------------------------------------------------------------- scaduto e annullato a mano
select pg_temp.invita('titolare2@tyrecare.test', 'quinto');
reset role;
update public.inviti_operatore set scade_il = now() - interval '1 minute'
  where codice_hash = public.impronta_codice(current_setting('test.quinto'));
select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  format('select public.accetta_invito_operatore(%L)', current_setting('test.quinto')),
  'P0001', 'INVITO_SCADUTO',
  'invito scaduto: non si accetta'
);
select is(
  (select stato from public.info_invito_operatore(current_setting('test.quinto'))), 'SCADUTO',
  'l''invito risulta scaduto'
);

select pg_temp.invita('dipendente@tyrecare.test', 'sesto');
select set_config(
  'test.sesto_id',
  (select id::text from public.inviti_operatore where email = 'dipendente@tyrecare.test'),
  false
);
select pg_temp.come('a0000000-0000-4000-8000-000000000005');
select throws_ok(
  format('select public.annulla_invito_operatore(%L)', current_setting('test.sesto_id')),
  '42501', null,
  'titolare di un''altra officina: non annulla gli inviti di Gomme Rossi'
);
select pg_temp.come('a0000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.annulla_invito_operatore('00000000-0000-4000-8000-000000000000')$$,
  '42501', null,
  'invito inesistente: 42501'
);
select lives_ok(
  format('select public.annulla_invito_operatore(%L)', current_setting('test.sesto_id')),
  'titolare: annulla l''invito in corso'
);
select is(
  (select stato from public.info_invito_operatore(current_setting('test.sesto'))), 'ANNULLATO',
  'l''invito risulta annullato'
);
select lives_ok(
  format('select public.annulla_invito_operatore(%L)', current_setting('test.sesto_id')),
  'annullare di nuovo non è un errore'
);

select * from finish();
rollback;
