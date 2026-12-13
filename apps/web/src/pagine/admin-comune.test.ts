// @vitest-environment happy-dom
import { AuthError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_admin_pannello from '../lib/admin-pannello';
import type * as M_profilo from '../lib/profilo';
import type * as M_router from '../lib/router';

const { caricaDatiUtente, stato2fa, registraApp2fa, verificaCodice2fa } = vi.hoisted(() => ({
  caricaDatiUtente: vi.fn(),
  stato2fa: vi.fn(),
  registraApp2fa: vi.fn(),
  verificaCodice2fa: vi.fn(),
}));
const { ancoraAttuale, mostraPagina } = vi.hoisted(() => ({
  ancoraAttuale: vi.fn(),
  mostraPagina: vi.fn(),
}));

// Si fingono solo le letture, la registrazione e la verifica: le funzioni pure restano vere
vi.mock('../lib/profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_profilo>()),
  caricaDatiUtente,
}));
vi.mock('../lib/admin-pannello', async (importOriginal) => ({
  ...(await importOriginal<typeof M_admin_pannello>()),
  stato2fa,
  registraApp2fa,
  verificaCodice2fa,
}));
vi.mock('../lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof M_router>()),
  visualizzazioneCorrente: () => 1,
  ancoraAttuale,
  mostraPagina,
}));
vi.mock('../lib/supabase', () => ({ getSupabase: () => ({}), chiaveSessione: () => 'chiave' }));

import { accessoAdmin } from './admin-comune';

const N = 1;
const MARCATORE = '<p data-prima="">prima</p>';
const TESTO_RISERVATA = "Pagina riservata all'amministratore.";

const utente = (ruolo: string) =>
  ({ email: 'a@example.com', profilo: { ruolo }, officine: [] }) as unknown as Awaited<
    ReturnType<typeof caricaDatiUtente>
  >;

const app = () => document.getElementById('app')!;
const modulo = () => app().querySelector<HTMLFormElement>('[data-modulo-2fa]');
const campo = () => app().querySelector<HTMLInputElement>('#tc-codice-2fa')!;
const bottone = () => modulo()!.querySelector<HTMLButtonElement>('button')!;
const riquadro = () => modulo()!.querySelector<HTMLElement>('[data-errore-modulo]')!;
const marcatore = () => app().querySelector('[data-prima]');

const invia = (valore: string) => {
  campo().value = valore;
  modulo()!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
};

beforeEach(() => {
  for (const f of [caricaDatiUtente, stato2fa, registraApp2fa, verificaCodice2fa, mostraPagina]) {
    f.mockReset();
  }
  ancoraAttuale.mockReset().mockReturnValue(true);
  caricaDatiUtente.mockResolvedValue(utente('ADMIN'));
  verificaCodice2fa.mockResolvedValue(undefined);
  mostraPagina.mockResolvedValue(undefined);
  document.body.innerHTML = `<div id="app"><p data-prima>prima</p></div>`;
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('accessoAdmin: ruolo', () => {
  it('un ruolo diverso da ADMIN vede «Pagina riservata» col titolo passato, senza chiamare stato2fa', async () => {
    caricaDatiUtente.mockResolvedValue(utente('TITOLARE'));
    expect(await accessoAdmin(app(), N, 'Gestione officine')).toBe(false);
    expect(app().querySelector('h1')?.textContent).toBe('Gestione officine');
    expect(app().querySelector('.tc-contenuto p')?.textContent).toBe(TESTO_RISERVATA);
    expect(marcatore()).toBeNull();
    expect(stato2fa).not.toHaveBeenCalled();
  });

  it('il titolo della pagina riservata è escapato', async () => {
    caricaDatiUtente.mockResolvedValue(utente('CLIENTE'));
    await accessoAdmin(app(), N, 'Uno <b>due</b>');
    const h1 = app().querySelector('h1')!;
    expect(h1.textContent).toBe('Uno <b>due</b>');
    expect(h1.querySelector('b')).toBeNull();
  });

  it('con ancoraAttuale falso la pagina riservata non è disegnata e torna false', async () => {
    caricaDatiUtente.mockResolvedValue(utente('TITOLARE'));
    ancoraAttuale.mockReturnValue(false);
    expect(await accessoAdmin(app(), N, 'Gestione officine')).toBe(false);
    expect(ancoraAttuale).toHaveBeenCalledWith(N);
    expect(app().innerHTML).toBe(MARCATORE);
  });
});

describe('accessoAdmin: stato della verifica', () => {
  it('verificato: torna true e non ridisegna', async () => {
    stato2fa.mockResolvedValue({ tipo: 'verificato' });
    expect(await accessoAdmin(app(), N, 'Admin')).toBe(true);
    expect(app().innerHTML).toBe(MARCATORE);
    expect(registraApp2fa).not.toHaveBeenCalled();
  });

  it('da-verificare: modulo del codice, nessun QR, nessuna registrazione, torna false', async () => {
    stato2fa.mockResolvedValue({ tipo: 'da-verificare', fattoreId: 'f1' });
    expect(await accessoAdmin(app(), N, 'Admin')).toBe(false);
    expect(app().querySelector('h1')?.textContent).toBe('Verifica in due passaggi');
    expect(modulo()).not.toBeNull();
    expect(campo().name).toBe('codice');
    expect(bottone().textContent).toBe('Verifica');
    expect(riquadro().hidden).toBe(true);
    expect(app().querySelector('img.tc-qr')).toBeNull();
    expect(app().querySelector('code')).toBeNull();
    expect(registraApp2fa).not.toHaveBeenCalled();
    expect(marcatore()).toBeNull();
  });

  it('da-verificare con ancoraAttuale falso: niente disegno', async () => {
    stato2fa.mockResolvedValue({ tipo: 'da-verificare', fattoreId: 'f1' });
    ancoraAttuale.mockReturnValue(false);
    expect(await accessoAdmin(app(), N, 'Admin')).toBe(false);
    expect(app().innerHTML).toBe(MARCATORE);
    expect(modulo()).toBeNull();
  });

  it('da-registrare: chiama registraApp2fa e mostra QR e chiave escapati', async () => {
    const qr = 'data:image/svg+xml;x"<y';
    const segreto = 'AB<CD';
    stato2fa.mockResolvedValue({ tipo: 'da-registrare' });
    registraApp2fa.mockResolvedValue({ fattoreId: 'f2', qr, segreto });
    expect(await accessoAdmin(app(), N, 'Admin')).toBe(false);
    expect(registraApp2fa).toHaveBeenCalledTimes(1);
    const img = app().querySelector<HTMLImageElement>('img.tc-qr')!;
    expect(img.getAttribute('src')).toBe(qr);
    const code = app().querySelector('code')!;
    expect(code.textContent).toBe(segreto);
    expect(code.children).toHaveLength(0);
    expect(app().querySelectorAll('img')).toHaveLength(1);
    expect(modulo()).not.toBeNull();
  });
});

describe('accessoAdmin: invio del codice', () => {
  const monta = async () => {
    stato2fa.mockResolvedValue({ tipo: 'da-registrare' });
    registraApp2fa.mockResolvedValue({ fattoreId: 'f2', qr: 'data:x', segreto: 'SEGRETO' });
    await accessoAdmin(app(), N, 'Admin');
  };

  it('chiama verificaCodice2fa(fattoreId, codice) e poi mostraPagina', async () => {
    await monta();
    invia('123456');
    await vi.waitFor(() => expect(mostraPagina).toHaveBeenCalledTimes(1));
    expect(verificaCodice2fa).toHaveBeenCalledTimes(1);
    expect(verificaCodice2fa).toHaveBeenCalledWith('f2', '123456');
    expect(verificaCodice2fa.mock.invocationCallOrder[0]).toBeLessThan(
      mostraPagina.mock.invocationCallOrder[0]!,
    );
  });

  it('dopo la verifica, con ancoraAttuale falso, non chiama mostraPagina', async () => {
    await monta();
    ancoraAttuale.mockReturnValue(false);
    invia('123456');
    await vi.waitFor(() => expect(verificaCodice2fa).toHaveBeenCalledWith('f2', '123456'));
    // 1ª chiamata: disegno del modulo (monta); 2ª: dopo la verifica, prima di mostraPagina
    await vi.waitFor(() => expect(ancoraAttuale).toHaveBeenCalledTimes(2));
    expect(mostraPagina).not.toHaveBeenCalled();
  });

  it('errore di Supabase con code mfa_verification_failed: messaggio italiano nel riquadro, pulsante riabilitato', async () => {
    await monta();
    verificaCodice2fa.mockRejectedValueOnce(
      new AuthError('Invalid TOTP code entered', 400, 'mfa_verification_failed'),
    );
    invia('000000');
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe('Codice non valido o scaduto: riprova con quello nuovo.');
    expect(bottone().disabled).toBe(false);
    expect(bottone().textContent).toBe('Verifica');
    expect(mostraPagina).not.toHaveBeenCalled();
  });

  it('errore sconosciuto con testo inglese: messaggio generico, il testo inglese non compare', async () => {
    await monta();
    verificaCodice2fa.mockRejectedValueOnce(new Error('Invalid TOTP code entered'));
    invia('000000');
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe('Qualcosa è andato storto. Riprova tra poco.');
    expect(app().textContent).not.toContain('Invalid TOTP');
    expect(bottone().disabled).toBe(false);
    expect(bottone().textContent).toBe('Verifica');
    expect(mostraPagina).not.toHaveBeenCalled();
  });

  it('errore che non è un Error: messaggio generico', async () => {
    await monta();
    verificaCodice2fa.mockRejectedValueOnce('x');
    invia('000000');
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe('Qualcosa è andato storto. Riprova tra poco.');
    expect(bottone().disabled).toBe(false);
    expect(bottone().textContent).toBe('Verifica');
  });

  it('durante la verifica il pulsante è disabilitato con «Verifica…»', async () => {
    await monta();
    let sblocca!: () => void;
    verificaCodice2fa.mockReturnValueOnce(new Promise<void>((r) => (sblocca = r)));
    invia('123456');
    expect(bottone().disabled).toBe(true);
    expect(bottone().textContent).toBe('Verifica…');
    sblocca();
    await vi.waitFor(() => expect(mostraPagina).toHaveBeenCalledTimes(1));
  });
});
