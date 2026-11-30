-- T457 (idea T280, R54): l'amministratore toglie dal pannello un gruppo di errori dell'app (tutte le
-- segnalazioni con lo stesso messaggio) senza aspettare la pulizia dei 30 giorni.
--
-- - elimina_errori_app(text): `security definer` perché la tabella non dà `delete` a nessuno (revoke di
--   20261108000200); il controllo è richiedi_admin() (ADMIN con la verifica in due passaggi, altrimenti
--   42501), fatto prima di tutto. Restituisce quante righe ha tolto (0 se il messaggio non c'è).
-- - Il confronto è esatto (`messaggio = p_messaggio`): il pannello passa il testo come lo ha letto.
-- - Se toglie qualcosa, lo annota nel registro admin (admin_registro): errori_app non ha il trigger del
--   registro, quindi la scrittura è esplicita (messaggio e numero di righe).
-- - Nessun grant sulla tabella e nessuna policy nuova: per tutti gli altri gli errori restano non
--   cancellabili. Nessuna tabella e nessun dato esistente cambiano.

create function public.elimina_errori_app(p_messaggio text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_righe integer;
begin
  perform public.richiedi_admin();

  delete from public.errori_app where messaggio = p_messaggio;
  get diagnostics v_righe = row_count;

  if v_righe > 0 then
    perform public.registra_admin(
      'elimina_errori_app',
      'errori_app',
      '',
      jsonb_build_object('messaggio', p_messaggio, 'righe', v_righe)
    );
  end if;

  return v_righe;
end;
$$;

revoke execute on function public.elimina_errori_app(text) from public, anon;
grant execute on function public.elimina_errori_app(text) to authenticated;

comment on function public.elimina_errori_app(text) is
  'Solo ADMIN con 2FA: cancella tutti gli errori dell''app con questo messaggio e restituisce quanti ne ha tolti.';
