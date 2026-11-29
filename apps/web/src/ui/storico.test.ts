// @vitest-environment happy-dom
import type { Posizione, Usura } from '@tyrecare/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { Misura } from '../lib/officina';
import { sezioneStorico, type VoceStorico } from './storico';

const misura = (
  posizione: Posizione,
  mm: number,
  extra: Partial<Pick<Misura, 'pressione_bar' | 'danni'>> & { usura?: Usura } = {},
): Misura => ({
  battistrada_mm: mm,
  pressione_bar: null,
  usura: null,
  danni: '',
  ...extra,
  pneumatico: { id: `p-${posizione}`, posizione, stagione: 'ESTIVO' },
});

const voce = (id: string, eseguito_il: string, extra: Partial<VoceStorico> = {}): VoceStorico => ({
  id,
  eseguito_il,
  km: null,
  note: '',
  misure: [misura('ANT_SX', 7)],
  ...extra,
});

const mostra = (html: string) => {
  document.body.innerHTML = html;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('sezioneStorico', () => {
  it('senza controlli mostra il titolo e il testo di stato vuoto', () => {
    mostra(sezioneStorico([]));
    expect(document.querySelector('h2')!.textContent).toBe('Storico dei controlli');
    expect(document.querySelector('p')!.textContent).toBe('Nessun controllo registrato.');
    expect(document.querySelectorAll('details')).toHaveLength(0);
  });

  it("mantiene l'ordine ricevuto, con data e km di ogni controllo", () => {
    mostra(
      sezioneStorico([
        voce('c2', '2026-09-14', { km: 41250 }),
        voce('c1', '2025-03-08', { km: 30000 }),
      ]),
    );
    expect(document.querySelector('p')).toBeNull();
    const riassunti = [...document.querySelectorAll('summary .tc-lista__testo')].map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(riassunti).toEqual(['14 settembre 2026 41.250 km', '8 marzo 2025 30.000 km']);
  });

  it("km nulli: «Km non indicati»; l'officina si aggiunge dopo « · »", () => {
    mostra(
      sezioneStorico([
        voce('c2', '2026-09-14', { officina: 'Gomme Rossi' }),
        voce('c1', '2025-03-08', { km: 30000, officina: 'Gomme Rossi' }),
        voce('c0', '2024-03-08', { km: 20000 }),
      ]),
    );
    const dettagli = [...document.querySelectorAll('summary small')].map((e) => e.textContent);
    expect(dettagli).toEqual([
      'Km non indicati · Gomme Rossi',
      '30.000 km · Gomme Rossi',
      '20.000 km',
    ]);
  });

  it('il riassunto mostra lo stato peggiore tra le misure', () => {
    mostra(
      sezioneStorico([
        voce('c1', '2026-09-14', {
          misure: [misura('ANT_SX', 7), misura('ANT_DX', 2.5), misura('POST_SX', 1.2)],
        }),
      ]),
    );
    const badge = document.querySelectorAll('summary .tc-stato');
    expect(badge).toHaveLength(1);
    expect(badge[0]!.className).toBe('tc-stato tc-stato--rosso');
    expect(badge[0]!.textContent!.trim()).toBe('Da sostituire');
  });

  it('ordina le misure dentro una voce per posizione e le descrive', () => {
    mostra(
      sezioneStorico([
        voce('c1', '2026-09-14', {
          misure: [
            misura('SCORTA', 6),
            misura('POST_DX', 3),
            misura('ANT_SX', 7, { pressione_bar: 2.2 }),
            misura('POST_SX', 1.2, { usura: 'INTERNA', danni: 'Taglio' }),
            misura('ANT_DX', 2.5, { usura: 'REGOLARE' }),
          ],
        }),
      ]),
    );
    const righe = [...document.querySelectorAll('.tc-misure__riga .tc-lista__testo')].map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(righe).toEqual([
      'Anteriore sinistro 7,0 mm · 2,2 bar',
      'Anteriore destro 2,5 mm',
      'Posteriore sinistro 1,2 mm · usura sul lato interno · Taglio',
      'Posteriore destro 3,0 mm',
      'Ruota di scorta 6,0 mm',
    ]);
  });

  it('collega ogni voce al suo report, senza «Correggi o elimina» per default', () => {
    mostra(sezioneStorico([voce('c2', '2026-09-14'), voce('c1', '2025-03-08')]));
    const report = document.querySelectorAll('a');
    expect(report).toHaveLength(2);
    expect([...report].map((a) => a.textContent!.trim())).toEqual([
      'Apri il report',
      'Apri il report',
    ]);
    expect([...report].map((a) => a.getAttribute('href'))).toEqual([
      '/controllo?id=c2',
      '/controllo?id=c1',
    ]);
  });

  it('con correggi: true aggiunge il link per correggere o eliminare', () => {
    mostra(sezioneStorico([voce('c1', '2026-09-14')], { correggi: true }));
    const link = [...document.querySelectorAll('a')];
    expect(link.map((a) => a.textContent!.trim())).toEqual([
      'Apri il report',
      'Correggi o elimina',
    ]);
    expect(link[0]!.getAttribute('href')).toBe('/controllo?id=c1');
    expect(link[1]!.getAttribute('href')).toBe('/controllo/modifica?id=c1');
  });

  it('le note sono mostrate come testo, non come HTML; senza note niente paragrafo', () => {
    mostra(sezioneStorico([voce('c1', '2026-09-14', { note: 'Pneumatici <b>consumati</b>' })]));
    const note = document.querySelector('.tc-storico__note')!;
    expect(note.textContent).toBe('Pneumatici <b>consumati</b>');
    expect(note.querySelector('b')).toBeNull();

    mostra(sezioneStorico([voce('c1', '2026-09-14')]));
    expect(document.querySelector('a')).not.toBeNull();
    expect(document.querySelector('.tc-storico__note')).toBeNull();
  });
});
