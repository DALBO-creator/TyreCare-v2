// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type * as M_router from '../lib/router';
import type * as M_comune from './comune';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const { caricaContestoOfficina, creaCliente, gestisciErroreCaricamento, vaiConConferma } =
  vi.hoisted(() => ({
    caricaContestoOfficina: vi.fn(),
    creaCliente: vi.fn(),
    gestisciErroreCaricamento: vi.fn(),
    vaiConConferma: vi.fn(),
  }));
const { mostraPagina } = vi.hoisted(() => ({ mostraPagina: vi.fn() }));

vi.mock('../lib/officina', async (importOriginal) => ({
  ...(await importOriginal<typeof M_officina>()),
  caricaContestoOfficina,
  creaCliente,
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

import { mostraNuovoCliente } from './nuovo-cliente';

const ID_OFFICINA = '22222222-2222-4222-8222-222222222222';
const ID_NUOVO = '33333333-3333-4333-8333-333333333333';
const TESTO_NOMINATIVO = 'Inserisci nome e cognome, oppure la ragione sociale';
const TESTO_EMAIL = "Controlla l'email: sembra incompleta (es. nome@esempio.it)";

const campoDi = (nome: string) =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${nome}"]`)!;
const casellaInvita = () => document.querySelector<HTMLInputElement>('[name="invita"]')!;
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
const erroreDi = (nome: string) => document.querySelector<HTMLElement>(`#campo-${nome}-errore`)!;

const monta = async (ricerca = '') => {
  history.replaceState(null, '', `/clienti/nuovo${ricerca}`);
  const app = document.createElement('div');
  document.body.append(app);
  await mostraNuovoCliente(app);
  return app;
};

beforeEach(() => {
  caricaContestoOfficina.mockResolvedValue({ attiva: { officina: { id: ID_OFFICINA } } });
  creaCliente.mockResolvedValue(ID_NUOVO);
  gestisciErroreCaricamento.mockResolvedValue(undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Nuovo cliente', () => {
  it('mostra il modulo con i campi vuoti e «Annulla» verso il nuovo veicolo', async () => {
    await monta();
    expect(document.querySelector('h1')?.textContent).toBe('Nuovo cliente');
    for (const nome of ['nome', 'cognome', 'ragione_sociale', 'telefono', 'email', 'note']) {
      expect(campoDi(nome).value).toBe('');
    }
    expect(casellaInvita().checked).toBe(false);
    expect(document.querySelector('a.btn-outline-light')?.getAttribute('href')).toBe(
      '/veicoli/nuovo',
    );
  });

  it('né nome né ragione sociale: errore sul campo nome, nessun salvataggio', async () => {
    await monta();
    scrivi('telefono', '3331234567');
    await invia();
    expect(erroreDi('nome').textContent).toBe(TESTO_NOMINATIVO);
    expect(erroreDi('nome').hidden).toBe(false);
    expect(campoDi('nome').getAttribute('aria-invalid')).toBe('true');
    expect(creaCliente).not.toHaveBeenCalled();
    expect(vaiConConferma).not.toHaveBeenCalled();
  });

  it('email non valida: errore del campo con aria-invalid, nessun salvataggio', async () => {
    await monta();
    scrivi('nome', 'Mario');
    scrivi('email', 'mario@esempio');
    await invia();
    expect(erroreDi('email').textContent).toBe(TESTO_EMAIL);
    expect(campoDi('email').getAttribute('aria-invalid')).toBe('true');
    expect(campoDi('nome').getAttribute('aria-invalid')).toBe('false');
    expect(creaCliente).not.toHaveBeenCalled();
  });

  it('la sola ragione sociale (azienda) è accettata', async () => {
    await monta();
    scrivi('ragione_sociale', 'Trasporti Verdi Srl');
    await invia();
    expect(creaCliente).toHaveBeenCalledExactlyOnceWith(
      ID_OFFICINA,
      expect.objectContaining({
        nome: '',
        cognome: '',
        ragione_sociale: 'Trasporti Verdi Srl',
        email: null,
      }),
    );
  });

  it('invio valido senza parametri: crea il cliente e va al nuovo veicolo', async () => {
    await monta();
    scrivi('nome', 'Mario');
    scrivi('cognome', 'Rossi');
    scrivi('email', ' mario@esempio.it ');
    scrivi('note', 'Cliente storico');
    await invia();
    expect(creaCliente).toHaveBeenCalledExactlyOnceWith(
      ID_OFFICINA,
      expect.objectContaining({
        nome: 'Mario',
        cognome: 'Rossi',
        email: 'mario@esempio.it',
        note: 'Cliente storico',
      }),
    );
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/veicoli/nuovo?cliente=${ID_NUOVO}`,
      'Cliente salvato: ora registra il suo veicolo.',
    );
  });

  it('da elenco clienti (?da=clienti): va alla scheda e «Annulla» torna ai clienti', async () => {
    await monta('?da=clienti');
    expect(document.querySelector('a.btn-outline-light')?.getAttribute('href')).toBe('/clienti');
    scrivi('nome', 'Mario');
    await invia();
    expect(creaCliente).toHaveBeenCalledTimes(1);
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/cliente?id=${ID_NUOVO}`,
      'Cliente salvato.',
    );
  });

  it("con «invita» spuntata: va alla pagina dell'invito", async () => {
    await monta('?da=clienti');
    scrivi('nome', 'Mario');
    casellaInvita().checked = true;
    await invia();
    expect(creaCliente).toHaveBeenCalledTimes(1);
    expect(vaiConConferma).toHaveBeenCalledExactlyOnceWith(
      `/cliente/invito?id=${ID_NUOVO}`,
      "Cliente salvato: ora invialo nell'app.",
    );
  });

  it("errore di caricamento: lo gestisce gestisciErroreCaricamento e non c'è modulo", async () => {
    const errore = new Error('boom');
    caricaContestoOfficina.mockRejectedValue(errore);
    const app = await monta();
    expect(gestisciErroreCaricamento).toHaveBeenCalledExactlyOnceWith(app, 1, errore);
    expect(document.querySelector('form')).toBeNull();
  });
});
