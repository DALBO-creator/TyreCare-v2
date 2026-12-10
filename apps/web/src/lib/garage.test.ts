import { beforeEach, describe, expect, it, vi } from 'vitest';
import { caricaGarage, unisciPerTarga, type ControlloScheda, type SchedaGarage } from './garage';
import type { Pneumatico } from './officina';

import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';

const sessione = vi.fn();

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});
vi.mock('./auth', () => ({ sessioneCorrente: () => sessione() }));

const officina = (id: string, ragione_sociale: string) => ({
  id,
  ragione_sociale,
  indirizzo: '',
  citta: 'Torino',
  telefono: null,
});

const scheda = (s: Partial<SchedaGarage> & Pick<SchedaGarage, 'id' | 'targa'>): SchedaGarage => ({
  marca: '',
  modello: '',
  anno: null,
  created_at: '2026-01-01T10:00:00Z',
  officina: null,
  pneumatici: [],
  controlli: [],
  ...s,
});

const controllo = (id: string, eseguito_il: string, mm: number): ControlloScheda => ({
  id,
  eseguito_il,
  km: null,
  note: '',
  created_at: `${eseguito_il}T10:00:00Z`,
  misure: [
    {
      battistrada_mm: mm,
      pressione_bar: null,
      usura: null,
      danni: '',
      pneumatico: { id: 'p1', posizione: 'ANT_SX', stagione: 'ESTIVO' },
    },
  ],
});

const pneumatico = (id: string, montato_il: string, marca: string) =>
  ({ id, posizione: 'ANT_SX', stagione: 'ESTIVO', marca, montato_il }) as Pneumatico;

describe('unisciPerTarga', () => {
  it('unisce le schede della stessa targa con lo storico di tutte le officine', () => {
    const [panda, ...altri] = unisciPerTarga([
      scheda({
        id: 'a',
        targa: 'AB123CD',
        marca: 'Fiat',
        modello: 'Panda',
        officina: officina('o1', 'Gomme Rossi'),
        controlli: [controllo('c1', '2026-03-01', 6)],
      }),
      scheda({
        id: 'b',
        targa: 'AB123CD',
        marca: 'FIAT',
        modello: 'Panda 1.2',
        officina: officina('o2', 'Pneus Express'),
        controlli: [controllo('c2', '2026-09-14', 1.4)],
      }),
    ]);

    expect(altri).toHaveLength(0);
    expect(panda!.controlli.map((c) => [c.id, c.officina])).toEqual([
      ['c2', 'Pneus Express'],
      ['c1', 'Gomme Rossi'],
    ]);
    // Stato, nome e officine dall'officina che l'ha visto per ultima
    expect(panda!.stato).toBe('ROSSO');
    expect(panda!.modello).toBe('Panda 1.2');
    expect(panda!.officine.map((o) => o.ragione_sociale)).toEqual(['Pneus Express', 'Gomme Rossi']);
  });

  it("prende gli pneumatici dall'officina che li ha montati più di recente", () => {
    const [v] = unisciPerTarga([
      scheda({
        id: 'a',
        targa: 'AB123CD',
        officina: officina('o1', 'Gomme Rossi'),
        pneumatici: [pneumatico('p1', '2025-11-10', 'Michelin')],
      }),
      scheda({
        id: 'b',
        targa: 'AB123CD',
        officina: officina('o2', 'Pneus Express'),
        pneumatici: [pneumatico('p2', '2026-04-02', 'Pirelli')],
      }),
      // Officina che ha registrato l'auto senza pneumatici: non li cancella
      scheda({ id: 'c', targa: 'AB123CD', created_at: '2026-06-01T10:00:00Z' }),
    ]);
    expect(v!.pneumatici.map((p) => p.marca)).toEqual(['Pirelli']);
    expect(v!.officinaPneumatici).toBe('Pneus Express');
  });

  it("un nome vuoto non copre quello di un'altra officina", () => {
    const [v] = unisciPerTarga([
      scheda({ id: 'a', targa: 'AB123CD', marca: 'Fiat', modello: 'Panda', anno: 2019 }),
      scheda({ id: 'b', targa: 'AB123CD', created_at: '2026-06-01T10:00:00Z' }),
    ]);
    expect([v!.marca, v!.modello, v!.anno]).toEqual(['Fiat', 'Panda', 2019]);
  });

  it('ordina per urgenza e poi per targa; senza controlli lo stato è nullo', () => {
    const veicoli = unisciPerTarga([
      scheda({ id: 'a', targa: 'AA111AA' }),
      scheda({ id: 'b', targa: 'ZZ999ZZ', controlli: [controllo('c1', '2026-09-01', 1)] }),
      scheda({ id: 'c', targa: 'BB222BB', controlli: [controllo('c2', '2026-09-01', 7)] }),
    ]);
    expect(veicoli.map((v) => [v.targa, v.stato])).toEqual([
      ['ZZ999ZZ', 'ROSSO'],
      ['BB222BB', 'VERDE'],
      ['AA111AA', null],
    ]);
  });
});

describe('caricaGarage', () => {
  beforeEach(() => {
    azzeraFinto();
    sessione.mockReturnValue({ user: { id: 'u1' } });
  });

  it('senza sessione rifiuta e non interroga il database', async () => {
    sessione.mockReturnValue(null);
    await expect(caricaGarage()).rejects.toThrow('Nessun utente autenticato');
    expect(from).not.toHaveBeenCalled();
  });

  it("legge i veicoli dell'utente e scarta le gomme smontate", async () => {
    await caricaGarage();
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(chiamate).toContainEqual(['eq', 'cliente.profile_id', 'u1']);
    expect(chiamate).toContainEqual(['is', 'pneumatici.smontato_il', null]);
  });

  it("rilancia l'errore del database", async () => {
    const ERRORE = { message: 'X', code: '42501' };
    finto.risultato = { data: null, error: ERRORE };
    await expect(caricaGarage()).rejects.toBe(ERRORE);
  });

  it('unisce per targa le righe di officine diverse e toglie il campo cliente', async () => {
    finto.risultato = {
      data: [
        {
          ...scheda({
            id: 'a',
            targa: 'AB123CD',
            officina: officina('o1', 'Gomme Rossi'),
            controlli: [controllo('c1', '2026-03-01', 6)],
          }),
          cliente: { profile_id: 'u1' },
        },
        {
          ...scheda({
            id: 'b',
            targa: 'AB123CD',
            officina: officina('o2', 'Pneus Express'),
            controlli: [controllo('c2', '2026-05-01', 6)],
          }),
          cliente: { profile_id: 'u1' },
        },
      ],
      error: null,
    };
    const veicoli = await caricaGarage();
    expect(veicoli).toHaveLength(1);
    const [veicolo] = veicoli;
    expect(veicolo!.officine.map((o) => o.ragione_sociale)).toEqual([
      'Pneus Express',
      'Gomme Rossi',
    ]);
    expect(veicolo).not.toHaveProperty('cliente');
  });
});
