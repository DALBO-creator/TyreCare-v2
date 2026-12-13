import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, rpc } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import { eliminaAccount, messaggioEliminazione } from './profilo';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

beforeEach(() => {
  azzeraFinto();
  // `messaggioErrore` legge `navigator.onLine`: in ambiente node non c'è
  vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('messaggioEliminazione', () => {
  it('traduce le chiavi della funzione elimina_account', () => {
    expect(messaggioEliminazione('TITOLARE_DI_OFFICINA')).toContain('titolare di un');
    expect(messaggioEliminazione('PRENOTAZIONI_IN_CORSO')).toContain('appuntamenti in corso');
    expect(messaggioEliminazione('ACCOUNT_AMMINISTRATORE')).toContain('amministratore');
  });
  it('spiega la richiesta di aiuto su strada in corso', () => {
    expect(messaggioEliminazione('RICHIESTA_STRADA_IN_CORSO')).toBe(
      'Hai una richiesta di aiuto su strada in corso: annullala da «Aiuto su strada» e riprova.',
    );
  });
  it.each(['constructor', 'toString'])(
    "'%s' non è una chiave d'errore: nessun messaggio",
    (codice) => {
      expect(messaggioEliminazione(codice)).toBeUndefined();
    },
  );
  it('lascia sconosciuti gli altri errori', () => {
    expect(messaggioEliminazione('altro')).toBeUndefined();
    expect(messaggioEliminazione(undefined)).toBeUndefined();
  });
});

describe('eliminaAccount', () => {
  it("chiama elimina_account senza argomenti e risolve se non c'è errore", async () => {
    await expect(eliminaAccount()).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith('elimina_account');
    expect(rpc.mock.calls[0]).toHaveLength(1);
  });
  it.each([
    ['PRENOTAZIONI_IN_CORSO', 'Hai appuntamenti in corso: annullali da «Appuntamenti» e riprova.'],
    [
      'TITOLARE_DI_OFFICINA',
      "Sei il titolare di un'officina: scrivici con «Invia un commento» per chiudere l'officina e l'account.",
    ],
  ])('la chiave %s diventa un ErroreModulo con il testo esatto', async (chiave, testo) => {
    rpc.mockResolvedValue({ data: null, error: { message: chiave }, status: 400 });
    const errore = await eliminaAccount().catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(testo);
    expect((errore as ErroreModulo).codice).toBe(chiave);
  });
  it.each(['boom', 'constructor'])(
    "l'errore '%s' resta un Error semplice con il messaggio generico",
    async (message) => {
      rpc.mockResolvedValue({ data: null, error: { message }, status: 500 });
      const errore = await eliminaAccount().catch((e: unknown) => e);
      expect(errore).toBeInstanceOf(Error);
      expect(errore).not.toBeInstanceOf(ErroreModulo);
      expect((errore as Error).message).toBe('Qualcosa è andato storto. Riprova tra poco.');
    },
  );
  it('non riprova: rpc è chiamata una volta sola anche con status 0', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x', status: 0 }, status: 0 });
    await expect(eliminaAccount()).rejects.toBeInstanceOf(Error);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
