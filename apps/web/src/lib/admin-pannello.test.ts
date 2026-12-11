import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ERRORI_PANNELLO,
  bloccaUtente,
  cambiaRuolo,
  caricaRegistro,
  cercaUtenti,
  confermaEmail,
  correggiProfilo,
  descriviVoce,
  dettagliVoce,
  disconnettiUtente,
  inviaReimpostaPassword,
  leggiRiepilogo,
  normalizzaCodice,
  traduciErrorePannello,
  verificaCodice2fa,
} from './admin-pannello';
import { ErroreModulo } from './errori';

const rpc = vi.fn();
const from = vi.fn();
const challengeAndVerify = vi.fn();
const resetPasswordForEmail = vi.fn();
vi.mock('./supabase', () => ({
  getSupabase: () => ({
    rpc,
    from,
    auth: { mfa: { challengeAndVerify }, resetPasswordForEmail },
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function prendi(f: () => unknown): unknown {
  try {
    f();
  } catch (e) {
    return e;
  }
  throw new Error('non ha lanciato');
}

describe('normalizzaCodice', () => {
  it('accetta 6 cifre, anche con spazi', () => {
    expect(normalizzaCodice('123456')).toBe('123456');
    expect(normalizzaCodice(' 123 456 ')).toBe('123456');
  });
  it('rifiuta il resto', () => {
    expect(normalizzaCodice('12345')).toBeNull();
    expect(normalizzaCodice('12345a')).toBeNull();
    expect(normalizzaCodice('1234567')).toBeNull();
  });
});

describe('verificaCodice2fa', () => {
  it('non chiama Supabase con un codice malformato', async () => {
    await expect(verificaCodice2fa('f', 'abc')).rejects.toThrow('6 cifre');
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });
  it('codice sbagliato: messaggio chiaro', async () => {
    challengeAndVerify.mockResolvedValueOnce({ error: { message: 'Invalid TOTP code' } });
    await expect(verificaCodice2fa('f', '000000')).rejects.toThrow('Codice non valido');
  });
});

describe('leggiRiepilogo', () => {
  it('voci mancanti o non numeriche valgono 0', () => {
    const r = leggiRiepilogo({ utenti: 12, officine_attive: '3', controlli: 'x' });
    expect(r.utenti).toBe(12);
    expect(r.officine_attive).toBe(3);
    expect(r.controlli).toBe(0);
    expect(r.veicoli).toBe(0);
  });
  it('json non oggetto: tutto 0', () => {
    expect(leggiRiepilogo(null).utenti).toBe(0);
    expect(leggiRiepilogo([1, 2]).utenti).toBe(0);
  });
});

describe('leggiRiepilogo, abbonamenti', () => {
  it('tiene i decimali del ricavo mensile', () => {
    const r = leggiRiepilogo({ abbonamenti_attivi: 3, prove_in_corso: 2, ricavo_mensile: 175.5 });
    expect(r.ricavo_mensile).toBe(175.5);
    expect(r.abbonamenti_attivi).toBe(3);
    expect(r.prove_in_corso).toBe(2);
  });

  it('vale 0 se le voci mancano', () => {
    const r = leggiRiepilogo({ utenti: 1 });
    expect(r.ricavo_mensile).toBe(0);
    expect(r.abbonamenti_attivi).toBe(0);
    expect(r.prove_in_corso).toBe(0);
  });
});

describe('registro', () => {
  it('descrive le voci', () => {
    expect(descriviVoce({ azione: 'update', tabella: 'officine' })).toBe('Modifica · officina');
    expect(descriviVoce({ azione: 'blocca', tabella: 'auth.users' })).toBe('Account bloccato');
    expect(descriviVoce({ azione: 'nuova', tabella: 'x' })).toBe('nuova · x');
    expect(descriviVoce({ azione: 'elimina_errori_app', tabella: 'errori_app' })).toBe(
      "Errori dell'app eliminati · errori dell'app",
    );
    expect(descriviVoce({ azione: 'constructor', tabella: 'toString' })).toBe(
      'constructor · toString',
    );
  });
  it('modifiche come vecchio → nuovo', () => {
    expect(
      dettagliVoce({ azione: 'update', dettagli: { stato_affiliazione: ['IN_ATTESA', 'ATTIVA'] } }),
    ).toEqual(['stato_affiliazione: IN_ATTESA → ATTIVA']);
    expect(dettagliVoce({ azione: 'update', dettagli: { telefono: ['+39 1', null] } })).toEqual([
      'telefono: +39 1 → —',
    ]);
  });
  it('eliminazione senza le date', () => {
    expect(
      dettagliVoce({ azione: 'delete', dettagli: { ragione_sociale: 'X', created_at: 'oggi' } }),
    ).toEqual(['ragione_sociale: X']);
  });
});

describe('errori delle funzioni admin', () => {
  it('traduce le chiavi note e il 42501', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'NON_SI_BLOCCA_UN_ADMIN', code: 'P0001' } });
    await expect(bloccaUtente('a', true)).rejects.toThrow('non si può bloccare');
    rpc.mockResolvedValueOnce({ error: { message: 'permission denied', code: '42501' } });
    await expect(bloccaUtente('a', true)).rejects.toThrow('verifica in due passaggi');
  });
});

describe('traduciErrorePannello', () => {
  it('23514: dato non valido, come lo manda PostgREST', () => {
    const preso = prendi(() =>
      traduciErrorePannello({
        message:
          'new row for relation "profiles" violates check constraint "profiles_telefono_check"',
        code: '23514',
      }),
    );
    expect(preso).toBeInstanceOf(ErroreModulo);
    expect((preso as ErroreModulo).message).toBe(
      'Dato non valido (es. telefono: solo cifre e spazi, 6–20).',
    );
    expect((preso as ErroreModulo).codice).toBe('23514');
  });

  it.each(Object.entries(ERRORI_PANNELLO))('chiave %s: testo e codice', (chiave, testo) => {
    const preso = prendi(() => traduciErrorePannello({ message: chiave, code: 'P0001' }));
    expect(preso).toBeInstanceOf(ErroreModulo);
    expect((preso as ErroreModulo).message).toBe(testo);
    expect((preso as ErroreModulo).codice).toBe(chiave);
    expect((preso as ErroreModulo).campo).toBeUndefined();
  });

  it('messaggio che è una proprietà di Object ("toString"): passa invariato', () => {
    const errore = { message: 'toString' };
    expect(prendi(() => traduciErrorePannello(errore))).toBe(errore);
  });

  it('errore sconosciuto: passa invariato', () => {
    const errore = { message: 'qualcosa di strano', code: 'XX000' };
    expect(prendi(() => traduciErrorePannello(errore))).toBe(errore);
  });
});

describe('cercaUtenti', () => {
  it('toglie gli spazi e chiama admin_cerca_utenti', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    await cercaUtenti('  mario  ');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_cerca_utenti', { p_testo: 'mario' });
  });

  it('taglia il testo a 100 caratteri', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    await cercaUtenti('a'.repeat(150));
    expect(rpc).toHaveBeenCalledWith('admin_cerca_utenti', { p_testo: 'a'.repeat(100) });
  });

  it('data nullo: elenco vuoto', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(cercaUtenti('x')).resolves.toEqual([]);
  });

  it('errore della rpc: tradotto da traduciErrorePannello', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'TESTO_TROPPO_LUNGO', code: 'P0001', details: null, hint: null },
    });
    await expect(cercaUtenti('x')).rejects.toMatchObject({
      message: ERRORI_PANNELLO.TESTO_TROPPO_LUNGO,
      codice: 'TESTO_TROPPO_LUNGO',
    });
  });
});

describe('azioni sugli account', () => {
  it('correggiProfilo: admin_correggi_profilo con tutti i campi', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await correggiProfilo('u1', { nome: 'Mario', cognome: 'Rossi', telefono: '333 1234567' });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_correggi_profilo', {
      p_utente: 'u1',
      p_nome: 'Mario',
      p_cognome: 'Rossi',
      p_telefono: '333 1234567',
    });
  });

  it('cambiaRuolo: admin_cambia_ruolo', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await cambiaRuolo('u1', 'OFFICINA');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_cambia_ruolo', { p_utente: 'u1', p_ruolo: 'OFFICINA' });
  });

  it('confermaEmail: admin_conferma_email', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await confermaEmail('u1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_conferma_email', { p_utente: 'u1' });
  });

  it('disconnettiUtente: admin_disconnetti_utente', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await disconnettiUtente('u1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_disconnetti_utente', { p_utente: 'u1' });
  });
});

describe('inviaReimpostaPassword', () => {
  it('manda l’email con il ritorno su /nuova-password', async () => {
    vi.stubGlobal('location', { origin: 'https://esempio.test' });
    resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null });
    await expect(inviaReimpostaPassword('a@b.it')).resolves.toBeUndefined();
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
    expect(resetPasswordForEmail).toHaveBeenCalledWith('a@b.it', {
      redirectTo: 'https://esempio.test/nuova-password',
    });
  });

  it('errore: ErroreModulo con codice EMAIL', async () => {
    vi.stubGlobal('location', { origin: 'https://esempio.test' });
    resetPasswordForEmail.mockResolvedValueOnce({
      data: null,
      error: { message: 'rate limit', status: 429 },
    });
    const errore: unknown = await inviaReimpostaPassword('a@b.it').catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe('Email non inviata: riprova tra qualche minuto.');
    expect((errore as ErroreModulo).codice).toBe('EMAIL');
  });
});

describe('caricaRegistro', () => {
  function catena(data: unknown, error: unknown = null) {
    const limit = vi.fn().mockResolvedValue({ data, error });
    const order = vi.fn(() => ({ limit }));
    const select = vi.fn(() => ({ order }));
    from.mockReturnValueOnce({ select });
    return { select, order, limit };
  }

  it('legge admin_registro dal più recente, 200 righe', async () => {
    const c = catena([]);
    await caricaRegistro();
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('admin_registro');
    expect(c.select).toHaveBeenCalledWith(
      'id, created_at, azione, tabella, oggetto_id, dettagli, profiles(nome, cognome)',
    );
    expect(c.order).toHaveBeenCalledWith('id', { ascending: false });
    expect(c.limit).toHaveBeenCalledWith(200);
  });

  it('profiles nullo: admin vuoto e nessuna chiave profiles', async () => {
    const riga = { id: 2, created_at: 'ieri', azione: 'blocca', tabella: 'auth.users' };
    catena([{ ...riga, profiles: null }]);
    await expect(caricaRegistro()).resolves.toEqual([{ ...riga, admin: '' }]);
  });

  it('con nome e cognome: «Nome Cognome»', async () => {
    const riga = { id: 3, created_at: 'oggi', azione: 'update', tabella: 'officine' };
    catena([{ ...riga, profiles: { nome: 'Mario', cognome: 'Rossi' } }]);
    await expect(caricaRegistro()).resolves.toEqual([{ ...riga, admin: 'Mario Rossi' }]);
  });

  it('errore: tradotto da traduciErrorePannello', async () => {
    catena(null, { message: 'permission denied', code: '42501' });
    await expect(caricaRegistro()).rejects.toMatchObject({ codice: '42501' });
  });
});
