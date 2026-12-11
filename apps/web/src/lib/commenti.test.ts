import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, catena, chiamate, finto, from } from '../test/supabase-finto';
import { inviaCommento } from './commenti';
import { ErroreModulo } from './errori';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MESSAGGIO_LIMITE = 'Hai mandato molti commenti oggi: riprova domani.';

/** Catena che si risolve con un risultato suo (per dare un risultato diverso al primo tentativo). */
function catenaCon(risultato: unknown) {
  const c = catena();
  c.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
    Promise.resolve(risultato).then(ok, ko);
  return c;
}

beforeEach(() => {
  azzeraFinto();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('inviaCommento', () => {
  it('scrive su commenti con id uuid, testo, officina e pagina di partenza', async () => {
    await inviaCommento({ testo: 'Il pulsante non risponde' }, 'off-1', '/clienti');
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('commenti');
    expect(chiamate).toHaveLength(1);
    const [nome, riga] = chiamate[0] as [string, Record<string, unknown>];
    expect(nome).toBe('insert');
    expect(riga).toEqual({
      id: expect.stringMatching(UUID),
      testo: 'Il pulsante non risponde',
      officina_id: 'off-1',
      percorso: '/clienti',
    });
  });

  it("manda officina_id null a chi non lavora in un'officina", async () => {
    await inviaCommento({ testo: 'Bella app' }, null, '/');
    expect(chiamate).toEqual([
      [
        'insert',
        { id: expect.stringMatching(UUID), testo: 'Bella app', officina_id: null, percorso: '/' },
      ],
    ]);
  });

  it('risolve se il commento è già stato salvato (chiave commenti_pkey duplicata)', async () => {
    finto.risultato = {
      data: null,
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "commenti_pkey"',
      },
    };
    await expect(inviaCommento({ testo: 'Ciao' }, null, '/')).resolves.toBeUndefined();
    expect(chiamate).toHaveLength(1);
  });

  it("lancia invariato un 23505 su un'altra chiave", async () => {
    const errore = {
      code: '23505',
      message: 'duplicate key value violates unique constraint "altra_chiave_key"',
    };
    finto.risultato = { data: null, error: errore };
    await expect(inviaCommento({ testo: 'Ciao' }, null, '/')).rejects.toBe(errore);
  });

  it('trasforma TROPPI_COMMENTI (P0001) in un messaggio per chi scrive', async () => {
    finto.risultato = { data: null, error: { code: 'P0001', message: 'TROPPI_COMMENTI' } };
    const esito = await inviaCommento({ testo: 'Ciao' }, null, '/').catch((e: unknown) => e);
    expect(esito).toBeInstanceOf(ErroreModulo);
    expect((esito as ErroreModulo).message).toBe(MESSAGGIO_LIMITE);
  });

  it('lancia invariato un P0001 con un altro messaggio', async () => {
    const errore = { code: 'P0001', message: 'ALTRO_ERRORE' };
    finto.risultato = { data: null, error: errore };
    await expect(inviaCommento({ testo: 'Ciao' }, null, '/')).rejects.toBe(errore);
  });

  it('lancia invariato un errore qualsiasi', async () => {
    const errore = { code: '42501', message: 'new row violates row-level security policy' };
    finto.risultato = { data: null, error: errore };
    await expect(inviaCommento({ testo: 'Ciao' }, null, '/')).rejects.toBe(errore);
  });

  it('non scambia TROPPI_COMMENTI con un altro codice per il messaggio del limite', async () => {
    const errore = { code: '23514', message: 'TROPPI_COMMENTI' };
    finto.risultato = { data: null, error: errore };
    await expect(inviaCommento({ testo: 'Ciao' }, null, '/')).rejects.toBe(errore);
  });

  it('dopo un errore di rete riprova una volta con lo stesso id', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    from.mockImplementationOnce(() =>
      catenaCon({ data: null, error: { message: 'Failed to fetch' }, status: 0 }),
    );
    const invio = inviaCommento({ testo: 'Ciao' }, 'off-1', '/clienti');
    await vi.advanceTimersByTimeAsync(400);
    await expect(invio).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledTimes(2);
    expect(chiamate).toHaveLength(2);
    const [primo, secondo] = chiamate.map((c) => c[1] as { id: string });
    expect(primo?.id).toMatch(UUID);
    expect(secondo?.id).toBe(primo?.id);
    expect(chiamate[1]).toEqual([
      'insert',
      { id: primo?.id, testo: 'Ciao', officina_id: 'off-1', percorso: '/clienti' },
    ]);
  });
});
