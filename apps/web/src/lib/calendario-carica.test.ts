import type { Orari } from '@tyrecare/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';
import { caricaOrariECapienza, caricaSettimana, IN_AGENDA } from './calendario';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const ORARI: Orari = { lun: [['09:00', '18:00']] };
const SELECT = '*, officina:officine (ragione_sociale, indirizzo, citta, telefono)';

beforeEach(() => {
  azzeraFinto();
});

describe('caricaSettimana', () => {
  it('filtra per officina, stati in agenda e finestra della settimana (lun 14 → dom 20 dicembre)', async () => {
    const righe = [{ id: 'p1' }];
    finto.risultato = { data: righe, error: null };

    expect(await caricaSettimana('off-1', '2026-12-14')).toBe(righe);

    expect(from).toHaveBeenCalledWith('prenotazioni');
    expect(chiamate).toEqual([
      ['select', SELECT],
      ['eq', 'officina_id', 'off-1'],
      ['in', 'stato', ['RICHIESTA', 'PROPOSTA', 'CONFERMATA', 'COMPLETATA', 'NON_PRESENTATO']],
      [
        'or',
        'and(giorno.gte.2026-12-14,giorno.lte.2026-12-20),and(appuntamento.gte.2026-12-13,appuntamento.lt.2026-12-22)',
      ],
    ]);
    const inStato = chiamate.find((c) => c[0] === 'in');
    expect(inStato?.[2]).not.toBe(IN_AGENDA);
    expect(inStato?.[2]).toEqual([...IN_AGENDA]);
  });

  it('a cavallo di mese e anno (lun 28 dicembre → dom 3 gennaio)', async () => {
    finto.risultato = { data: [], error: null };

    await caricaSettimana('off-1', '2026-12-28');

    expect(chiamate.find((c) => c[0] === 'or')).toEqual([
      'or',
      'and(giorno.gte.2026-12-28,giorno.lte.2027-01-03),and(appuntamento.gte.2026-12-27,appuntamento.lt.2027-01-05)',
    ]);
  });

  it("l'errore viene lanciato così com'è", async () => {
    const errore = { code: '42501', message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaSettimana('off-1', '2026-12-14')).rejects.toBe(errore);
  });
});

describe('caricaOrariECapienza', () => {
  it('legge orari e capienza_fascia di una sola officina e li restituisce come orari/capienza', async () => {
    finto.risultato = { data: { orari: ORARI, capienza_fascia: 4 }, error: null };

    expect(await caricaOrariECapienza('off-1')).toEqual({ orari: ORARI, capienza: 4 });

    expect(from).toHaveBeenCalledWith('officine');
    expect(chiamate).toEqual([
      ['select', 'orari, capienza_fascia'],
      ['eq', 'id', 'off-1'],
      ['single'],
    ]);
  });

  it('capienza_fascia nulla (nessun limite) resta null', async () => {
    finto.risultato = { data: { orari: ORARI, capienza_fascia: null }, error: null };
    expect(await caricaOrariECapienza('off-1')).toEqual({ orari: ORARI, capienza: null });
  });

  it("l'errore viene lanciato così com'è", async () => {
    const errore = { code: 'PGRST116', message: 'x' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaOrariECapienza('off-1')).rejects.toBe(errore);
  });
});
