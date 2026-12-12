import { AuthApiError } from '@supabase/supabase-js';
import { PASSWORD_MIN, VERSIONE_TERMINI } from '@tyrecare/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Supabase from './supabase';
import { messaggioErrore } from './auth';

describe('messaggioErrore', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("riconosce l'email di conferma non inviata", () => {
    const errore = new AuthApiError('Error sending confirmation email', 500, 'unexpected_failure');
    expect(messaggioErrore(errore)).toMatch(/Non riusciamo a inviarti l'email/);
  });

  it('usa il messaggio del codice quando lo conosce', () => {
    const errore = new AuthApiError('User already registered', 422, 'user_already_exists');
    expect(messaggioErrore(errore)).toBe(
      'Esiste già un account con questa email. Prova ad accedere.',
    );
  });

  it('weak_password dice i requisiti della password', () => {
    const errore = new AuthApiError(
      'Password is known to be weak and easy to guess',
      422,
      'weak_password',
    );
    const messaggio = messaggioErrore(errore);
    expect(messaggio).toBe(
      'Password troppo debole: usa almeno 10 caratteri, con una maiuscola, una minuscola e un numero, ed evita le password più comuni.',
    );
    // il 10 è scritto nel testo (auth.ts non importa shared): questo lo tiene allineato
    expect(messaggio).toContain(`almeno ${PASSWORD_MIN} caratteri`);
  });

  it.each(['constructor', 'toString'])(
    'un codice ereditato da Object.prototype (%s) non è un messaggio',
    (codice) => {
      // in Node `navigator.onLine` non esiste: senza questo la funzione risponderebbe «offline»
      vi.stubGlobal('navigator', { onLine: true });
      const errore = new AuthApiError('x', 400, codice as never);
      expect(messaggioErrore(errore)).toBe('Qualcosa è andato storto. Riprova tra poco.');
    },
  );
});

describe('esci', () => {
  const signOut = vi.fn();
  const removeItem = vi.fn();
  const assign = vi.fn();
  const getSession = vi.fn();

  beforeEach(() => {
    signOut.mockReset();
    removeItem.mockReset();
    assign.mockReset();
    getSession.mockReset();
    vi.stubGlobal('localStorage', { removeItem });
    vi.stubGlobal('location', { assign });
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abcd.supabase.co');
    vi.doMock('./supabase', async (originale) => ({
      ...(await originale<typeof Supabase>()),
      getSupabase: () => ({ auth: { signOut, getSession, onAuthStateChange: vi.fn() } }),
    }));
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('./supabase');
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('senza rete cancella la sessione locale e torna ad /accedi senza errore', async () => {
    signOut.mockResolvedValue({ error: new Error('Failed to fetch') });
    const { esci } = await import('./auth');
    await expect(esci()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(removeItem).toHaveBeenCalledTimes(1);
    expect(removeItem).toHaveBeenCalledWith('sb-abcd-auth-token');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('/accedi');
  });

  it('senza rete azzera anche la sessione in memoria', async () => {
    const utente = { access_token: 't', user: { id: 'u1' } };
    getSession.mockResolvedValue({ data: { session: utente } });
    signOut.mockResolvedValue({ error: new Error('Failed to fetch') });
    const { esci, inizializzaAuth, sessioneCorrente } = await import('./auth');
    await inizializzaAuth(() => {});
    expect(sessioneCorrente()).toBe(utente);
    await esci();
    expect(sessioneCorrente()).toBeNull();
  });

  it('senza errore non tocca localStorage né la pagina', async () => {
    signOut.mockResolvedValue({ error: null });
    const { esci } = await import('./auth');
    await esci();
    expect(removeItem).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  describe('bozze dei controlli', () => {
    let dati: Map<string, string>;
    const sessioneDi = (id: string) => ({ access_token: 't', user: { id } });

    beforeEach(() => {
      dati = new Map([
        ['tc-bozza-controllo:u1:v1', '{}'],
        ['tc-bozza-controllo:u1:v2', '{}'],
        ['tc-bozza-controllo:u2:v1', '{}'],
        ['tc-altro', 'x'],
      ]);
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => dati.get(k) ?? null,
        removeItem: (k: string) => void dati.delete(k),
        key: (i: number) => [...dati.keys()][i] ?? null,
        get length() {
          return dati.size;
        },
      });
    });

    afterEach(() => vi.restoreAllMocks());

    it("toglie le bozze dell'utente, non quelle di un altro né le altre chiavi", async () => {
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      signOut.mockResolvedValue({ error: null });
      const { esci, inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      await esci();
      expect([...dati.keys()].sort()).toEqual(['tc-altro', 'tc-bozza-controllo:u2:v1']);
    });

    it('le toglie anche senza rete', async () => {
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      signOut.mockResolvedValue({ error: new Error('Failed to fetch') });
      const { esci, inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      await esci();
      expect([...dati.keys()].sort()).toEqual(['tc-altro', 'tc-bozza-controllo:u2:v1']);
    });

    it('senza sessione non tocca nulla', async () => {
      getSession.mockResolvedValue({ data: { session: null } });
      signOut.mockResolvedValue({ error: null });
      const { esci, inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      await esci();
      expect(dati.size).toBe(4);
    });

    it('con localStorage che lancia esce lo stesso', async () => {
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      signOut.mockResolvedValue({ error: null });
      vi.stubGlobal('localStorage', {
        get length(): number {
          throw new Error('negato');
        },
        removeItem: () => {
          throw new Error('negato');
        },
      });
      const { esci, inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      await expect(esci()).resolves.toBeUndefined();
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
  });

  describe('bozze tolte alla fine della sessione', () => {
    type Callback = (evento: string, nuova: unknown) => void;
    let dati: Map<string, string>;
    let callback: Callback;
    const sessioneDi = (id: string) => ({ access_token: 't', user: { id } });

    beforeEach(() => {
      dati = new Map([
        ['tc-bozza-controllo:u1:v1', '{}'],
        ['tc-bozza-controllo:u1:v2', '{}'],
        ['tc-bozza-controllo:u10:v1', '{}'],
        ['tc-altro', 'x'],
      ]);
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => dati.get(k) ?? null,
        removeItem: (k: string) => void dati.delete(k),
        key: (i: number) => [...dati.keys()][i] ?? null,
        get length() {
          return dati.size;
        },
      });
      vi.doMock('./supabase', async (originale) => ({
        ...(await originale<typeof Supabase>()),
        getSupabase: () => ({
          auth: {
            signOut,
            getSession,
            onAuthStateChange: vi.fn((cb: Callback) => {
              callback = cb;
            }),
          },
        }),
      }));
      vi.resetModules();
    });

    afterEach(() => vi.useRealTimers());

    it("SIGNED_OUT toglie le bozze dell'utente che c'era, non quelle di u10 né le altre chiavi", async () => {
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      const { inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      callback('SIGNED_OUT', null);
      expect([...dati.keys()].sort()).toEqual(['tc-altro', 'tc-bozza-controllo:u10:v1']);
    });

    it('TOKEN_REFRESHED non toglie nulla', async () => {
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      const { inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      callback('TOKEN_REFRESHED', sessioneDi('u1'));
      expect(dati.size).toBe(4);
    });

    it('SIGNED_OUT senza sessione precedente non toglie nulla e non lancia', async () => {
      getSession.mockResolvedValue({ data: { session: null } });
      const { inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      expect(() => callback('SIGNED_OUT', null)).not.toThrow();
      expect(dati.size).toBe(4);
    });

    it('con localStorage che lancia il callback non lancia e avvisa lo stesso', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      getSession.mockResolvedValue({ data: { session: sessioneDi('u1') } });
      vi.stubGlobal('localStorage', {
        get length(): number {
          throw new Error('negato');
        },
        removeItem: () => {
          throw new Error('negato');
        },
      });
      const suCambio = vi.fn();
      const { inizializzaAuth, sessioneCorrente } = await import('./auth');
      await inizializzaAuth(suCambio);
      expect(() => callback('SIGNED_OUT', null)).not.toThrow();
      vi.runAllTimers();
      expect(suCambio).toHaveBeenCalledTimes(1);
      expect(suCambio).toHaveBeenCalledWith('SIGNED_OUT');
      expect(sessioneCorrente()).toBeNull();
    });
  });
});

describe('registrazione, recupero e cambio password', () => {
  const signUp = vi.fn();
  const resetPasswordForEmail = vi.fn();
  const updateUser = vi.fn();
  const signInWithPassword = vi.fn();
  const getSession = vi.fn();
  const registrazione = {
    nome: 'Mario',
    cognome: 'Rossi',
    email: 'a@b.it',
    password: 'Password123',
    accetto: true as const,
  };

  beforeEach(() => {
    for (const finto of [
      signUp,
      resetPasswordForEmail,
      updateUser,
      signInWithPassword,
      getSession,
    ]) {
      finto.mockReset();
    }
    vi.stubGlobal('location', { origin: 'https://app.test', search: '' });
    vi.doMock('./supabase', async (originale) => ({
      ...(await originale<typeof Supabase>()),
      getSupabase: () => ({
        auth: {
          signUp,
          resetPasswordForEmail,
          updateUser,
          signInWithPassword,
          getSession,
          onAuthStateChange: vi.fn(),
        },
      }),
    }));
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('./supabase');
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  describe('registrati', () => {
    it('manda a signUp email, password, metadati e redirect alla home', async () => {
      signUp.mockResolvedValue({ data: { session: null }, error: null });
      const { registrati } = await import('./auth');
      await registrati(registrazione);
      expect(signUp).toHaveBeenCalledTimes(1);
      expect(signUp).toHaveBeenCalledWith({
        email: 'a@b.it',
        password: 'Password123',
        options: {
          data: { nome: 'Mario', cognome: 'Rossi', termini_versione: VERSIONE_TERMINI },
          emailRedirectTo: 'https://app.test/',
        },
      });
    });

    it('con ?dopo= interno il link di conferma riporta a quella pagina', async () => {
      vi.stubGlobal('location', { origin: 'https://app.test', search: '?dopo=/invito?codice=x' });
      signUp.mockResolvedValue({ data: { session: null }, error: null });
      const { registrati } = await import('./auth');
      await registrati(registrazione);
      expect(signUp).toHaveBeenCalledWith({
        email: 'a@b.it',
        password: 'Password123',
        options: {
          data: { nome: 'Mario', cognome: 'Rossi', termini_versione: VERSIONE_TERMINI },
          emailRedirectTo: 'https://app.test/invito?codice=x',
        },
      });
    });

    it('con ?dopo= verso un altro sito non fa il redirect aperto', async () => {
      vi.stubGlobal('location', { origin: 'https://app.test', search: '?dopo=//altro.sito' });
      signUp.mockResolvedValue({ data: { session: null }, error: null });
      const { registrati } = await import('./auth');
      await registrati(registrazione);
      expect(signUp).toHaveBeenCalledWith({
        email: 'a@b.it',
        password: 'Password123',
        options: {
          data: { nome: 'Mario', cognome: 'Rossi', termini_versione: VERSIONE_TERMINI },
          emailRedirectTo: 'https://app.test/',
        },
      });
    });

    it('con la sessione già presente restituisce true', async () => {
      signUp.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
      const { registrati } = await import('./auth');
      await expect(registrati(registrazione)).resolves.toBe(true);
    });

    it('senza sessione (email da confermare) restituisce false', async () => {
      signUp.mockResolvedValue({ data: { session: null }, error: null });
      const { registrati } = await import('./auth');
      await expect(registrati(registrazione)).resolves.toBe(false);
    });

    it("rilancia l'errore di Supabase", async () => {
      const errore = new AuthApiError('User already registered', 422, 'user_already_exists');
      signUp.mockResolvedValue({ data: { session: null }, error: errore });
      const { registrati } = await import('./auth');
      await expect(registrati(registrazione)).rejects.toBe(errore);
    });
  });

  describe('recupero e nuova password', () => {
    it('inviaRecuperoPassword manda il link verso /nuova-password', async () => {
      resetPasswordForEmail.mockResolvedValue({ error: null });
      const { inviaRecuperoPassword } = await import('./auth');
      await inviaRecuperoPassword({ email: 'a@b.it' });
      expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
      expect(resetPasswordForEmail).toHaveBeenCalledWith('a@b.it', {
        redirectTo: 'https://app.test/nuova-password',
      });
    });

    it("inviaRecuperoPassword rilancia l'errore", async () => {
      const errore = new AuthApiError('Rate limit', 429, 'over_email_send_rate_limit');
      resetPasswordForEmail.mockResolvedValue({ error: errore });
      const { inviaRecuperoPassword } = await import('./auth');
      await expect(inviaRecuperoPassword({ email: 'a@b.it' })).rejects.toBe(errore);
    });

    it('impostaNuovaPassword aggiorna la password', async () => {
      updateUser.mockResolvedValue({ error: null });
      const { impostaNuovaPassword } = await import('./auth');
      await impostaNuovaPassword({ password: 'Nuova12345' });
      expect(updateUser).toHaveBeenCalledTimes(1);
      expect(updateUser).toHaveBeenCalledWith({ password: 'Nuova12345' });
    });

    it("impostaNuovaPassword rilancia l'errore", async () => {
      const errore = new AuthApiError('Same password', 422, 'same_password');
      updateUser.mockResolvedValue({ error: errore });
      const { impostaNuovaPassword } = await import('./auth');
      await expect(impostaNuovaPassword({ password: 'Nuova12345' })).rejects.toBe(errore);
    });
  });

  describe('cambiaPassword', () => {
    const cambio = { attuale: 'Vecchia12345', password: 'Nuova12345' };

    async function conSessione() {
      getSession.mockResolvedValue({ data: { session: { user: { email: 'a@b.it' } } } });
      const modulo = await import('./auth');
      await modulo.inizializzaAuth(() => {});
      return modulo;
    }

    it('senza sessione lancia e non chiama Supabase', async () => {
      getSession.mockResolvedValue({ data: { session: null } });
      const { cambiaPassword, inizializzaAuth } = await import('./auth');
      await inizializzaAuth(() => {});
      await expect(cambiaPassword(cambio)).rejects.toThrow(new Error('Nessun utente autenticato'));
      expect(signInWithPassword).not.toHaveBeenCalled();
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('verifica la password attuale e solo dopo imposta la nuova', async () => {
      signInWithPassword.mockResolvedValue({ error: null });
      updateUser.mockResolvedValue({ error: null });
      const { cambiaPassword } = await conSessione();
      await cambiaPassword(cambio);
      expect(signInWithPassword).toHaveBeenCalledTimes(1);
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: 'a@b.it',
        password: 'Vecchia12345',
      });
      expect(updateUser).toHaveBeenCalledTimes(1);
      expect(updateUser).toHaveBeenCalledWith({ password: 'Nuova12345' });
      expect(signInWithPassword.mock.invocationCallOrder[0]).toBeLessThan(
        updateUser.mock.invocationCallOrder[0]!,
      );
    });

    it('con la password attuale sbagliata dà password_attuale_errata e non cambia nulla', async () => {
      signInWithPassword.mockResolvedValue({
        error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
      });
      const { cambiaPassword, messaggioErrore } = await conSessione();
      const errore = await cambiaPassword(cambio).catch((e: unknown) => e);
      expect(errore).toMatchObject({ code: 'password_attuale_errata' });
      expect(messaggioErrore(errore)).toBe('La password attuale non è corretta.');
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('un altro errore della verifica viene rilanciato identico', async () => {
      const errore = new AuthApiError('Rate limit', 429, 'over_request_rate_limit');
      signInWithPassword.mockResolvedValue({ error: errore });
      const { cambiaPassword } = await conSessione();
      await expect(cambiaPassword(cambio)).rejects.toBe(errore);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it("rilancia l'errore di updateUser dopo la verifica", async () => {
      const errore = new AuthApiError('Same password', 422, 'same_password');
      signInWithPassword.mockResolvedValue({ error: null });
      updateUser.mockResolvedValue({ error: errore });
      const { cambiaPassword } = await conSessione();
      await expect(cambiaPassword(cambio)).rejects.toBe(errore);
    });
  });
});
