import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attivaOfficina,
  caricaCommentiAdmin,
  caricaOfficineAdmin,
  contaOfficineInAttesa,
  ERRORI_RIFIUTO,
  formattaDataOra,
  leggiAbbonamentoEmbed,
  leggiVersioneDatabase,
  nomeAutore,
  ordinaOfficineAdmin,
  rifiutaAffiliazione,
  sospendiOfficina,
  statoDatabase,
} from './admin';
import { ErroreModulo } from './errori';

const rpc = vi.fn();
const from = vi.fn();
vi.mock('./supabase', () => ({ getSupabase: () => ({ rpc, from }) }));

type S = 'IN_ATTESA' | 'ATTIVA' | 'SOSPESA';
const o = (id: string, stato: S, created_at: string) => ({
  id,
  stato_affiliazione: stato,
  created_at,
});

describe('ordinaOfficineAdmin', () => {
  it('mette prima le in attesa, poi le altre dalla più recente', () => {
    const r = ordinaOfficineAdmin([
      o('a', 'ATTIVA', '2026-10-05T10:00:00Z'),
      o('b', 'IN_ATTESA', '2026-10-01T10:00:00Z'),
      o('c', 'SOSPESA', '2026-10-09T10:00:00Z'),
      o('d', 'IN_ATTESA', '2026-10-03T10:00:00Z'),
    ]);
    expect(r.map((x) => x.id)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('non modifica l’elenco ricevuto e accetta l’elenco vuoto', () => {
    const entrata = [o('a', 'ATTIVA', '2026-10-05T10:00:00Z'), o('b', 'IN_ATTESA', '2026-10-01')];
    ordinaOfficineAdmin(entrata);
    expect(entrata.map((x) => x.id)).toEqual(['a', 'b']);
    expect(ordinaOfficineAdmin([])).toEqual([]);
  });
});

describe('nomeAutore', () => {
  it('unisce nome e cognome e dà vuoto se il profilo manca', () => {
    expect(nomeAutore({ nome: 'Anna', cognome: 'Rossi' })).toBe('Anna Rossi');
    expect(nomeAutore({ nome: 'Anna', cognome: '' })).toBe('Anna');
    expect(nomeAutore(null)).toBe('');
    expect(nomeAutore(undefined)).toBe('');
  });
});

describe('formattaDataOra', () => {
  it('usa il fuso di Roma (ora legale e solare)', () => {
    // Il separatore tra data e ora dipende dalla versione di ICU: si controllano le parti
    expect(formattaDataOra('2026-07-01T10:05:00Z')).toMatch(/^1 luglio 2026.*12:05$/);
    expect(formattaDataOra('2026-12-01T10:05:00Z')).toMatch(/^1 dicembre 2026.*11:05$/);
  });
});

describe('leggiAbbonamentoEmbed', () => {
  it('legge l’oggetto, l’array e il valore assente', () => {
    const a = { piano: 'ANNUALE', stato: 'PROVA' } as const;
    const atteso = { piano: 'ANNUALE', statoAbbonamento: 'PROVA' };
    expect(leggiAbbonamentoEmbed(a)).toEqual(atteso);
    expect(leggiAbbonamentoEmbed([a])).toEqual(atteso);
    expect(leggiAbbonamentoEmbed([])).toEqual({ piano: null, statoAbbonamento: null });
    expect(leggiAbbonamentoEmbed(null)).toEqual({ piano: null, statoAbbonamento: null });
  });
});

describe('rifiutaAffiliazione', () => {
  const messaggi: Record<string, string> = {
    OFFICINA_NON_TROVATA: 'Officina non trovata: ricarica la pagina e riprova.',
    OFFICINA_NON_IN_ATTESA: 'Questa officina non è più in attesa: ricarica la pagina.',
    MOTIVO_TROPPO_LUNGO: 'Il motivo è troppo lungo (al massimo 300 caratteri).',
  };

  it('la mappa ha esattamente le chiavi della funzione SQL', () => {
    expect(ERRORI_RIFIUTO).toEqual(messaggi);
  });

  it('chiama la funzione solo con l’id e non dà errori se va a buon fine', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await expect(rifiutaAffiliazione('abc')).resolves.toBeUndefined();
    expect(rpc).toHaveBeenLastCalledWith('rifiuta_affiliazione', { p_officina_id: 'abc' });
  });

  it('manda il motivo senza spazi ai bordi', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await rifiutaAffiliazione('abc', '  Partita IVA non valida \n');
    expect(rpc).toHaveBeenLastCalledWith('rifiuta_affiliazione', {
      p_officina_id: 'abc',
      p_motivo: 'Partita IVA non valida',
    });
  });

  it('un motivo di soli spazi non viene mandato', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await rifiutaAffiliazione('abc', '   ');
    expect(rpc).toHaveBeenLastCalledWith('rifiuta_affiliazione', { p_officina_id: 'abc' });
  });

  it('motivo "  spam  " → p_motivo "spam"', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await rifiutaAffiliazione('abc', '  spam  ');
    expect(rpc).toHaveBeenLastCalledWith('rifiuta_affiliazione', {
      p_officina_id: 'abc',
      p_motivo: 'spam',
    });
  });

  it('motivo vuoto o assente → nessuna chiave p_motivo', async () => {
    for (const motivo of ['', undefined]) {
      rpc.mockResolvedValueOnce({ error: null });
      await rifiutaAffiliazione('abc', motivo);
      const args = rpc.mock.lastCall?.[1] as Record<string, unknown>;
      expect(Object.keys(args)).toEqual(['p_officina_id']);
    }
  });

  for (const [chiave, messaggio] of Object.entries(messaggi)) {
    it(`${chiave} → ErroreModulo con message e codice`, async () => {
      rpc.mockResolvedValueOnce({ error: { message: chiave, code: 'P0001' } });
      const e = await rifiutaAffiliazione('abc').catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErroreModulo);
      expect((e as ErroreModulo).message).toBe(messaggio);
      expect((e as ErroreModulo).codice).toBe(chiave);
    });
  }

  it('42501 → ErroreModulo con codice 42501', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'permission denied', code: '42501' } });
    const e = await rifiutaAffiliazione('abc').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe("Solo l'amministratore può farlo.");
    expect((e as ErroreModulo).codice).toBe('42501');
  });

  for (const [chiave, messaggio] of Object.entries(messaggi)) {
    it(`${chiave} → messaggio esatto e chiave nell’errore`, async () => {
      rpc.mockResolvedValueOnce({ error: { message: chiave } });
      await expect(rifiutaAffiliazione('abc')).rejects.toMatchObject({ message: messaggio });
    });
  }

  it('42501 → solo l’amministratore', async () => {
    rpc.mockResolvedValueOnce({ error: { code: '42501', message: 'Accesso riservato' } });
    await expect(rifiutaAffiliazione('abc')).rejects.toMatchObject({
      message: "Solo l'amministratore può farlo.",
    });
  });

  it('una chiave sconosciuta (anche "toString") viene rilanciata com’è', async () => {
    const errore = { message: 'ALTRO' };
    rpc.mockResolvedValueOnce({ error: errore });
    await expect(rifiutaAffiliazione('abc')).rejects.toBe(errore);
    const strano = { message: 'toString' };
    rpc.mockResolvedValueOnce({ error: strano });
    await expect(rifiutaAffiliazione('abc')).rejects.toBe(strano);
  });
});

describe('statoDatabase', () => {
  it('confronta la migrazione attesa con quella del database', () => {
    expect(statoDatabase('20261108000200', '20261108000200')).toBe('AGGIORNATO');
    expect(statoDatabase('20261108000200', '20261107000100')).toBe('INDIETRO');
    expect(statoDatabase('20261108000200', '20261109000000')).toBe('AVANTI');
  });

  it('funzione assente (null) = indietro; attesa vuota = sconosciuto', () => {
    expect(statoDatabase('20261108000200', null)).toBe('INDIETRO');
    expect(statoDatabase('', '20261108000200')).toBe('SCONOSCIUTO');
    expect(statoDatabase('', null)).toBe('SCONOSCIUTO');
  });

  it('usa solo i primi 14 caratteri della versione presente', () => {
    expect(statoDatabase('20261108000200', '20261108000200_extra')).toBe('AGGIORNATO');
  });
});

describe('leggiVersioneDatabase', () => {
  it('restituisce la versione', async () => {
    rpc.mockResolvedValueOnce({ data: '20261108000200', error: null });
    expect(await leggiVersioneDatabase()).toBe('20261108000200');
    expect(rpc).toHaveBeenLastCalledWith('versione_database');
  });

  it('funzione assente (PGRST202 o 42883) = null', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'x' } });
    expect(await leggiVersioneDatabase()).toBeNull();
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42883', message: 'x' } });
    expect(await leggiVersioneDatabase()).toBeNull();
  });

  it('gli altri errori vengono rilanciati', async () => {
    const errore = { code: '42501', message: 'negato' };
    rpc.mockResolvedValueOnce({ data: null, error: errore });
    await expect(leggiVersioneDatabase()).rejects.toBe(errore);
  });
});

/** Catena finta di PostgREST: registra gli argomenti, ritorna se stessa ed è attendibile (thenable). */
function catena(risposta: unknown) {
  const c = {
    select: vi.fn(() => c),
    eq: vi.fn(() => c),
    order: vi.fn(() => c),
    range: vi.fn(() => c),
    then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
      Promise.resolve(risposta).then(ok, ko),
  };
  return c;
}

describe.each([
  ['attivaOfficina', attivaOfficina, 'attiva_officina'],
  ['sospendiOfficina', sospendiOfficina, 'sospendi_officina'],
] as const)('%s', (_nome, funzione, rpcNome) => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it('chiama la funzione SQL con l’id e basta', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await expect(funzione('o1')).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(rpcNome, { p_officina_id: 'o1' });
  });

  it('42501 → solo l’amministratore', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'permission denied', code: '42501' } });
    const e = await funzione('o1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe("Solo l'amministratore può farlo.");
    expect((e as ErroreModulo).codice).toBe('42501');
  });

  it('OFFICINA_NON_TROVATA → testo esatto', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'OFFICINA_NON_TROVATA', code: 'P0001' } });
    const e = await funzione('o1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe('Officina non trovata: ricarica la pagina e riprova.');
    expect((e as ErroreModulo).codice).toBe('OFFICINA_NON_TROVATA');
  });

  it('un errore diverso passa invariato', async () => {
    const e = { message: 'boom', code: 'XX000' };
    rpc.mockResolvedValueOnce({ error: e });
    await expect(funzione('o1')).rejects.toBe(e);
  });
});

describe('sospendiOfficina con motivo', () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it('il motivo ripulito va in p_motivo', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await expect(sospendiOfficina('o1', '  Chiusa  ')).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('sospendi_officina', {
      p_officina_id: 'o1',
      p_motivo: 'Chiusa',
    });
  });

  it('un motivo di soli spazi non manda p_motivo', async () => {
    rpc.mockResolvedValueOnce({ error: null });
    await sospendiOfficina('o1', '   ');
    expect(rpc).toHaveBeenCalledWith('sospendi_officina', { p_officina_id: 'o1' });
  });

  it('MOTIVO_TROPPO_LUNGO → testo e codice esatti', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'MOTIVO_TROPPO_LUNGO', code: 'P0001' } });
    const e = await sospendiOfficina('o1', 'x'.repeat(301)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreModulo);
    expect((e as ErroreModulo).message).toBe(
      'Il motivo è troppo lungo (al massimo 300 caratteri).',
    );
    expect((e as ErroreModulo).codice).toBe('MOTIVO_TROPPO_LUNGO');
  });
});

describe('contaOfficineInAttesa', () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it('count → numero, con la query leggera sulle IN_ATTESA', async () => {
    const c = catena({ count: 4, error: null });
    from.mockReturnValueOnce(c);
    await expect(contaOfficineInAttesa()).resolves.toBe(4);
    expect(from).toHaveBeenCalledWith('officine');
    expect(c.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(c.eq).toHaveBeenCalledWith('stato_affiliazione', 'IN_ATTESA');
  });

  it('count null → 0', async () => {
    from.mockReturnValueOnce(catena({ count: null, error: null }));
    await expect(contaOfficineInAttesa()).resolves.toBe(0);
  });

  it('errore → rilanciato invariato', async () => {
    const e = { message: 'boom', code: 'XX000' };
    from.mockReturnValueOnce(catena({ count: null, error: e }));
    await expect(contaOfficineInAttesa()).rejects.toBe(e);
  });
});

describe('caricaOfficineAdmin', () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  const riga = (id: string, stato: S, created_at: string, extra: Record<string, unknown> = {}) => ({
    id,
    ragione_sociale: `Officina ${id}`,
    partita_iva: '12345678901',
    citta: 'Roma',
    email: null,
    created_at,
    stato_affiliazione: stato,
    officina_utenti: [],
    abbonamenti: null,
    ...extra,
  });

  it('legge da officine, ordina prima del range, poi ordina con le IN_ATTESA prima', async () => {
    const c = catena({
      data: [
        riga('a', 'ATTIVA', '2026-10-05T10:00:00Z'),
        riga('b', 'SOSPESA', '2026-10-09T10:00:00Z'),
        riga('c', 'IN_ATTESA', '2026-10-01T10:00:00Z'),
      ],
      error: null,
    });
    from.mockReturnValueOnce(c);
    const r = await caricaOfficineAdmin();
    expect(r.map((x) => x.id)).toEqual(['c', 'b', 'a']);
    expect(from).toHaveBeenCalledWith('officine');
    expect(c.order).toHaveBeenNthCalledWith(1, 'created_at', { ascending: false });
    expect(c.order).toHaveBeenNthCalledWith(2, 'id');
    expect(c.range).toHaveBeenCalledWith(0, 999);
    expect(c.order.mock.invocationCallOrder[1]!).toBeLessThan(c.range.mock.invocationCallOrder[0]!);
  });

  it('il titolare è quello della riga TITOLARE, non dell’OPERATORE', async () => {
    from.mockReturnValueOnce(
      catena({
        data: [
          riga('a', 'ATTIVA', '2026-10-05T10:00:00Z', {
            officina_utenti: [
              { ruolo: 'OPERATORE', profiles: { nome: 'Op', cognome: 'Uno' } },
              { ruolo: 'TITOLARE', profiles: { nome: 'Ti', cognome: 'Due' } },
            ],
          }),
        ],
        error: null,
      }),
    );
    const r = await caricaOfficineAdmin();
    expect(r[0]!.titolare).toBe('Ti Due');
  });

  it('senza titolare (o senza profilo leggibile) → stringa vuota', async () => {
    from.mockReturnValueOnce(
      catena({
        data: [
          riga('a', 'ATTIVA', '2026-10-05T10:00:00Z', {
            officina_utenti: [{ ruolo: 'OPERATORE', profiles: { nome: 'Op', cognome: 'Uno' } }],
          }),
          riga('b', 'ATTIVA', '2026-10-04T10:00:00Z', {
            officina_utenti: [{ ruolo: 'TITOLARE', profiles: null }],
          }),
        ],
        error: null,
      }),
    );
    const r = await caricaOfficineAdmin();
    expect(r.map((x) => x.titolare)).toEqual(['', '']);
  });

  it('piano e stato vengono dall’embed; embed e utenti non restano nel risultato', async () => {
    from.mockReturnValueOnce(
      catena({
        data: [
          riga('a', 'ATTIVA', '2026-10-05T10:00:00Z', {
            abbonamenti: { piano: 'ANNUALE', stato: 'ATTIVO' },
          }),
          riga('b', 'ATTIVA', '2026-10-04T10:00:00Z', { abbonamenti: null }),
        ],
        error: null,
      }),
    );
    const r = await caricaOfficineAdmin();
    expect(r[0]).toMatchObject({ id: 'a', piano: 'ANNUALE', statoAbbonamento: 'ATTIVO' });
    expect(r[1]).toMatchObject({ id: 'b', piano: null, statoAbbonamento: null });
    for (const x of r) {
      expect(x).not.toHaveProperty('officina_utenti');
      expect(x).not.toHaveProperty('abbonamenti');
    }
  });

  it('un errore di lettura viene rilanciato invariato', async () => {
    const e = { message: 'boom', code: 'XX000' };
    from.mockReturnValueOnce(catena({ data: null, error: e }));
    await expect(caricaOfficineAdmin()).rejects.toBe(e);
  });
});

describe('caricaCommentiAdmin', () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it('legge da commenti (order prima di range) e prepara i campi', async () => {
    const c = catena({
      data: [
        {
          id: 'c1',
          testo: 'Ciao',
          percorso: null,
          created_at: '2026-10-05T10:00:00Z',
          autore_id: 'u1',
          profiles: { nome: 'Mario', cognome: 'Rossi' },
        },
        {
          id: 'c2',
          testo: 'Bug',
          percorso: '/home',
          created_at: '2026-10-04T10:00:00Z',
          autore_id: 'u2',
          profiles: null,
        },
      ],
      error: null,
    });
    from.mockReturnValueOnce(c);
    const r = await caricaCommentiAdmin();
    expect(r).toEqual([
      {
        id: 'c1',
        testo: 'Ciao',
        percorso: '',
        created_at: '2026-10-05T10:00:00Z',
        autore: 'Mario Rossi',
      },
      {
        id: 'c2',
        testo: 'Bug',
        percorso: '/home',
        created_at: '2026-10-04T10:00:00Z',
        autore: '',
      },
    ]);
    expect(from).toHaveBeenCalledWith('commenti');
    expect(c.order).toHaveBeenNthCalledWith(1, 'created_at', { ascending: false });
    expect(c.order).toHaveBeenNthCalledWith(2, 'id');
    expect(c.range).toHaveBeenCalledWith(0, 999);
    expect(c.order.mock.invocationCallOrder[1]!).toBeLessThan(c.range.mock.invocationCallOrder[0]!);
  });

  it('un errore di lettura viene rilanciato invariato', async () => {
    const e = { message: 'boom', code: 'XX000' };
    from.mockReturnValueOnce(catena({ data: null, error: e }));
    await expect(caricaCommentiAdmin()).rejects.toBe(e);
  });
});
