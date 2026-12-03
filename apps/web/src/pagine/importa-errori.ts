import { codiceErrore } from '../lib/errori';
import { esc } from '../lib/html';
import { erroreDiConnessione } from '../lib/rete';

// Parti comuni alle due pagine d'import (`importa.ts`, `importa-controlli.ts`): messaggio leggibile per
// un errore della funzione d'import ed elenco delle righe con errori.

/** Errori mostrati nell'anteprima: oltre, si chiede di correggere il file e riprovare. */
export const MAX_ERRORI_MOSTRATI = 100;

/** Messaggio leggibile per un errore della funzione d'import. */
export function messaggioErrore(errore: unknown): string {
  const codice = codiceErrore(errore);
  if (codice === '42501') {
    return "Solo il titolare dell'officina può importare i dati dal gestionale.";
  }
  if (erroreDiConnessione(errore)) {
    return 'Non riusciamo a contattare il server. Controlla la connessione e riprova.';
  }
  // Senza codice (assente o vuoto): non è un rifiuto del database, quindi messaggio generico.
  if (codice === undefined || codice === '') {
    return "Qualcosa è andato storto durante l'import. Riprova tra poco; se succede ancora, scrivici dal Profilo con «Invia un commento su TyreCare».";
  }
  return `Il database ha rifiutato i dati (${String((errore as Error).message)}). Controlla il file e riprova.`;
}

/** Elenco delle prime `MAX_ERRORI_MOSTRATI` righe con errori, con la riga «E altri N errori.» se ce ne sono di più. */
export function righeErrori(errori: { numero: number; messaggio: string }[]): string {
  const mostrati = errori.slice(0, MAX_ERRORI_MOSTRATI);
  const altri = errori.length - mostrati.length;
  return `
    <ul class="tc-lista tc-import__errori" aria-label="Righe con errori">
      ${mostrati
        .map(
          (e) => `
        <li class="tc-lista__riga">
          <span class="tc-lista__testo">Riga ${e.numero}<small>${esc(e.messaggio)}</small></span>
        </li>`,
        )
        .join('')}
    </ul>
    ${
      altri > 0
        ? `<p class="text-body-secondary small mb-0">
            ${altri === 1 ? 'E un altro errore.' : `E altri ${altri} errori.`}
          </p>`
        : ''
    }`;
}
