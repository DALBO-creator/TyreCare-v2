import { describe, expect, it } from 'vitest';
import { MAX_ERRORI_MOSTRATI, messaggioErrore, righeErrori } from './importa-errori';

const GENERICO =
  "Qualcosa è andato storto durante l'import. Riprova tra poco; se succede ancora, scrivici dal Profilo con «Invia un commento su TyreCare».";

const errori = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ numero: i + 2, messaggio: `errore ${i + 1}` }));

describe('messaggioErrore', () => {
  it('codice vuoto (non di rete): messaggio generico, non «Il database ha rifiutato»', () => {
    expect(messaggioErrore({ message: 'x', code: '' })).toBe(GENERICO);
  });

  it('senza codice: messaggio generico', () => {
    expect(messaggioErrore({ message: 'x' })).toBe(GENERICO);
  });

  it('con un codice del database: riporta il messaggio', () => {
    expect(messaggioErrore({ message: 'dup', code: '23505' })).toBe(
      'Il database ha rifiutato i dati (dup). Controlla il file e riprova.',
    );
  });

  it('42501: solo il titolare può importare', () => {
    expect(messaggioErrore({ message: 'x', code: '42501' })).toBe(
      "Solo il titolare dell'officina può importare i dati dal gestionale.",
    );
  });
});

describe('righeErrori', () => {
  it('il limite è 100', () => {
    expect(MAX_ERRORI_MOSTRATI).toBe(100);
  });

  it('100 errori: tutti mostrati, nessuna riga in più', () => {
    const html = righeErrori(errori(100));
    expect(html.match(/<li /g)).toHaveLength(100);
    expect(html).toContain('aria-label="Righe con errori"');
    expect(html).not.toContain('E un altro errore.');
    expect(html).not.toContain('E altri');
  });

  it('101 errori: 100 mostrati e «E un altro errore.»', () => {
    const html = righeErrori(errori(101));
    expect(html.match(/<li /g)).toHaveLength(100);
    expect(html).toContain('E un altro errore.');
    expect(html).not.toContain('errore 101<');
  });

  it('102 errori: 100 mostrati e «E altri 2 errori.»', () => {
    const html = righeErrori(errori(102));
    expect(html.match(/<li /g)).toHaveLength(100);
    expect(html).toContain('E altri 2 errori.');
  });

  it('i messaggi sono escapati', () => {
    const html = righeErrori([{ numero: 3, messaggio: '<b>grassetto</b>' }]);
    expect(html).toContain('Riga 3<small>&lt;b&gt;grassetto&lt;/b&gt;</small>');
    expect(html).not.toContain('<b>');
  });
});
