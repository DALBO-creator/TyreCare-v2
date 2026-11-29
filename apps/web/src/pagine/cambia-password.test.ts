// @vitest-environment happy-dom
import { AuthError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_pagina_profilo from './profilo';

const { getSession, signInWithPassword, updateUser, tornaAlProfilo } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  updateUser: vi.fn(),
  tornaAlProfilo: vi.fn(),
}));

vi.mock('./profilo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_pagina_profilo>()),
  tornaAlProfilo,
}));
// Il layout avvia le notifiche (canale Realtime) a sessione attiva: qui non servono
vi.mock('../lib/notifiche', () => ({
  avviaNotifiche: () => undefined,
  notificheNonLette: () => 0,
  numeroBadge: String,
  testoNonLette: () => '',
}));
// Si finge solo la chiamata a Supabase: `cambiaPassword` e `messaggioErrore` restano veri
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getSession, signInWithPassword, updateUser, onAuthStateChange: vi.fn() },
  }),
  chiaveSessione: () => 'chiave',
}));

import { inizializzaAuth } from '../lib/auth';
import { mostraCambiaPassword } from './cambia-password';

const PASSWORD_ATTUALE = 'VecchiaPass1';
const PASSWORD_NUOVA = 'NuovaPass123';

const campo = (nome: string) => document.querySelector<HTMLInputElement>(`[name="${nome}"]`)!;
const invia = () => document.querySelector('form')!.requestSubmit();
const riquadro = () => document.querySelector<HTMLElement>('[data-errore-modulo]')!;
const compila = (attuale: string, nuova: string) => {
  campo('attuale').value = attuale;
  campo('password').value = nuova;
};

beforeEach(async () => {
  for (const f of [getSession, signInWithPassword, updateUser, tornaAlProfilo]) f.mockReset();
  getSession.mockResolvedValue({
    data: { session: { user: { id: 'u1', email: 'c@example.com' } } },
  });
  signInWithPassword.mockResolvedValue({ data: {}, error: null });
  updateUser.mockResolvedValue({ data: {}, error: null });
  await inizializzaAuth(() => {});
  history.replaceState(null, '', '/cambia-password');
  document.body.innerHTML = '<div id="app"></div>';
  mostraCambiaPassword(document.getElementById('app')!);
});

describe('pagina Cambia password', () => {
  it('con la password attuale vuota mostra l’errore sul campo e non chiama Supabase', async () => {
    compila('', PASSWORD_NUOVA);
    invia();
    await vi.waitFor(() => expect(campo('attuale').getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById('campo-attuale-errore')!.textContent).toBe(
      'Inserisci la password attuale',
    );
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('con una nuova password di 9 caratteri mostra l’errore dello schema e non salva', async () => {
    compila(PASSWORD_ATTUALE, 'Abcdefg12');
    invia();
    await vi.waitFor(() => expect(campo('password').getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById('campo-password-errore')!.textContent).toBe(
      'La password deve avere almeno 10 caratteri',
    );
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('con la password attuale errata mostra il messaggio e non cambia nulla', async () => {
    signInWithPassword.mockResolvedValue({
      data: {},
      error: new AuthError('Invalid login credentials', 400, 'invalid_credentials'),
    });
    compila(PASSWORD_ATTUALE, PASSWORD_NUOVA);
    invia();
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe('La password attuale non è corretta.');
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'c@example.com',
      password: PASSWORD_ATTUALE,
    });
    expect(updateUser).not.toHaveBeenCalled();
    expect(tornaAlProfilo).not.toHaveBeenCalled();
  });

  it('con una password troppo debole per il server mostra i requisiti', async () => {
    updateUser.mockResolvedValue({
      data: {},
      error: new AuthError('Password is too weak', 422, 'weak_password'),
    });
    compila(PASSWORD_ATTUALE, PASSWORD_NUOVA);
    invia();
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe(
      'Password troppo debole: usa almeno 10 caratteri, con una maiuscola, una minuscola e un numero, ed evita le password più comuni.',
    );
    expect(tornaAlProfilo).not.toHaveBeenCalled();
  });

  it('con dati validi salva la nuova password e torna al profilo con la conferma', async () => {
    compila(PASSWORD_ATTUALE, PASSWORD_NUOVA);
    invia();
    await vi.waitFor(() => expect(tornaAlProfilo).toHaveBeenCalledTimes(1));
    expect(tornaAlProfilo).toHaveBeenCalledWith(
      'Password aggiornata: da ora accedi con quella nuova.',
    );
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(updateUser).toHaveBeenCalledWith({ password: PASSWORD_NUOVA });
  });
});
