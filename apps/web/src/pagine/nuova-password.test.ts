// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from '@supabase/supabase-js';

const { getSession, updateUser } = vi.hoisted(() => ({
  getSession: vi.fn(),
  updateUser: vi.fn(),
}));

// Si finge solo la chiamata a Supabase: `impostaNuovaPassword` e `messaggioErrore` restano veri
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({ auth: { getSession, updateUser, onAuthStateChange: vi.fn() } }),
  chiaveSessione: () => 'chiave',
}));

import { inizializzaAuth } from '../lib/auth';
import { mostraNuovaPassword } from './nuova-password';

const PASSWORD_NUOVA = 'NuovaPass123';

const campo = () => document.querySelector<HTMLInputElement>('[name="password"]')!;
const invia = () => document.querySelector('form')!.requestSubmit();
const riquadro = () => document.querySelector<HTMLElement>('[data-errore-modulo]')!;

const monta = async (conSessione: boolean) => {
  getSession.mockResolvedValue({
    data: { session: conSessione ? { user: { id: 'u1', email: 'c@example.com' } } : null },
  });
  await inizializzaAuth(() => {});
  history.replaceState(null, '', '/nuova-password');
  document.body.innerHTML = '<div id="app"></div>';
  mostraNuovaPassword(document.getElementById('app')!);
};

beforeEach(() => {
  getSession.mockReset();
  updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe('pagina Nuova password', () => {
  it('senza sessione mostra «Link non valido» e il link per richiederne uno nuovo', async () => {
    await monta(false);
    expect(document.querySelector('h1')!.textContent).toBe('Link non valido');
    const link = document.querySelector('a.btn-primary')!;
    expect(link.textContent).toBe('Richiedi un nuovo link');
    expect(link.getAttribute('href')).toBe('/password-dimenticata');
    expect(document.querySelector('form')).toBeNull();
  });

  it('con una password di 9 caratteri mostra l’errore dello schema e non salva', async () => {
    await monta(true);
    campo().value = 'Abcdefg12';
    invia();
    await vi.waitFor(() => expect(campo().getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById('campo-password-errore')!.textContent).toBe(
      'La password deve avere almeno 10 caratteri',
    );
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('se il server rifiuta la password mostra il messaggio tradotto del codice', async () => {
    updateUser.mockResolvedValue({
      data: {},
      error: new AuthError('Password is too weak', 422, 'weak_password'),
    });
    await monta(true);
    campo().value = PASSWORD_NUOVA;
    invia();
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent).toBe(
      'Password troppo debole: usa almeno 10 caratteri, con una maiuscola, una minuscola e un numero, ed evita le password più comuni.',
    );
    expect(document.querySelector('h1')!.textContent).toBe('Nuova password');
  });

  it('con una password valida salva e mostra la conferma, con il focus sul titolo', async () => {
    await monta(true);
    campo().value = PASSWORD_NUOVA;
    invia();
    await vi.waitFor(() =>
      expect(document.querySelector('h1')!.textContent).toBe('Password aggiornata'),
    );
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(updateUser).toHaveBeenCalledWith({ password: PASSWORD_NUOVA });
    expect(document.querySelector('.tc-auth__conferma p')!.textContent).toBe(
      'Da ora accedi con la nuova password.',
    );
    const link = document.querySelector('a.btn-primary')!;
    expect(link.textContent).toBe('Continua');
    expect(link.getAttribute('href')).toBe('/');
    expect(document.activeElement).toBe(document.querySelector('h1'));
    expect(document.querySelector('form')).toBeNull();
  });
});
