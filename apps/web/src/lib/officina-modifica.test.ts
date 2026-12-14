import type { Cliente, Veicolo } from '@tyrecare/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import {
  caricaCliente,
  creaCliente,
  creaVeicolo,
  modificaCliente,
  modificaVeicolo,
} from './officina';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

const CLIENTE = { nome: 'Mario', cognome: 'Rossi' } as unknown as Cliente;
const VEICOLO = { targa: 'AB123CD' } as unknown as Veicolo;
const TARGA_DOPPIA = 'Questa targa è già registrata nella tua officina';
const MSG_CLIENTE =
  "Non è stato possibile salvare: il cliente non c'è più o non hai i permessi per modificarlo. Ricarica la pagina.";
const MSG_VEICOLO =
  "Non è stato possibile salvare: il veicolo non c'è più o non hai i permessi per modificarlo. Ricarica la pagina.";
const PGRST116 = {
  code: 'PGRST116',
  message: 'JSON object requested, multiple (or no) rows returned',
};
const duplicato = (vincolo: string) => ({
  code: '23505',
  message: `duplicate key value violates unique constraint "${vincolo}"`,
});

const idInserito = () => {
  const insert = chiamate.find(([m]) => m === 'insert');
  return (insert?.[1] as { id: string }).id;
};

beforeEach(() => {
  azzeraFinto();
});

describe('creaCliente', () => {
  it('inserisce in clienti_officina con id e officina_id e restituisce lo stesso id', async () => {
    const id = await creaCliente('off-1', CLIENTE);
    expect(from).toHaveBeenCalledWith('clienti_officina');
    expect(chiamate).toEqual([['insert', { ...CLIENTE, id, officina_id: 'off-1' }]]);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('un 23505 sulla chiave primaria vale come già salvato: restituisce l’id', async () => {
    finto.risultato = { error: duplicato('clienti_officina_pkey') };
    const id = await creaCliente('off-1', CLIENTE);
    expect(id).toBe(idInserito());
  });

  it('un altro errore viene lanciato invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { error: errore };
    await expect(creaCliente('off-1', CLIENTE)).rejects.toBe(errore);
  });
});

describe('creaVeicolo', () => {
  it('inserisce in veicoli con id e officina_id e restituisce lo stesso id', async () => {
    const id = await creaVeicolo('off-1', VEICOLO);
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(chiamate).toEqual([['insert', { ...VEICOLO, id, officina_id: 'off-1' }]]);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id).toBe(idInserito());
  });

  it('un 23505 su veicoli_pkey restituisce l’id', async () => {
    finto.risultato = { error: duplicato('veicoli_pkey') };
    const id = await creaVeicolo('off-1', VEICOLO);
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(id).toBe(idInserito());
  });

  it('un 23505 su un altro vincolo diventa un errore sul campo targa', async () => {
    finto.risultato = { error: duplicato('veicoli_officina_id_targa_key') };
    const errore = await creaVeicolo('off-1', VEICOLO).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(TARGA_DOPPIA);
    expect((errore as ErroreModulo).campo).toBe('targa');
  });
});

describe('caricaCliente', () => {
  it('legge il cliente con il conteggio dei veicoli', async () => {
    const riga = { id: 'c1', veicoli: [{ count: 2 }] };
    finto.risultato = { data: riga, error: null };
    await expect(caricaCliente('c1')).resolves.toBe(riga);
    expect(from).toHaveBeenCalledWith('clienti_officina');
    expect(chiamate).toEqual([
      ['select', '*, veicoli (count)'],
      ['eq', 'id', 'c1'],
      ['maybeSingle'],
    ]);
  });

  it('restituisce null se il cliente non c’è', async () => {
    finto.risultato = { data: null, error: null };
    await expect(caricaCliente('c1')).resolves.toBeNull();
  });

  it('lancia l’errore di lettura', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { data: null, error: errore };
    await expect(caricaCliente('c1')).rejects.toBe(errore);
  });
});

describe('modificaCliente', () => {
  it('fa update, eq, select(id), single', async () => {
    finto.risultato = { data: { id: 'c1' }, error: null };
    await expect(modificaCliente('c1', CLIENTE)).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('clienti_officina');
    expect(chiamate).toEqual([
      ['update', CLIENTE],
      ['eq', 'id', 'c1'],
      ['select', 'id'],
      ['single'],
    ]);
  });

  it('PGRST116 diventa un ErroreModulo con testo e codice', async () => {
    finto.risultato = { error: PGRST116 };
    const errore = await modificaCliente('c1', CLIENTE).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(MSG_CLIENTE);
    expect((errore as ErroreModulo).codice).toBe('PGRST116');
  });

  it('un altro errore resta invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { error: errore };
    await expect(modificaCliente('c1', CLIENTE)).rejects.toBe(errore);
  });
});

describe('modificaVeicolo', () => {
  it('fa update, eq, select(id), single', async () => {
    finto.risultato = { data: { id: 'v1' }, error: null };
    await expect(modificaVeicolo('v1', VEICOLO)).resolves.toBeUndefined();
    expect(from).toHaveBeenCalledWith('veicoli');
    expect(chiamate).toEqual([
      ['update', VEICOLO],
      ['eq', 'id', 'v1'],
      ['select', 'id'],
      ['single'],
    ]);
  });

  it('PGRST116 diventa un ErroreModulo con testo e codice', async () => {
    finto.risultato = { error: PGRST116 };
    const errore = await modificaVeicolo('v1', VEICOLO).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(MSG_VEICOLO);
    expect((errore as ErroreModulo).codice).toBe('PGRST116');
  });

  it('23505 diventa un errore sul campo targa', async () => {
    finto.risultato = { error: duplicato('veicoli_officina_id_targa_key') };
    const errore = await modificaVeicolo('v1', VEICOLO).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(TARGA_DOPPIA);
    expect((errore as ErroreModulo).campo).toBe('targa');
  });

  it('un altro errore resta invariato', async () => {
    const errore = { code: '42501', message: 'permission denied' };
    finto.risultato = { error: errore };
    await expect(modificaVeicolo('v1', VEICOLO)).rejects.toBe(errore);
  });
});
