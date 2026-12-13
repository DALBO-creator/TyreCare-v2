import type { Servizio } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import { elimina } from './officina';
import { creaServizio, eliminaServizio, modificaServizio } from './prenotazioni';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

// Solo `elimina` è finta: `giaSalvato` resta quella vera, come per `creaServizio`.
vi.mock('./officina', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  elimina: vi.fn(),
}));

const SERVIZIO = { nome: 'Cambio gomme' } as unknown as Servizio;
const ID = '00000000-0000-4000-8000-000000000001';
const MSG_SERVIZIO =
  "Non è stato possibile salvare: il servizio non c'è più o non hai i permessi per modificarlo. Ricarica la pagina.";
const PGRST116 = {
  code: 'PGRST116',
  message: 'JSON object requested, multiple (or no) rows returned',
};
const duplicato = (vincolo: string) => ({
  code: '23505',
  message: `duplicate key value violates unique constraint "${vincolo}"`,
});

beforeEach(() => {
  azzeraFinto();
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(ID);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('creaServizio', () => {
  it('inserisce in servizi_officina con id e officina_id', async () => {
    await creaServizio('off-1', SERVIZIO);
    expect(from).toHaveBeenCalledWith('servizi_officina');
    expect(chiamate).toEqual([['insert', { ...SERVIZIO, id: ID, officina_id: 'off-1' }]]);
  });

  it('un 23505 su servizi_officina_pkey vale come già salvato', async () => {
    finto.risultato = { error: duplicato('servizi_officina_pkey') };
    await expect(creaServizio('off-1', SERVIZIO)).resolves.toBeUndefined();
  });

  it('un 23505 su un altro vincolo viene lanciato invariato', async () => {
    const errore = duplicato('servizi_officina_nome_key');
    finto.risultato = { error: errore };
    await expect(creaServizio('off-1', SERVIZIO)).rejects.toBe(errore);
  });

  it('un altro errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { error: errore };
    await expect(creaServizio('off-1', SERVIZIO)).rejects.toBe(errore);
  });
});

describe('modificaServizio', () => {
  it('fa update, eq, select(id), single', async () => {
    finto.risultato = { data: { id: 's1' }, error: null };
    await expect(modificaServizio('s1', SERVIZIO)).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('servizi_officina');
    expect(chiamate).toEqual([
      ['update', SERVIZIO],
      ['eq', 'id', 's1'],
      ['select', 'id'],
      ['single'],
    ]);
  });

  it('PGRST116 diventa un ErroreModulo con testo e codice', async () => {
    finto.risultato = { error: PGRST116 };
    const errore = await modificaServizio('s1', SERVIZIO).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(MSG_SERVIZIO);
    expect((errore as ErroreModulo).codice).toBe('PGRST116');
  });

  it('un altro errore resta invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { error: errore };
    await expect(modificaServizio('s1', SERVIZIO)).rejects.toBe(errore);
  });
});

describe('eliminaServizio', () => {
  it('chiama elimina con tabella, id e messaggio e ne restituisce la promessa', async () => {
    vi.mocked(elimina).mockResolvedValue(undefined);
    await expect(eliminaServizio('s1')).resolves.toBeUndefined();
    expect(elimina).toHaveBeenCalledWith(
      'servizi_officina',
      's1',
      "Solo il titolare dell'officina può modificare il catalogo.",
    );
  });

  it('propaga il rifiuto di elimina', async () => {
    const errore = new Error('no');
    vi.mocked(elimina).mockRejectedValue(errore);
    await expect(eliminaServizio('s1')).rejects.toBe(errore);
  });
});
