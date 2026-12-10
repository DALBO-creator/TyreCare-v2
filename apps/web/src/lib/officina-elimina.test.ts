import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, catena, chiamate, from } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import { elimina, eliminaCliente, eliminaControllo, eliminaVeicolo } from './officina';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

/** Catena che si risolve con un risultato suo (per dare risultati diversi a due `from` nella stessa funzione). */
function catenaCon(risultato: unknown) {
  const c = catena();
  c.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
    Promise.resolve(risultato).then(ok, ko);
  return c;
}

const ID = 'id-1';
const VIETATO = 'Non puoi eliminare';

beforeEach(() => {
  azzeraFinto();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('elimina', () => {
  it('con una riga eliminata risolve senza seconda lettura', async () => {
    from.mockReturnValueOnce(catenaCon({ data: [{ id: ID }], error: null }));

    await expect(elimina('veicoli', ID, VIETATO)).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(chiamate).toEqual([['delete'], ['eq', 'id', ID], ['select', 'id']]);
  });

  it('con nessuna riga eliminata e riga sparita risolve («già eliminato»)', async () => {
    from
      .mockReturnValueOnce(catenaCon({ data: [], error: null }))
      .mockReturnValueOnce(catenaCon({ data: null, error: null }));

    await expect(elimina('clienti_officina', ID, VIETATO)).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledTimes(2);
    expect(from).toHaveBeenNthCalledWith(1, 'clienti_officina');
    expect(from).toHaveBeenNthCalledWith(2, 'clienti_officina');
    expect(chiamate).toEqual([
      ['delete'],
      ['eq', 'id', ID],
      ['select', 'id'],
      ['select', 'id'],
      ['eq', 'id', ID],
      ['maybeSingle'],
    ]);
  });

  it('con nessuna riga eliminata e riga ancora presente lancia ErroreModulo col testo passato', async () => {
    from
      .mockReturnValueOnce(catenaCon({ data: [], error: null }))
      .mockReturnValueOnce(catenaCon({ data: { id: ID }, error: null }));

    const promessa = elimina('controlli', ID, VIETATO);

    await expect(promessa).rejects.toBeInstanceOf(ErroreModulo);
    await expect(promessa).rejects.toHaveProperty('message', VIETATO);
  });

  it('lancia invariato l’errore della delete, senza rilettura', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    from.mockReturnValueOnce(catenaCon({ data: null, error: errore }));

    await expect(elimina('veicoli', ID, VIETATO)).rejects.toBe(errore);

    expect(from).toHaveBeenCalledTimes(1);
  });

  it('lancia invariato l’errore della rilettura', async () => {
    const errore = { code: 'PGRST000', message: 'rete' };
    from
      .mockReturnValueOnce(catenaCon({ data: [], error: null }))
      .mockReturnValueOnce(catenaCon({ data: null, error: errore }));

    await expect(elimina('veicoli', ID, VIETATO)).rejects.toBe(errore);

    expect(from).toHaveBeenCalledTimes(2);
  });
});

describe('eliminaCliente, eliminaVeicolo, eliminaControllo', () => {
  it.each([
    [
      eliminaCliente,
      'clienti_officina',
      "Solo il titolare dell'officina può eliminare un cliente.",
    ],
    [eliminaVeicolo, 'veicoli', "Solo il titolare dell'officina può eliminare un veicolo."],
    [eliminaControllo, 'controlli', 'Non hai i permessi per eliminare questo controllo.'],
  ] as const)(
    '%o: riga ancora presente → permesso mancante su %s',
    async (funzione, tabella, testo) => {
      from
        .mockReturnValueOnce(catenaCon({ data: [], error: null }))
        .mockReturnValueOnce(catenaCon({ data: { id: ID }, error: null }));

      const promessa = funzione(ID);

      await expect(promessa).rejects.toBeInstanceOf(ErroreModulo);
      await expect(promessa).rejects.toHaveProperty('message', testo);
      expect(from).toHaveBeenNthCalledWith(1, tabella);
      expect(from).toHaveBeenNthCalledWith(2, tabella);
    },
  );
});
