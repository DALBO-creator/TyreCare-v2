import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraFinto, chiamate, finto, from, rpc } from '../test/supabase-finto';
import { ErroreModulo } from './errori';
import {
  accettaInvito,
  annullaInvito,
  caricaInvitoInCorso,
  creaInvito,
  leggiInvito,
  linkInvito,
  mailtoInvito,
  testoInvito,
} from './inviti';

vi.mock('./supabase', async () => {
  const f = await import('../test/supabase-finto');
  return { getSupabase: () => ({ rpc: f.rpc, from: f.from }) };
});

beforeEach(() => {
  azzeraFinto();
});

afterEach(() => {
  vi.useRealTimers();
});

const dati = {
  officina: 'Gomme Rossi S.n.c.',
  nome: 'Franco',
  email: 'franco.gialli@esempio.it',
  link: 'https://tyre-care-v2.vercel.app/invito?codice=abc123',
  scadenza: '24 ottobre 2026',
};

describe('linkInvito', () => {
  it('mette il codice nella pagina /invito', () => {
    expect(linkInvito('abc123', 'https://tyre-care-v2.vercel.app')).toBe(dati.link);
  });
});

describe('testoInvito', () => {
  it("nomina l'officina, il link, l'email da usare e la scadenza", () => {
    const { oggetto, corpo } = testoInvito(dati);
    expect(oggetto).toBe('Gomme Rossi S.n.c. ti invita su TyreCare');
    expect(corpo).toMatch(/^Ciao Franco,/);
    expect(corpo).toContain(`\n${dati.link}\n`);
    expect(corpo).toContain('(franco.gialli@esempio.it)');
    expect(corpo).toContain('fino al 24 ottobre 2026');
  });

  it('senza nome usa un saluto generico', () => {
    expect(testoInvito({ ...dati, nome: '' }).corpo).toMatch(/^Buongiorno,/);
  });
});

describe('mailtoInvito', () => {
  it('codifica oggetto e testo con %20 e non con +', () => {
    const url = mailtoInvito(dati);
    expect(url).toMatch(/^mailto:franco\.gialli@esempio\.it\?subject=Gomme%20Rossi/);
    expect(url).not.toContain('+');
    expect(new URL(url).searchParams.get('body')).toContain(dati.link);
  });
});

const ERRORE_DB = { message: 'permission denied', code: '42501' };
const ERRORE_RETE = { message: 'Failed to fetch' };

describe('caricaInvitoInCorso', () => {
  it("filtra l'invito non usato, non annullato e non scaduto, il più recente", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:30:00.000Z'));
    const invito = { email: 'a@esempio.it', created_at: '2026-12-01', scade_il: '2026-12-15' };
    finto.risultato = { data: invito, error: null };

    expect(await caricaInvitoInCorso('c1')).toBe(invito);

    expect(from).toHaveBeenCalledWith('inviti_cliente');
    expect(chiamate).toEqual([
      ['select', 'email, created_at, scade_il'],
      ['eq', 'cliente_officina_id', 'c1'],
      ['is', 'usato_il', null],
      ['is', 'annullato_il', null],
      ['gt', 'scade_il', '2026-12-05T10:30:00.000Z'],
      ['order', 'created_at', { ascending: false }],
      ['limit', 1],
      ['maybeSingle'],
    ]);
  });

  it('senza invito restituisce null', async () => {
    finto.risultato = { data: null, error: null };
    expect(await caricaInvitoInCorso('c1')).toBeNull();
  });

  it("propaga l'errore del database", async () => {
    finto.risultato = { data: null, error: ERRORE_DB };
    await expect(caricaInvitoInCorso('c1')).rejects.toBe(ERRORE_DB);
  });
});

describe('creaInvito', () => {
  it('chiama crea_invito_cliente e restituisce il primo invito', async () => {
    const invito = { codice: 'cod1', scade_il: '2026-12-19' };
    rpc.mockResolvedValueOnce({ data: [invito], error: null, status: 200 });

    expect(await creaInvito('c1', 'a@esempio.it')).toBe(invito);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('crea_invito_cliente', {
      p_cliente_id: 'c1',
      p_email: 'a@esempio.it',
    });
  });

  it('EMAIL_NON_VALIDA diventa un ErroreModulo sul campo email', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'EMAIL_NON_VALIDA' }, status: 400 });
    const errore = await creaInvito('c1', 'x').catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(
      "Controlla l'email: sembra incompleta (es. nome@esempio.it)",
    );
    expect((errore as ErroreModulo).campo).toBe('email');
  });

  it('CLIENTE_GIA_COLLEGATO diventa un ErroreModulo senza campo', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'CLIENTE_GIA_COLLEGATO' },
      status: 400,
    });
    const errore = await creaInvito('c1', 'a@esempio.it').catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(
      "Questo cliente ha già collegato il suo account all'officina.",
    );
    expect((errore as ErroreModulo).campo).toBeUndefined();
  });

  it('OFFICINA_NON_ATTIVA (officina non ancora verificata) diventa un ErroreModulo', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'OFFICINA_NON_ATTIVA' },
      status: 400,
    });
    const errore = await creaInvito('c1', 'a@esempio.it').catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(
      "Gli inviti si mandano quando l'officina è attiva: aspetta la verifica di TyreCare.",
    );
  });

  it('un errore sconosciuto passa invariato, senza ripetere la chiamata', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: ERRORE_DB, status: 403 });
    await expect(creaInvito('c1', 'a@esempio.it')).rejects.toBe(ERRORE_DB);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("senza righe lancia 'Invito non creato'", async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null, status: 200 });
    await expect(creaInvito('c1', 'a@esempio.it')).rejects.toEqual(new Error('Invito non creato'));
  });

  it('dopo un errore di rete riprova una volta e restituisce il secondo invito', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const secondo = { codice: 'cod2', scade_il: '2026-12-19' };
    rpc
      .mockResolvedValueOnce({ data: null, error: ERRORE_RETE, status: 0 })
      .mockResolvedValueOnce({ data: [secondo], error: null, status: 200 });

    const risultato = creaInvito('c1', 'a@esempio.it');
    await vi.advanceTimersByTimeAsync(400);

    expect(await risultato).toBe(secondo);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(2, 'crea_invito_cliente', {
      p_cliente_id: 'c1',
      p_email: 'a@esempio.it',
    });
  });
});

describe('annullaInvito', () => {
  it('chiama annulla_invito_cliente', async () => {
    await expect(annullaInvito('c1')).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('annulla_invito_cliente', { p_cliente_id: 'c1' });
  });

  it("non traduce l'errore: passa invariato", async () => {
    const errore = { message: 'INVITO_SCADUTO' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 400 });
    await expect(annullaInvito('c1')).rejects.toBe(errore);
  });

  it('dopo un errore di rete riprova una volta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc
      .mockResolvedValueOnce({ data: null, error: ERRORE_RETE, status: 0 })
      .mockResolvedValueOnce({ data: null, error: null, status: 200 });
    const risultato = annullaInvito('c1');
    await vi.advanceTimersByTimeAsync(400);
    await expect(risultato).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe('leggiInvito', () => {
  it('chiama info_invito e restituisce la prima riga con lo stato', async () => {
    const riga = {
      officina: 'Gomme Rossi',
      email: 'a@esempio.it',
      stato: 'USATO',
      scade_il: '2026-12-19',
      usato_da_te: true,
    };
    rpc.mockResolvedValueOnce({ data: [riga], error: null, status: 200 });
    expect(await leggiInvito('cod1')).toEqual(riga);
    expect(rpc).toHaveBeenCalledWith('info_invito', { p_codice: 'cod1' });
  });

  it('con un codice inesistente (nessuna riga) restituisce null', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null, status: 200 });
    expect(await leggiInvito('nope')).toBeNull();
  });

  it("non traduce l'errore: passa invariato", async () => {
    const errore = { message: 'INVITO_NON_VALIDO' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 400 });
    await expect(leggiInvito('cod1')).rejects.toBe(errore);
  });
});

describe('accettaInvito', () => {
  it("chiama accetta_invito e restituisce il nome dell'officina", async () => {
    rpc.mockResolvedValueOnce({ data: 'Gomme Rossi', error: null, status: 200 });
    expect(await accettaInvito('cod1')).toBe('Gomme Rossi');
    expect(rpc).toHaveBeenCalledWith('accetta_invito', { p_codice: 'cod1' });
  });

  it.each([
    ['INVITO_NON_VALIDO', 'Questo invito non esiste. Controlla di aver aperto il link completo.'],
    ['INVITO_GIA_USATO', 'Questo invito è già stato usato da un altro account.'],
    ['INVITO_ANNULLATO', "Questo invito è stato annullato dall'officina. Chiedine uno nuovo."],
    ['INVITO_SCADUTO', "Questo invito è scaduto. Chiedi all'officina di mandartene uno nuovo."],
    [
      'EMAIL_DIVERSA',
      "L'invito è per un'altra email. Accedi con l'email a cui è arrivato l'invito, oppure chiedi " +
        "all'officina di mandarlo all'email del tuo account.",
    ],
  ])('%s diventa un ErroreModulo senza campo', async (chiave, testo) => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: chiave }, status: 400 });
    const errore = await accettaInvito('cod1').catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreModulo);
    expect((errore as ErroreModulo).message).toBe(testo);
    expect((errore as ErroreModulo).campo).toBeUndefined();
  });

  it('una chiave sconosciuta passa invariata', async () => {
    const errore = { message: 'ALTRO_ERRORE' };
    rpc.mockResolvedValueOnce({ data: null, error: errore, status: 400 });
    await expect(accettaInvito('cod1')).rejects.toBe(errore);
  });

  it.each(['constructor', 'toString'])(
    "un messaggio come '%s' non è una chiave d'errore: passa invariato",
    async (messaggio) => {
      const errore = { message: messaggio };
      rpc.mockResolvedValueOnce({ data: null, error: errore, status: 400 });
      await expect(accettaInvito('cod1')).rejects.toBe(errore);
    },
  );

  it('dopo un errore di rete riprova una volta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    rpc
      .mockResolvedValueOnce({ data: null, error: ERRORE_RETE, status: 0 })
      .mockResolvedValueOnce({ data: 'Gomme Rossi', error: null, status: 200 });
    const risultato = accettaInvito('cod1');
    await vi.advanceTimersByTimeAsync(400);
    expect(await risultato).toBe('Gomme Rossi');
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
