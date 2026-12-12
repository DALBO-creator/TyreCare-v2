import { Bug, Trash2 } from 'lucide';
import {
  caricaErroriApp,
  eliminaGruppoErrori,
  raggruppaErrori,
  type GruppoErrori,
  type RigaErrore,
} from '../lib/admin-errori';
import { formattaDataOra } from '../lib/admin';
import { esc } from '../lib/html';
import { sessioneNonValida } from '../lib/profilo';
import { ancoraAttuale, visualizzazioneCorrente } from '../lib/router';
import { chiediConferma } from '../ui/conferma';
import { icona } from '../ui/icone';
import { caricamento, paginaApp } from '../ui/layout';
import { accessoAdmin } from './admin-comune';
import { gestisciErroreCaricamento, intestazioneSottopagina } from './comune';

// Pagina dell'amministratore (T249): errori dell'app degli ultimi 30 giorni, per messaggio. Sola lettura.
// Il controllo vero è nella RLS di `errori_app`. Dell'utente si mostra solo l'id abbreviato.

const TITOLO = "Errori dell'app";

const idBreve = (id: string): string => id.slice(0, 8);

function occorrenza(o: RigaErrore): string {
  return `
    <div class="tc-lista__riga flex-column align-items-stretch">
      <small class="text-body-secondary text-break">
        ${esc(formattaDataOra(o.created_at))} · ${esc(o.percorso) || 'Percorso non indicato'}
        · versione ${esc(o.versione) || 'n.d.'} · utente ${esc(idBreve(o.autore_id))}
        <br />${esc(o.agente)}
      </small>
      ${
        o.dettaglio
          ? `<pre class="mb-0 small" style="white-space: pre-wrap; overflow-wrap: anywhere">${esc(o.dettaglio)}</pre>`
          : ''
      }
    </div>`;
}

function gruppo(g: GruppoErrori, indice: number): string {
  return `
    <details class="tc-lista__riga flex-column align-items-stretch">
      <summary class="text-break">
        <strong>${esc(g.messaggio)}</strong>
        <br /><small class="text-body-secondary">
          ${g.volte} ${g.volte === 1 ? 'volta' : 'volte'} · ultima ${esc(formattaDataOra(g.ultima))}
          · ${g.utenti} ${g.utenti === 1 ? 'utente' : 'utenti'}
          ${g.percorsi.length ? `<br />Percorsi: ${esc(g.percorsi.join(', '))}` : ''}
          ${g.versioni.length ? `<br />Versioni: ${esc(g.versioni.join(', '))}` : ''}
        </small>
      </summary>
      <div class="tc-lista mt-2">${g.occorrenze.map(occorrenza).join('')}</div>
      <button type="button" class="btn tc-pulsante-elimina mt-2" data-elimina-gruppo="${indice}">
        ${icona(Trash2)} Elimina questi errori
      </button>
    </details>`;
}

export async function mostraAdminErrori(app: HTMLElement): Promise<void> {
  const n = visualizzazioneCorrente();
  app.innerHTML = paginaApp(caricamento());

  let gruppi: GruppoErrori[];
  try {
    if (!(await accessoAdmin(app, n, TITOLO))) return;
    gruppi = raggruppaErrori(await caricaErroriApp());
  } catch (errore) {
    await gestisciErroreCaricamento(app, n, errore);
    return;
  }
  if (!ancoraAttuale(n)) return;

  const disegna = (esito?: number) => {
    app.innerHTML = paginaApp(`
      ${intestazioneSottopagina(TITOLO, 'Amministratore')}
      <div class="tc-contenuto">
        ${
          esito === undefined
            ? ''
            : `<div class="tc-avviso tc-avviso--verde" role="status">${
                esito === 1 ? 'Eliminata 1 segnalazione.' : `Eliminate ${esito} segnalazioni.`
              }</div>`
        }
        ${
          gruppi.length
            ? `<div class="tc-lista">${gruppi.map(gruppo).join('')}</div>`
            : `<div class="tc-vuoto">
                <span class="tc-vuoto__icona">${icona(Bug)}</span>
                <p class="tc-vuoto__titolo">Nessun errore negli ultimi 30 giorni</p>
              </div>`
        }
      </div>`);

    app.querySelectorAll<HTMLButtonElement>('[data-elimina-gruppo]').forEach((pulsante) => {
      const g = gruppi[Number(pulsante.getAttribute('data-elimina-gruppo'))];
      if (!g) return;
      pulsante.addEventListener('click', () =>
        chiediConferma({
          titolo: 'Eliminare questi errori?',
          testo: `Elimini tutte le segnalazioni di «${g.messaggio}», anche quelle più vecchie di 30 giorni? Non si possono recuperare.`,
          pulsante: 'Elimina',
          origine: pulsante,
          azione: async () => {
            // Un errore dell'azione resta nel dialogo; quello della ricarica no (l'azione è fatta)
            const tolte = await eliminaGruppoErrori(g.messaggio);
            try {
              gruppi = raggruppaErrori(await caricaErroriApp());
            } catch (errore) {
              if (sessioneNonValida(errore)) {
                await gestisciErroreCaricamento(app, n, errore);
                return;
              }
              // L'eliminazione è riuscita: l'esito si mostra comunque, togliendo il gruppo dall'elenco già in memoria
              gruppi = gruppi.filter((x) => x.messaggio !== g.messaggio);
            }
            if (!ancoraAttuale(n)) return;
            disegna(tolte);
            // Il pulsante è sparito: il focus va al titolo. Finché il dialogo modale è aperto la pagina è
            // inerte e focus() non farebbe nulla: si aspetta la chiusura.
            const dialogo = document.querySelector<HTMLDialogElement>('dialog.tc-dialogo');
            const aTitolo = () => app.querySelector<HTMLElement>('h1')?.focus();
            if (dialogo?.open) dialogo.addEventListener('close', aTitolo, { once: true });
            else aTitolo();
          },
        }),
      );
    });
  };
  disegna();
}
