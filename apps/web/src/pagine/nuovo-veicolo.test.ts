// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type * as M_comune from './comune';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const {
  caricaClienti,
  caricaContestoOfficina,
  gestisciErroreCaricamento,
  inserisci,
  vaiConConferma,
} = vi.hoisted(() => ({
  caricaClienti: vi.fn(),
  caricaContestoOfficina: vi.fn(),
  gestisciErroreCaricamento: vi.fn(),
  inserisci: vi.fn(),
  vaiConConferma: vi.fn(),
}));

// Letture finte; `creaVeicolo` resta vera e scrive su un Supabase finto, così l'errore di targa doppia
// parte dal codice del database e non da un `ErroreModulo` scritto nel test
vi.mock('../lib/officina', async (importOriginal) => ({
  ...(await importOriginal<typeof M_officina>()),
  caricaClienti,
  caricaContestoOfficina,
}));
vi.mock('../lib/router', () => ({
  visualizzazioneCorrente: () => 1,
  ancoraAttuale: () => true,
  vaiA: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({ from: () => ({ insert: inserisci }) }),
  chiaveSessione: () => 'chiave',
}));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  gestisciErroreCaricamento,
  vaiConConferma,
}));

import { mostraNuovoVeicolo } from './nuovo-veicolo';

const ID_OFFICINA = '22222222-2222-4222-8222-222222222222';
const ID_CLIENTE = '11111111-1111-4111-8111-111111111111';
const TARGA_DOPPIA = 'Questa targa è già registrata nella tua officina';
const TARGA_LUNGA = 'La targa ha da 2 a 10 lettere e cifre';

const campoDi = (nome: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nome}"]`)!;
const scrivi = (nome: string, valore: string) => {
  const el = campoDi(nome);
  el.value = valore;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const compila = (targa: string) => {
  scrivi('targa', targa);
  scrivi('marca', 'Fiat');
  scrivi('modello', 'Panda');
};
const invia = async () => {
  document
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
};
const erroreTarga = () => document.querySelector<HTMLElement>('#campo-targa-errore')!;

const monta = async (ricerca = '') => {
  history.replaceState(null, '', `/veicolo/nuovo${ricerca}`);
  const app = document.createElement('div');
  document.body.append(app);
  await mostraNuovoVeicolo(app);
  return app;
};

beforeEach(() => {
  caricaContestoOfficina.mockResolvedValue({ attiva: { officina: { id: ID_OFFICINA } } });
  caricaClienti.mockResolvedValue([
    { id: ID_CLIENTE, nome: 'Mario', cognome: 'Rossi', ragione_sociale: null },
  ]);
  inserisci.mockResolvedValue({ error: null, status: 201 });
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Nuovo veicolo', () => {
  it("disegna il modulo per l'officina attiva, senza cliente scelto", async () => {
    await monta();
    expect(caricaClienti).toHaveBeenCalledExactlyOnceWith(ID_OFFICINA);
    expect(document.querySelector('h1')?.textContent).toBe('Nuovo veicolo');
    expect(campoDi('cliente_officina_id').value).toBe('');
    expect(campoDi('targa').value).toBe('');
    expect(document.querySelector('a.btn')?.getAttribute('href')).toBe('/');
  });

  it('dalla scheda del cliente: cliente preselezionato e «Annulla» torna lì', async () => {
    await monta(`?cliente=${ID_CLIENTE}&da=cliente`);
    expect(campoDi('cliente_officina_id').value).toBe(ID_CLIENTE);
    expect(document.querySelector('a.btn')?.textContent).toBe('Annulla');
    expect(document.querySelector('a.btn')?.getAttribute('href')).toBe(`/cliente?id=${ID_CLIENTE}`);
  });

  it('targa "ab 123 cd": inviata normalizzata, poi conferma con la destinazione del veicolo', async () => {
    await monta(`?cliente=${ID_CLIENTE}&da=cliente`);
    compila('ab 123 cd');
    await invia();
    expect(inserisci).toHaveBeenCalledTimes(1);
    const riga = inserisci.mock.calls[0]![0];
    expect(riga).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      officina_id: ID_OFFICINA,
      cliente_officina_id: ID_CLIENTE,
      targa: 'AB123CD',
      marca: 'Fiat',
      modello: 'Panda',
      anno: null,
      telaio: null,
    });
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/veicolo?id=${riga.id}`,
      'Veicolo salvato. Ora puoi montare gli pneumatici.',
    );
  });

  it('targa oltre 10 caratteri: errore sul campo e nessun salvataggio', async () => {
    await monta();
    compila('AB12345CDEF');
    await invia();
    expect(erroreTarga().hidden).toBe(false);
    expect(erroreTarga().textContent).toBe(TARGA_LUNGA);
    expect(campoDi('targa').getAttribute('aria-invalid')).toBe('true');
    expect(inserisci).not.toHaveBeenCalled();
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('targa già presente (23505 del database): messaggio sul campo targa, nessuna conferma', async () => {
    inserisci.mockResolvedValue({
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "veicoli_officina_id_targa_key"',
      },
      status: 409,
    });
    await monta();
    compila('AB123CD');
    await invia();
    // Un errore del database non è di rete: nessun secondo tentativo
    expect(inserisci).toHaveBeenCalledTimes(1);
    expect(erroreTarga().hidden).toBe(false);
    expect(erroreTarga().textContent).toBe(TARGA_DOPPIA);
    expect(campoDi('targa').getAttribute('aria-invalid')).toBe('true');
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('errore di caricamento: lo gestisce gestisciErroreCaricamento e non c’è il modulo', async () => {
    const errore = new Error('rete');
    caricaClienti.mockRejectedValue(errore);
    const app = await monta();
    expect(gestisciErroreCaricamento).toHaveBeenCalledExactlyOnceWith(app, 1, errore);
    expect(document.querySelector('form')).toBeNull();
  });

  it('officina non caricata: lo gestisce gestisciErroreCaricamento e i clienti non si leggono', async () => {
    const errore = new Error('nessuna officina');
    caricaContestoOfficina.mockRejectedValue(errore);
    const app = await monta();
    expect(gestisciErroreCaricamento).toHaveBeenCalledExactlyOnceWith(app, 1, errore);
    expect(caricaClienti).not.toHaveBeenCalled();
  });
});
