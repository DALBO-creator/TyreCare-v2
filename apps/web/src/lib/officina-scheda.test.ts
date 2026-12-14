import { beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';
import { caricaSchedaVeicolo } from './officina';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

// Identica, carattere per carattere, a quella di `caricaSchedaVeicolo` in `officina.ts`.
const SELECT = `*,
       cliente:clienti_officina (nome, cognome, ragione_sociale, telefono, email),
       pneumatici (*),
       controlli (id, eseguito_il, km, note, created_at,
         misure:misure_pneumatico (battistrada_mm, pressione_bar, usura, danni,
           pneumatico:pneumatici (id, posizione, stagione)))`;

const DISCENDENTE = { referencedTable: 'controlli', ascending: false };

const CLIENTE = {
  nome: 'Mario',
  cognome: 'Rossi',
  ragione_sociale: null,
  telefono: '3331234567',
  email: 'mario@example.it',
};
const PNEUMATICI = [{ id: 'p-1', posizione: 'AS', stagione: 'estate', smontato_il: null }];
const CONTROLLI = [
  {
    id: 'c-1',
    eseguito_il: '2026-11-02',
    km: 42000,
    note: null,
    created_at: '2026-11-02T10:00:00Z',
    misure: [],
  },
];

beforeEach(() => {
  azzeraFinto();
});

describe('caricaSchedaVeicolo', () => {
  it('legge dalla tabella veicoli con select, filtri e ordini attesi', async () => {
    await caricaSchedaVeicolo('v-1');
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(chiamate).toEqual([
      ['select', SELECT],
      ['eq', 'id', 'v-1'],
      ['is', 'pneumatici.smontato_il', null],
      ['order', 'eseguito_il', DISCENDENTE],
      ['order', 'created_at', DISCENDENTE],
      ['maybeSingle'],
    ]);
  });

  it("restituisce null se non c'è nessuna riga", async () => {
    finto.risultato = { data: null, error: null };
    await expect(caricaSchedaVeicolo('v-1')).resolves.toBeNull();
  });

  it("lancia l'errore invariato", async () => {
    const errore = { code: '42501', message: 'negato' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaSchedaVeicolo('v-1')).rejects.toBe(errore);
  });

  it('separa cliente, pneumatici e controlli dal veicolo', async () => {
    finto.risultato = {
      data: {
        id: 'v-1',
        targa: 'AB123CD',
        officina_id: 'off-1',
        cliente: CLIENTE,
        pneumatici: PNEUMATICI,
        controlli: CONTROLLI,
      },
      error: null,
    };
    await expect(caricaSchedaVeicolo('v-1')).resolves.toEqual({
      veicolo: { id: 'v-1', targa: 'AB123CD', officina_id: 'off-1' },
      cliente: CLIENTE,
      pneumatici: PNEUMATICI,
      controlli: CONTROLLI,
    });
  });

  it('lascia cliente null se il veicolo non ne ha uno', async () => {
    finto.risultato = {
      data: { id: 'v-1', targa: 'AB123CD', cliente: null, pneumatici: [], controlli: [] },
      error: null,
    };
    const scheda = await caricaSchedaVeicolo('v-1');
    expect(scheda).toEqual({
      veicolo: { id: 'v-1', targa: 'AB123CD' },
      cliente: null,
      pneumatici: [],
      controlli: [],
    });
  });
});
