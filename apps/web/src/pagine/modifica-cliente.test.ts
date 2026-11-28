// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type * as M_profilo from '../lib/profilo';
import type * as M_router from '../lib/router';
import type * as M_comune from './comune';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const {
  caricaCliente,
  caricaDatiUtente,
  eliminaCliente,
  gestisciErroreCaricamento,
  modificaCliente,
  vaiConConferma,
} = vi.hoisted(() => ({
  caricaCliente: vi.fn(),
  caricaDatiUtente: vi.fn(),
  eliminaCliente: vi.fn(),
  gestisciErroreCaricamento: vi.fn(),
  modificaCliente: vi.fn(),
  vaiConConferma: vi.fn(),
}));
const { mostraPagina } = vi.hoisted(() => ({ mostraPagina: vi.fn() }));

vi.mock('../lib/officina', async (importOriginal) => ({
  ...(await importOriginal<typeof M_officina>()),
  caricaCliente,
  eliminaCliente,
  modificaCliente,
}));
vi.mock('../lib/profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_profilo>()),
  caricaDatiUtente,
}));
vi.mock('../lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof M_router>()),
  visualizzazioneCorrente: () => 1,
  ancoraAttuale: () => true,
  mostraPagina,
}));
vi.mock('../lib/supabase', () => ({ getSupabase: () => ({}), chiaveSessione: () => 'chiave' }));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  gestisciErroreCaricamento,
  vaiConConferma,
}));

import { mostraModificaCliente } from './modifica-cliente';

const ID_CLIENTE = '11111111-1111-4111-8111-111111111111';
const ID_OFFICINA = '22222222-2222-4222-8222-222222222222';
const ID_ALTRA_OFFICINA = '44444444-4444-4444-8444-444444444444';
const ID_VEICOLO = '55555555-5555-4555-8555-555555555555';

const cliente = (officinaId = ID_OFFICINA) => ({
  id: ID_CLIENTE,
  officina_id: officinaId,
  profile_id: null,
  nome: 'Mario',
  cognome: 'Rossi',
  ragione_sociale: 'Rossi Trasporti',
  telefono: '3331234567',
  email: 'mario@esempio.it',
  note: 'Cliente storico',
  veicoli: [{ count: 2 }],
});

const campoDi = (nome: string) =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${nome}"]`)!;
const scrivi = (nome: string, valore: string) => {
  const el = campoDi(nome);
  el.value = valore;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const invia = async () => {
  document
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
};
const titolo = () => document.querySelector('h1')?.textContent;
const pulsanteElimina = () => document.querySelector('[data-elimina]');

const monta = async (ricerca: string | null = `?id=${ID_CLIENTE}`) => {
  history.replaceState(null, '', `/clienti/modifica${ricerca ?? ''}`);
  const app = document.createElement('div');
  document.body.append(app);
  await mostraModificaCliente(app);
  return app;
};

beforeEach(() => {
  caricaCliente.mockResolvedValue(cliente());
  caricaDatiUtente.mockResolvedValue({
    officine: [{ ruolo: 'OPERATORE', officina: { id: ID_OFFICINA } }],
  });
  modificaCliente.mockResolvedValue(undefined);
  gestisciErroreCaricamento.mockResolvedValue(undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Modifica cliente', () => {
  it('riempie i campi con i dati del cliente', async () => {
    await monta();
    expect(caricaCliente).toHaveBeenCalledExactlyOnceWith(ID_CLIENTE);
    expect(titolo()).toBe('Modifica cliente');
    expect(campoDi('nome').value).toBe('Mario');
    expect(campoDi('cognome').value).toBe('Rossi');
    expect(campoDi('ragione_sociale').value).toBe('Rossi Trasporti');
    expect(campoDi('telefono').value).toBe('3331234567');
    expect(campoDi('email').value).toBe('mario@esempio.it');
    expect(campoDi('note').value).toBe('Cliente storico');
    expect(document.querySelector('a.btn-outline-light')?.getAttribute('href')).toBe(
      `/cliente?id=${ID_CLIENTE}`,
    );
  });

  it("cliente di un'altra officina: «non trovato», nessun modulo e nessun salvataggio", async () => {
    caricaCliente.mockResolvedValue(cliente(ID_ALTRA_OFFICINA));
    await monta();
    expect(titolo()).toBe('Cliente non trovato');
    expect(document.querySelector('form')).toBeNull();
    expect(modificaCliente).not.toHaveBeenCalled();
  });

  it('cliente assente: «non trovato»', async () => {
    caricaCliente.mockResolvedValue(null);
    await monta();
    expect(titolo()).toBe('Cliente non trovato');
    expect(document.querySelector('form')).toBeNull();
  });

  it('id non valido: «non trovato» senza interrogare i dati', async () => {
    await monta('?id=non-un-uuid');
    expect(titolo()).toBe('Cliente non trovato');
    expect(caricaCliente).not.toHaveBeenCalled();
    expect(document.querySelector('form')).toBeNull();
  });

  it('invio valido: modificaCliente una volta e ritorno alla scheda', async () => {
    await monta();
    scrivi('cognome', 'Bianchi');
    await invia();
    expect(modificaCliente).toHaveBeenCalledExactlyOnceWith(
      ID_CLIENTE,
      expect.objectContaining({ nome: 'Mario', cognome: 'Bianchi', email: 'mario@esempio.it' }),
    );
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/cliente?id=${ID_CLIENTE}`,
      'Dati del cliente aggiornati.',
    );
  });

  it('arrivando da un veicolo (&veicolo=…): ritorno alla scheda del veicolo', async () => {
    await monta(`?id=${ID_CLIENTE}&veicolo=${ID_VEICOLO}`);
    expect(document.querySelector('a.btn-outline-light')?.getAttribute('href')).toBe(
      `/veicolo?id=${ID_VEICOLO}`,
    );
    await invia();
    expect(modificaCliente).toHaveBeenCalledTimes(1);
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/veicolo?id=${ID_VEICOLO}`,
      'Dati del cliente aggiornati.',
    );
  });

  it('dati non validi (nome, cognome e ragione sociale svuotati): nessun salvataggio', async () => {
    await monta();
    scrivi('nome', '');
    scrivi('cognome', '');
    scrivi('ragione_sociale', '');
    await invia();
    expect(document.querySelector<HTMLElement>('#campo-nome-errore')?.textContent).toBe(
      'Inserisci nome e cognome, oppure la ragione sociale',
    );
    expect(campoDi('nome').getAttribute('aria-invalid')).toBe('true');
    expect(modificaCliente).not.toHaveBeenCalled();
  });

  it('«Elimina cliente» solo per il titolare', async () => {
    await monta();
    expect(pulsanteElimina()).toBeNull();
    document.body.innerHTML = '';
    caricaDatiUtente.mockResolvedValue({
      officine: [{ ruolo: 'TITOLARE', officina: { id: ID_OFFICINA } }],
    });
    await monta();
    expect(pulsanteElimina()?.textContent).toContain('Elimina cliente');
  });

  it('errore di caricamento: lo gestisce gestisciErroreCaricamento', async () => {
    const errore = new Error('boom');
    caricaCliente.mockRejectedValue(errore);
    const app = await monta();
    expect(gestisciErroreCaricamento).toHaveBeenCalledExactlyOnceWith(app, 1, errore);
    expect(document.querySelector('form')).toBeNull();
  });
});
