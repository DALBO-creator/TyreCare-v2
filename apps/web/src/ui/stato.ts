import { CircleCheck, OctagonAlert, TriangleAlert, type IconNode } from 'lucide';
import type { StatoSalute } from '@tyrecare/shared';
import { esc } from '../lib/html';
import { icona } from './icone';

/** Etichetta, icona e classe CSS di ogni stato di salute, mostrati al cliente. */
export const STATI: Record<StatoSalute, { etichetta: string; icona: IconNode; classe: string }> = {
  VERDE: { etichetta: 'In buono stato', icona: CircleCheck, classe: 'verde' },
  GIALLO: { etichetta: 'Da controllare', icona: TriangleAlert, classe: 'giallo' },
  ROSSO: { etichetta: 'Da sostituire', icona: OctagonAlert, classe: 'rosso' },
};

/**
 * Badge di stato: colore + icona + testo, così lo stato è chiaro anche senza distinguere i colori.
 * `dettaglio` (facoltativo) si aggiunge dopo l'etichetta, es. il numero di pneumatici.
 */
export function badgeStato(stato: StatoSalute, dettaglio?: string): string {
  const s = STATI[stato];
  const testo = dettaglio ? `${s.etichetta} · ${esc(dettaglio)}` : s.etichetta;
  return `<span class="tc-stato tc-stato--${s.classe}">${icona(s.icona)}${testo}</span>`;
}
