// @vitest-environment happy-dom
import { mappaturaAutomatica, type Mappatura, type Tabella } from '@tyrecare/shared';
import { describe, expect, it } from 'vitest';
import {
  esempioColonna,
  impostaScelte,
  intestazioniUtili,
  leggiScelte,
  primoSelectCoinvolto,
  schermataMappatura,
  tuttoRiconosciuto,
} from './mappatura';

const tabella = (intestazioni: string[], ...righe: string[][]): Tabella => ({
  intestazioni,
  righe: righe.map((celle, i) => ({ numero: i + 2, celle })),
});

describe('tuttoRiconosciuto', () => {
  it('è vero se ogni intestazione non vuota è usata, anche con colonne vuote in mezzo', () => {
    const t = tabella(['Targa', '', 'Nome'], ['AB123CD', '', 'Mario']);
    expect(tuttoRiconosciuto(t, mappaturaAutomatica(t.intestazioni))).toBe(true);
  });

  it("è falso se c'è un'intestazione sconosciuta o ripetuta", () => {
    const sconosciuta = tabella(['Targa', 'Nominativo']);
    expect(tuttoRiconosciuto(sconosciuta, mappaturaAutomatica(sconosciuta.intestazioni))).toBe(
      false,
    );
    const doppia = tabella(['Targa', 'Targa']);
    expect(tuttoRiconosciuto(doppia, mappaturaAutomatica(doppia.intestazioni))).toBe(false);
  });
});

describe('esempioColonna', () => {
  it('prende la prima cella non vuota e taglia a 30 caratteri', () => {
    const lungo = 'A'.repeat(40);
    const t = tabella(['Targa', 'Note'], ['', lungo], ['AB123CD', 'x']);
    expect(esempioColonna(t, 'Targa')).toBe('AB123CD');
    expect(esempioColonna(t, 'Note')).toBe(`${'A'.repeat(30)}…`);
    expect(esempioColonna(t, 'Non esiste')).toBe('');
  });
});

describe('schermataMappatura', () => {
  it('ha un select per ognuna delle 11 colonne, con le scelte iniziali e gli esempi', () => {
    const t = tabella(['Cod. Cli.', 'Targa veicolo', ''], ['C1', 'AB123CD', '']);
    const html = schermataMappatura(t, { targa: 'Targa veicolo' });
    expect(intestazioniUtili(t)).toEqual(['Cod. Cli.', 'Targa veicolo']);
    expect(html.match(/<select /g)).toHaveLength(11);
    expect(html).toContain('Targa veicolo (es. AB123CD)');
    expect(html).toContain("— Non c'è nel file —");
    expect(html).toContain('<option value="Targa veicolo" selected>');
  });
});

const disegna = (t: Tabella, scelte: Mappatura = {}): HTMLElement => {
  const box = document.createElement('div');
  box.innerHTML = schermataMappatura(t, scelte);
  return box;
};

const esempio = tabella(
  ['Cod. Cli.', 'Nome', 'Telefono', 'Targa veicolo'],
  ['C1', 'Mario', '3331234567', 'AB123CD'],
);

describe('leggiScelte e impostaScelte', () => {
  it('impostaScelte poi leggiScelte restituisce la stessa mappatura', () => {
    const box = disegna(esempio);
    const m: Mappatura = { codice_cliente: 'Cod. Cli.', nome: 'Nome', targa: 'Targa veicolo' };
    impostaScelte(box, m);
    expect(leggiScelte(box)).toEqual(m);
  });

  it('un select lasciato a "" non compare nella mappatura letta', () => {
    const box = disegna(esempio);
    expect(leggiScelte(box)).toEqual({});
    impostaScelte(box, { telefono: 'Telefono' });
    expect(leggiScelte(box)).toEqual({ telefono: 'Telefono' });
  });

  it('una colonna non citata in m torna a "" dopo impostaScelte', () => {
    const box = disegna(esempio);
    impostaScelte(box, { targa: 'Targa veicolo', nome: 'Nome' });
    expect(leggiScelte(box)).toEqual({ targa: 'Targa veicolo', nome: 'Nome' });
    impostaScelte(box, { nome: 'Nome' });
    expect(leggiScelte(box)).toEqual({ nome: 'Nome' });
    expect(box.querySelector<HTMLSelectElement>('select[data-colonna="targa"]')?.value).toBe('');
  });
});

describe('primoSelectCoinvolto', () => {
  it("con un'intestazione scelta per due colonne è il primo dei due select (ordine del modello)", () => {
    const box = disegna(esempio);
    const m: Mappatura = { codice_cliente: 'Cod. Cli.', email: 'Telefono', telefono: 'Telefono' };
    impostaScelte(box, m);
    expect(primoSelectCoinvolto(box, m)).toBe(box.querySelector('select[data-colonna="telefono"]'));
  });

  it('senza targa né codice_cliente è il select della targa', () => {
    const box = disegna(esempio);
    const m: Mappatura = { nome: 'Nome' };
    impostaScelte(box, m);
    expect(primoSelectCoinvolto(box, m)).toBe(box.querySelector('select[data-colonna="targa"]'));
  });

  it('altrimenti è il primo select, che non è quello della targa', () => {
    const box = disegna(esempio);
    const m: Mappatura = { targa: 'Targa veicolo', nome: 'Nome' };
    impostaScelte(box, m);
    const primo = box.querySelector('select[data-colonna]');
    expect(primo).not.toBe(box.querySelector('select[data-colonna="targa"]'));
    expect(primoSelectCoinvolto(box, m)).toBe(primo);
  });

  it('senza select è null', () => {
    expect(primoSelectCoinvolto(document.createElement('div'), {})).toBeNull();
  });
});
