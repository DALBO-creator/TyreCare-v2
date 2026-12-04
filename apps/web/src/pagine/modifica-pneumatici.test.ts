// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as M_officina from '../lib/officina';
import type { Pneumatico } from '../lib/officina';
import type * as M_comune from './comune';
import type * as M_veicolo from './veicolo';

// Le icone creano SVG con `document`: qui bastano segnaposto
vi.mock('../ui/icone', () => ({ icona: () => '<svg></svg>' }));

const { caricaSchedaDaUrl, modificaPneumatici, vaiConConferma, aggiorna } = vi.hoisted(() => ({
  caricaSchedaDaUrl: vi.fn(),
  modificaPneumatici: vi.fn(),
  vaiConConferma: vi.fn(),
  aggiorna: vi.fn(),
}));
// `chiaveGruppo` e `nonTrovato` restano veri: il raggruppamento è quello della scheda
vi.mock('./veicolo', async (importOriginal) => ({
  ...(await importOriginal<typeof M_veicolo>()),
  caricaSchedaDaUrl,
}));
vi.mock('../lib/officina', () => ({ modificaPneumatici }));
// Serve alla vera `modificaPneumatici` usata nella prova dell'errore tradotto
vi.mock('../lib/supabase', () => ({
  getSupabase: () => ({ from: () => ({ update: () => ({ in: () => ({ select: aggiorna }) }) }) }),
  chiaveSessione: () => 'chiave',
}));
vi.mock('../lib/router', () => ({ visualizzazioneCorrente: () => 1 }));
vi.mock('./comune', async (importOriginal) => ({
  ...(await importOriginal<typeof M_comune>()),
  vaiConConferma,
}));

import { ORDINE_POSIZIONI, POSIZIONI } from './comune';
import { mostraModificaPneumatici } from './modifica-pneumatici';

const VEICOLO = { id: 'v1', targa: 'AB123CD' };

const base: Pneumatico = {
  id: 'p0',
  veicolo_id: 'v1',
  officina_id: 'o1',
  posizione: 'ANT_SX',
  stagione: 'ESTIVO',
  marca: 'Michelin',
  modello: 'Primacy',
  misura: '205/55 R16',
  dot: '1224',
  montato_il: '2026-01-01',
  smontato_il: null,
  origine: 'APP',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

// Stesso gruppo, in ordine sparso; l'ultimo ha un altro DOT quindi sta in un altro gruppo
const POST_DX: Pneumatico = { ...base, id: 'pd', posizione: 'POST_DX' };
const ANT_SX: Pneumatico = { ...base, id: 'pa', posizione: 'ANT_SX' };
const ANT_DX: Pneumatico = { ...base, id: 'pb', posizione: 'ANT_DX' };
const ESTRANEO: Pneumatico = { ...base, id: 'pe', posizione: 'POST_SX', dot: '3023' };
const SCHEDA = [POST_DX, ANT_SX, ANT_DX, ESTRANEO];

const campoDi = (nome: string) => document.querySelector<HTMLInputElement>(`[name="${nome}"]`)!;
const caselle = () => [...document.querySelectorAll<HTMLInputElement>('input[name="posizioni"]')];
const riquadro = () => document.querySelector<HTMLElement>('[data-errore-modulo]')!;
const invia = () =>
  document
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
const pulsante = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === 'Salva modifiche',
  );

async function apri(scelto: string, pneumatici: Pneumatico[] = SCHEDA): Promise<void> {
  history.replaceState(null, '', `/veicolo/pneumatici/modifica?id=v1&p=${scelto}`);
  caricaSchedaDaUrl.mockResolvedValue({ veicolo: VEICOLO, pneumatici });
  document.body.innerHTML = '<div id="app"></div>';
  await mostraModificaPneumatici(document.getElementById('app')!);
}

describe('pagina Correggi pneumatici', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modificaPneumatici.mockResolvedValue(undefined);
  });

  it('uno pneumatico che non c’è mostra «Pneumatico non trovato»', async () => {
    await apri('inesistente');
    expect(document.querySelector('h1')!.textContent).toBe('Pneumatico non trovato');
    expect(document.querySelector('form')).toBeNull();
  });

  it('se la scheda non si carica non disegna la pagina', async () => {
    history.replaceState(null, '', '/veicolo/pneumatici/modifica?id=v1&p=pa');
    caricaSchedaDaUrl.mockResolvedValue(null);
    document.body.innerHTML = '<div id="app">segnaposto</div>';
    await mostraModificaPneumatici(document.getElementById('app')!);
    expect(document.getElementById('app')!.innerHTML).toBe('segnaposto');
  });

  it('le caselle sono le posizioni del gruppo, in ordine e spuntate', async () => {
    await apri('pd');
    const attese = ORDINE_POSIZIONI.filter((p) => ['ANT_SX', 'ANT_DX', 'POST_DX'].includes(p));
    expect(attese).toEqual(['ANT_SX', 'ANT_DX', 'POST_DX']);
    expect(caselle().map((c) => c.value)).toEqual(attese);
    expect(caselle().map((c) => c.checked)).toEqual([true, true, true]);
    expect(caselle().map((c) => c.closest('label')!.textContent!.trim())).toEqual(
      attese.map((p) => POSIZIONI[p].nome),
    );
    expect(document.querySelector('input[name="posizioni"][value="POST_SX"]')).toBeNull();
  });

  it('i campi partono dai valori dello pneumatico scelto', async () => {
    await apri('pa');
    expect(campoDi('stagione').value).toBe('ESTIVO');
    expect(campoDi('misura').value).toBe('205/55 R16');
    expect(campoDi('marca').value).toBe('Michelin');
    expect(campoDi('modello').value).toBe('Primacy');
    expect(campoDi('dot').value).toBe('1224');
    expect(campoDi('montato_il').value).toBe('2026-01-01');
  });

  it('scegliendo lo pneumatico di un altro gruppo le caselle sono solo le sue', async () => {
    await apri('pe');
    expect(caselle().map((c) => c.value)).toEqual(['POST_SX']);
    expect(campoDi('dot').value).toBe('3023');
  });

  it('con tutte le posizioni salva il gruppo e torna alla scheda con «Pneumatici aggiornati.»', async () => {
    await apri('pd');
    campoDi('modello').value = 'Primacy 4';
    invia();
    await vi.waitFor(() =>
      expect(vaiConConferma).toHaveBeenCalledWith('/veicolo?id=v1', 'Pneumatici aggiornati.'),
    );
    expect(modificaPneumatici).toHaveBeenCalledTimes(1);
    expect(modificaPneumatici).toHaveBeenCalledWith(['pa', 'pb', 'pd'], {
      stagione: 'ESTIVO',
      misura: '205/55 R16',
      marca: 'Michelin',
      modello: 'Primacy 4',
      dot: '1224',
      montato_il: '2026-01-01',
    });
  });

  it('con una sola posizione salva un solo pneumatico e dice «Pneumatico aggiornato.»', async () => {
    await apri('pa');
    for (const c of caselle()) {
      if (c.value !== 'ANT_DX') {
        c.checked = false;
        c.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    expect(pulsante()).toBeDefined();
    invia();
    await vi.waitFor(() =>
      expect(vaiConConferma).toHaveBeenCalledWith('/veicolo?id=v1', 'Pneumatico aggiornato.'),
    );
    expect(modificaPneumatici).toHaveBeenCalledTimes(1);
    expect(modificaPneumatici.mock.calls[0]![0]).toEqual(['pb']);
  });

  it('un errore tradotto dalla scrittura va nel riquadro e non si torna alla scheda', async () => {
    // Percorso d'origine: la vera modificaPneumatici lancia ErroreModulo se non aggiorna tutte le righe
    const vera = (await vi.importActual<typeof M_officina>('../lib/officina')).modificaPneumatici;
    aggiorna.mockResolvedValue({ data: [{ id: 'pa' }], error: null });
    modificaPneumatici.mockImplementation(vera);
    await apri('pd');
    expect(riquadro().hidden).toBe(true);
    invia();
    await vi.waitFor(() => expect(riquadro().hidden).toBe(false));
    expect(riquadro().textContent!.trim()).toBe(
      'Non è stato possibile salvare: ricarica la pagina e riprova.',
    );
    expect(aggiorna).toHaveBeenCalledTimes(1);
    expect(vaiConConferma).not.toHaveBeenCalled();
  });
});
