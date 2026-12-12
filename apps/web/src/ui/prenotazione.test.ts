// @vitest-environment happy-dom
import type { Orari, StatoPrenotazione } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import {
  badgePrenotazione,
  formattaGiorno,
  formattaGiornoTitolo,
  haOrari,
  quando,
  righeOrari,
  STATI_PRENOTAZIONE,
} from './prenotazione';

/** Il badge è `<span class="tc-stato tc-stato--X"><svg …>…</svg>Testo</span>`: lo apro per leggerne le parti. */
function leggiBadge(html: string) {
  const contenitore = document.createElement('div');
  contenitore.innerHTML = html;
  const span = contenitore.firstElementChild!;
  return {
    figli: contenitore.children.length,
    classe: span.className,
    testo: span.textContent,
    svg: span.querySelector('svg')?.getAttribute('aria-hidden'),
  };
}

describe('badgePrenotazione', () => {
  it('ha la forma esatta: span con classe, icona decorativa e poi il testo', () => {
    expect(badgePrenotazione('CONFERMATA')).toMatch(
      /^<span class="tc-stato tc-stato--verde"><svg [^>]*aria-hidden="true"[^>]*>.*<\/svg>Confermato<\/span>$/s,
    );
  });

  // Classi ed etichette scritte a mano: la costante non è la sua stessa prova.
  it.each<[StatoPrenotazione, string, string]>([
    ['RICHIESTA', 'giallo', 'In attesa di risposta'],
    ['PROPOSTA', 'giallo', 'Nuovo orario proposto'],
    ['CONFERMATA', 'verde', 'Confermato'],
    ['RIFIUTATA', 'rosso', 'Non accettato'],
    ['ANNULLATA', 'nessuno', 'Annullato'],
    ['COMPLETATA', 'nessuno', 'Completato'],
    ['NON_PRESENTATO', 'nessuno', 'Non presentato'],
  ])('cliente, %s: tc-stato--%s e «%s»', (stato, classe, etichetta) => {
    expect(leggiBadge(badgePrenotazione(stato))).toEqual({
      figli: 1,
      classe: `tc-stato tc-stato--${classe}`,
      testo: etichetta,
      svg: 'true',
    });
  });

  it('officina: RICHIESTA «Da confermare» e PROPOSTA «In attesa del cliente», stessa classe', () => {
    expect(leggiBadge(badgePrenotazione('RICHIESTA', true))).toMatchObject({
      classe: 'tc-stato tc-stato--giallo',
      testo: 'Da confermare',
    });
    expect(leggiBadge(badgePrenotazione('PROPOSTA', true))).toMatchObject({
      classe: 'tc-stato tc-stato--giallo',
      testo: 'In attesa del cliente',
    });
  });

  it('officina: gli altri stati hanno l’etichetta del cliente', () => {
    expect(leggiBadge(badgePrenotazione('CONFERMATA', true)).testo).toBe('Confermato');
    expect(leggiBadge(badgePrenotazione('COMPLETATA', true)).testo).toBe('Completato');
    expect(leggiBadge(badgePrenotazione('NON_PRESENTATO', true)).testo).toBe('Non presentato');
  });

  it('per ogni stato della costante: classe ed etichetta della costante (cliente)', () => {
    for (const [stato, s] of Object.entries(STATI_PRENOTAZIONE)) {
      const b = leggiBadge(badgePrenotazione(stato as StatoPrenotazione));
      expect(b.classe, stato).toBe(`tc-stato tc-stato--${s.classe}`);
      expect(b.testo, stato).toBe(s.etichetta);
    }
  });

  it('l’etichetta è escapata', () => {
    const originale = STATI_PRENOTAZIONE.ANNULLATA.etichetta;
    STATI_PRENOTAZIONE.ANNULLATA.etichetta = '<b>"x" & \'y\'</b>';
    try {
      const html = badgePrenotazione('ANNULLATA');
      expect(html).toContain('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;</span>');
      expect(html).not.toContain('<b>');
    } finally {
      STATI_PRENOTAZIONE.ANNULLATA.etichetta = originale;
    }
  });
});

describe('formattaGiorno e formattaGiornoTitolo', () => {
  it('giorno della settimana, giorno e mese in italiano, minuscolo', () => {
    expect(formattaGiorno('2026-10-13')).toBe('martedì 13 ottobre');
    expect(formattaGiorno('2026-12-02')).toBe('mercoledì 2 dicembre');
  });

  it('il titolo ha la maiuscola iniziale', () => {
    expect(formattaGiornoTitolo('2026-10-13')).toBe('Martedì 13 ottobre');
    expect(formattaGiornoTitolo('2026-12-02')).toBe('Mercoledì 2 dicembre');
  });
});

describe('quando', () => {
  it('con appuntamento in ora legale (UTC+2): 07:30Z → ore 9:30', () => {
    expect(
      quando({ giorno: '2026-07-01', fascia: 'MATTINA', appuntamento: '2026-07-01T07:30:00Z' }),
    ).toBe('Mercoledì 1 luglio, ore 9:30');
  });

  it('con appuntamento in ora solare (UTC+1): 08:05Z → ore 9:05, senza zero iniziale', () => {
    expect(
      quando({ giorno: '2026-12-01', fascia: 'MATTINA', appuntamento: '2026-12-01T08:05:00Z' }),
    ).toBe('Martedì 1 dicembre, ore 9:05');
  });

  it('con appuntamento in ora solare (UTC+1): 08:30Z → ore 9:30', () => {
    expect(
      quando({ giorno: '2026-12-01', fascia: 'MATTINA', appuntamento: '2026-12-01T08:30:00Z' }),
    ).toBe('Martedì 1 dicembre, ore 9:30');
  });

  it('l’ora a due cifre resta intera', () => {
    expect(
      quando({ giorno: '2026-12-01', fascia: 'POMERIGGIO', appuntamento: '2026-12-01T15:30:00Z' }),
    ).toBe('Martedì 1 dicembre, ore 16:30');
  });

  it('a cavallo di mezzanotte UTC il giorno è quello italiano', () => {
    // 23:30Z del 1 dicembre = 00:30 del 2 dicembre a Roma (CET); 2 dicembre 2026 è mercoledì.
    expect(
      quando({ giorno: '2026-12-01', fascia: 'MATTINA', appuntamento: '2026-12-01T23:30:00Z' }),
    ).toBe('Mercoledì 2 dicembre, ore 00:30');
    // 22:30Z del 1 luglio = 00:30 del 2 luglio a Roma (CEST); giovedì.
    expect(
      quando({ giorno: '2026-07-01', fascia: 'MATTINA', appuntamento: '2026-07-01T22:30:00Z' }),
    ).toBe('Giovedì 2 luglio, ore 00:30');
  });

  it('senza appuntamento: giorno e fascia in minuscolo', () => {
    expect(quando({ giorno: '2026-10-13', fascia: 'MATTINA', appuntamento: null })).toBe(
      'Martedì 13 ottobre, mattina',
    );
    expect(quando({ giorno: '2026-10-13', fascia: 'POMERIGGIO', appuntamento: null })).toBe(
      'Martedì 13 ottobre, pomeriggio',
    );
  });
});

describe('righeOrari e haOrari', () => {
  const CHIUSO = 'Chiuso';
  const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

  const orari: Orari = {
    lun: [
      ['08:30', '12:30'],
      ['14:30', '19:00'],
    ],
    mar: [['09:00', '18:00']],
    gio: [],
    sab: [['10:00', '13:00']],
  };

  it('un giorno per riga, nell’ordine lunedì…domenica', () => {
    expect(righeOrari(orari)).toEqual([
      ['Lunedì', '8:30–12:30, 14:30–19:00'],
      ['Martedì', '9:00–18:00'],
      ['Mercoledì', CHIUSO],
      ['Giovedì', CHIUSO],
      ['Venerdì', CHIUSO],
      ['Sabato', '10:00–13:00'],
      ['Domenica', CHIUSO],
    ]);
  });

  it('null, oggetto vuoto e valori non validi: tutti i giorni «Chiuso»', () => {
    const tutti = GIORNI.map((g) => [g, CHIUSO]);
    expect(righeOrari(null)).toEqual(tutti);
    expect(righeOrari({})).toEqual(tutti);
    expect(righeOrari(undefined)).toEqual(tutti);
    expect(righeOrari({ lun: 'aperto' })).toEqual(tutti);
  });

  it('haOrari: vero con almeno un giorno aperto', () => {
    expect(haOrari(orari)).toBe(true);
    expect(haOrari({ dom: [['09:00', '12:00']] })).toBe(true);
  });

  it('haOrari: falso con null, oggetto vuoto e giorni con array vuoto', () => {
    expect(haOrari(null)).toBe(false);
    expect(haOrari({})).toBe(false);
    expect(haOrari({ lun: [], mar: [] })).toBe(false);
  });
});
