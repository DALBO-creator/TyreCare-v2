import {
  CalendarClock,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDashed,
  Plus,
  Search,
  Snowflake,
  Truck,
  type IconNode,
} from 'lucide';
import {
  daRicontrollare,
  formattaTarga,
  gommeFuoriStagione,
  normalizzaTarga,
  oggiInItalia,
  type StatoSalute,
} from '@tyrecare/shared';
import { officinaOffreStrada } from '../lib/dati-officina';
import { esc } from '../lib/html';
import {
  caricaVeicoli,
  eTitolare,
  officinaAttiva,
  scegliOfficina,
  type VeicoloInElenco,
} from '../lib/officina';
import {
  leggiStatoPrimiPassi,
  nascondi,
  nascosta,
  passiPrimiPassi,
  type PassoPrimiPassi,
} from '../lib/primi-passi';
import { contaRichiesteDaConfermare, contaRichiesteScadute } from '../lib/prenotazioni';
import type { DatiUtente } from '../lib/profilo';
import { ancoraAttuale, mostraPagina } from '../lib/router';
import { contaRichiesteStradaVicine } from '../lib/strada-conta';
import { icona } from '../ui/icone';
import { caricamento, paginaApp } from '../ui/layout';
import { STATI, badgeStato } from '../ui/stato';
import {
  ETICHETTE_STATO_OFFICINA,
  avvisoConferma,
  conData,
  gestisciErroreCaricamento,
} from './comune';

type Filtro = 'TUTTI' | 'ROSSO' | 'GIALLO' | 'STAGIONE' | 'RICONTROLLO';

// Ordine dell'elenco: prima i veicoli che hanno bisogno dell'officina, in fondo quelli mai controllati
const URGENZA: Record<StatoSalute | 'NESSUNO', number> = {
  ROSSO: 0,
  GIALLO: 1,
  VERDE: 2,
  NESSUNO: 3,
};

/** Ordina i veicoli per urgenza e poi per targa (modifica l'array). */
export const ordinaPerUrgenza = (veicoli: VeicoloInElenco[]): VeicoloInElenco[] =>
  veicoli.sort(
    (a, b) =>
      URGENZA[a.stato ?? 'NESSUNO'] - URGENZA[b.stato ?? 'NESSUNO'] ||
      a.targa.localeCompare(b.targa),
  );

/** Home di chi lavora in un'officina: riepilogo per stato, ricerca ed elenco dei veicoli. */
export async function mostraHomeOfficina(
  app: HTMLElement,
  n: number,
  dati: DatiUtente,
  veicoliGarage = 0,
): Promise<void> {
  const attiva = officinaAttiva(dati.officine)!;
  app.innerHTML = paginaApp(caricamento());

  let veicoli: VeicoloInElenco[];
  let richieste: number;
  let scadute: number;
  let passi: PassoPrimiPassi[] | null;
  let strada: boolean;
  let vicine: number;
  try {
    [veicoli, richieste, scadute, passi, { strada, vicine }] = await Promise.all([
      caricaVeicoli({ officinaId: attiva.officina.id }),
      // Solo un avviso: se non si legge, la home si mostra lo stesso
      contaRichiesteDaConfermare(attiva.officina.id, oggiInItalia()).catch(() => 0),
      contaRichiesteScadute(attiva.officina.id, oggiInItalia()).catch(() => 0),
      // Solo per il titolare, ed è un aiuto: se non si legge, la home si mostra senza la carta
      eTitolare(dati.officine, attiva.officina.id)
        ? leggiStatoPrimiPassi(attiva.officina.id).then(passiPrimiPassi, () => null)
        : Promise.resolve(null),
      // Il link compare solo se l'officina offre il servizio; se non si legge, niente link. Le richieste
      // vicine si contano solo a servizio attivo (nessuna chiamata in più se è spento): solo un avviso
      officinaOffreStrada(attiva.officina.id)
        .then(async (offre) => ({
          strada: offre,
          vicine: offre ? await contaRichiesteStradaVicine(attiva.officina.id).catch(() => 0) : 0,
        }))
        .catch(() => ({ strada: false, vicine: 0 })),
    ]);
  } catch (errore) {
    await gestisciErroreCaricamento(app, n, errore);
    return;
  }
  if (!ancoraAttuale(n)) return;

  ordinaPerUrgenza(veicoli);
  const conta = (s: StatoSalute) => veicoli.filter((v) => v.stato === s).length;
  const oggi = oggiInItalia();

  app.innerHTML = paginaApp(`
    <section class="tc-hero">
      <p class="tc-etichetta">Area officina · ${esc(attiva.officina.ragione_sociale)}</p>
      <h1 class="tc-hero__modello tc-hero__modello--saluto" tabindex="-1">
        Ciao${dati.profilo.nome ? `, ${esc(dati.profilo.nome)}` : ''}
      </h1>
      ${
        attiva.officina.stato_affiliazione !== 'ATTIVA'
          ? `<p class="tc-hero__dettagli">
              <span class="tc-stato-officina">
                Officina ${ETICHETTE_STATO_OFFICINA[attiva.officina.stato_affiliazione].toLowerCase()}
              </span>
            </p>`
          : ''
      }
    </section>

    <div class="tc-contenuto">
      ${avvisoConferma()}
      ${
        passi && passi.some((p) => !p.fatto) && !nascosta(attiva.officina.id)
          ? cartaPrimiPassi(passi)
          : ''
      }
      ${dati.officine.length > 1 ? sceltaOfficina(dati, attiva.officina.id) : ''}
      ${
        richieste
          ? `<a class="tc-avviso tc-avviso--giallo tc-avviso--link" href="/appuntamenti">
              ${icona(CalendarClock)}
              <p class="mb-0">
                <strong>${richieste === 1 ? '1 richiesta' : `${richieste} richieste`} di appuntamento</strong>
                da confermare
              </p>
              ${icona(ChevronRight)}
            </a>`
          : ''
      }
      ${
        scadute
          ? `<a class="tc-avviso tc-avviso--giallo tc-avviso--link" href="/appuntamenti">
              ${icona(CalendarClock)}
              <p class="mb-0">
                <strong>${scadute === 1 ? '1 richiesta scaduta' : `${scadute} richieste scadute`}</strong>
                senza risposta
              </p>
              ${icona(ChevronRight)}
            </a>`
          : ''
      }

      ${
        vicine
          ? `<a class="tc-avviso tc-avviso--giallo tc-avviso--link" href="/officina/strada">
              ${icona(Truck)}
              <p class="mb-0">
                <strong>${vicine === 1 ? '1 richiesta' : `${vicine} richieste`} di aiuto su strada
                ${vicine === 1 ? 'vicina' : 'vicine'}</strong>
              </p>
              ${icona(ChevronRight)}
            </a>`
          : ''
      }

      <div class="tc-riepilogo tc-riepilogo--cinque" role="group" aria-label="Filtra i veicoli">
        ${voceRiepilogo('TUTTI', veicoli.length, 'Veicoli')}
        ${voceRiepilogo('ROSSO', conta('ROSSO'), STATI.ROSSO.etichetta)}
        ${voceRiepilogo('GIALLO', conta('GIALLO'), STATI.GIALLO.etichetta)}
        ${voceRiepilogo(
          'STAGIONE',
          veicoli.filter((v) => gommeFuoriStagione(v.stagioni, oggi)).length,
          'Cambio di stagione',
          Snowflake,
        )}
        ${voceRiepilogo(
          'RICONTROLLO',
          veicoli.filter((v) => daRicontrollare(v.ultimoControllo, oggi)).length,
          'Da ricontrollare',
          CalendarClock,
        )}
      </div>

      <a class="btn btn-primary btn-lg w-100" href="/veicoli/nuovo">${icona(Plus)} Nuovo veicolo</a>
      ${
        strada
          ? `<a class="btn btn-outline-light btn-lg w-100" href="/officina/strada">${icona(Truck)} Richieste su strada</a>`
          : ''
      }

      <section aria-labelledby="tc-veicoli">
        <h2 id="tc-veicoli" class="tc-etichetta">Veicoli</h2>
        ${
          veicoli.length > 0
            ? `<div class="tc-ricerca">
                <label class="form-label" for="tc-cerca">Cerca per targa, cliente o modello</label>
                <div class="tc-ricerca__campo">
                  ${icona(Search)}
                  <input class="form-control form-control-lg" id="tc-cerca" type="search"
                    autocomplete="off" autocapitalize="characters" spellcheck="false"
                    enterkeyhint="search" />
                </div>
              </div>
              <p class="visually-hidden" aria-live="polite" data-conteggio></p>
              <div data-elenco></div>`
            : `<div class="tc-vuoto">
                <span class="tc-vuoto__icona">${icona(CircleDashed)}</span>
                <p class="tc-vuoto__titolo">Ancora nessun veicolo</p>
                <p class="tc-vuoto__testo">
                  Registra il primo veicolo con "Nuovo veicolo": poi potrai montare gli pneumatici e
                  inserire i controlli.
                </p>
              </div>`
        }
      </section>
      ${
        veicoliGarage > 0
          ? `<p class="text-center mt-4 mb-0">
        <a href="/garage">Il tuo garage · ${veicoliGarage === 1 ? '1 veicolo' : `${veicoliGarage} veicoli`}</a>
      </p>`
          : ''
      }
    </div>`);

  app.querySelector<HTMLSelectElement>('#tc-officina')?.addEventListener('change', (e) => {
    scegliOfficina((e.target as HTMLSelectElement).value);
    void mostraPagina();
  });
  app.querySelector('[data-nascondi-primi-passi]')?.addEventListener('click', () => {
    nascondi(attiva.officina.id);
    app.querySelector('[data-primi-passi]')?.remove();
    // Il pulsante sparisce: il focus passa al titolo, senza scorrere se è già visibile
    const titolo = app.querySelector<HTMLElement>('h1');
    if (titolo) {
      if (titoloVisibile(titolo.getBoundingClientRect(), window.innerHeight)) {
        titolo.focus({ preventScroll: true });
      } else {
        titolo.focus();
      }
    }
  });
  if (veicoli.length > 0) collegaElenco(app, veicoli, oggi);
}

/** Il titolo è interamente nella finestra (altezza `altezza`)? */
export function titoloVisibile(rect: { top: number; bottom: number }, altezza: number): boolean {
  return rect.top >= 0 && rect.bottom <= altezza;
}

function cartaPrimiPassi(passi: PassoPrimiPassi[]): string {
  const fatti = passi.filter((p) => p.fatto).length;
  return `
    <section aria-labelledby="tc-primi-passi" data-primi-passi>
      <div class="d-flex justify-content-between align-items-center">
        <h2 id="tc-primi-passi" class="tc-etichetta mb-0">Primi passi</h2>
        <button type="button" class="btn btn-sm btn-outline-light" data-nascondi-primi-passi>
          Nascondi
        </button>
      </div>
      <p class="mb-2">${fatti} di ${passi.length} fatti</p>
      <div class="tc-lista">
        ${passi
          .map(
            (p) => `
          <a class="tc-lista__riga" href="${p.href}">
            ${icona(p.fatto ? CircleCheck : Circle)}
            <span class="tc-lista__testo">${esc(p.testo)}</span>
            <span class="visually-hidden">${p.fatto ? 'fatto' : 'da fare'}</span>
            ${icona(ChevronRight)}
          </a>`,
          )
          .join('')}
      </div>
    </section>`;
}

function sceltaOfficina({ officine }: DatiUtente, attivaId: string): string {
  return `
    <div class="tc-campo">
      <label class="form-label" for="tc-officina">Officina</label>
      <select class="form-select form-select-lg" id="tc-officina">
        ${officine
          .map(
            ({ officina }) =>
              `<option value="${officina.id}"${officina.id === attivaId ? ' selected' : ''}>
                ${esc(officina.ragione_sociale)}</option>`,
          )
          .join('')}
      </select>
    </div>`;
}

function voceRiepilogo(
  filtro: Filtro,
  numero: number,
  etichetta: string,
  iconaFiltro?: IconNode,
): string {
  // Solo ROSSO e GIALLO sono stati di salute: colore e icona vengono da lì
  const stato = filtro === 'ROSSO' || filtro === 'GIALLO' ? STATI[filtro] : undefined;
  const simbolo = stato ? stato.icona : iconaFiltro;
  return `
    <button type="button" class="tc-riepilogo__voce${stato ? ` tc-riepilogo__voce--${stato.classe}` : ''}"
      data-filtro="${filtro}" aria-pressed="${filtro === 'TUTTI'}">
      <span class="tc-riepilogo__numero">${numero}</span>
      <span class="tc-riepilogo__etichetta">${simbolo ? icona(simbolo) : ''}${esc(etichetta)}</span>
    </button>`;
}

/** Filtro e ricerca: l'elenco si ridisegna nel browser, senza ricaricare i dati. */
function collegaElenco(app: HTMLElement, veicoli: VeicoloInElenco[], oggi: string): void {
  const elenco = app.querySelector<HTMLElement>('[data-elenco]')!;
  const conteggio = app.querySelector<HTMLElement>('[data-conteggio]')!;
  const cerca = app.querySelector<HTMLInputElement>('#tc-cerca')!;
  const pulsanti = [...app.querySelectorAll<HTMLButtonElement>('[data-filtro]')];
  let filtro: Filtro = 'TUTTI';

  const disegna = () => {
    const testo = cerca.value.trim().toLowerCase();
    const targa = normalizzaTarga(testo.toUpperCase());
    const trovati = veicoli.filter(
      (v) =>
        corrisponde(v, filtro, oggi) &&
        (!testo ||
          (targa !== '' && v.targa.includes(targa)) ||
          `${v.cliente} ${v.marca} ${v.modello}`.toLowerCase().includes(testo)),
    );

    conteggio.textContent =
      trovati.length === 1 ? '1 veicolo trovato' : `${trovati.length} veicoli trovati`;
    elenco.innerHTML =
      trovati.length > 0
        ? `<div class="tc-lista">${trovati.map((v) => rigaVeicolo(v)).join('')}</div>`
        : nessunRisultato(cerca.value.trim(), filtro);
  };

  const impostaFiltro = (nuovo: Filtro) => {
    filtro = nuovo;
    for (const p of pulsanti) p.setAttribute('aria-pressed', String(p.dataset.filtro === filtro));
    disegna();
  };

  for (const p of pulsanti) {
    // Un secondo tocco sul filtro attivo torna a "tutti"
    p.addEventListener('click', () =>
      impostaFiltro(p.dataset.filtro === filtro ? 'TUTTI' : (p.dataset.filtro as Filtro)),
    );
  }
  cerca.addEventListener('input', disegna);
  elenco.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('[data-mostra-tutti]')) return;
    cerca.value = '';
    impostaFiltro('TUTTI');
    cerca.focus();
  });
  disegna();
}

function corrisponde(v: VeicoloInElenco, filtro: Filtro, oggi: string): boolean {
  switch (filtro) {
    case 'TUTTI':
      return true;
    case 'STAGIONE':
      return gommeFuoriStagione(v.stagioni, oggi);
    case 'RICONTROLLO':
      return daRicontrollare(v.ultimoControllo, oggi);
    default:
      return v.stato === filtro;
  }
}

/** Riga di un veicolo nell'elenco; `senzaCliente` per la scheda del cliente, dove il nome è già sopra. */
export function rigaVeicolo(v: VeicoloInElenco, senzaCliente = false): string {
  const veicolo = `${v.marca} ${v.modello}`.trim();
  const dettagli = [
    senzaCliente ? '' : v.cliente || 'Nessun cliente',
    v.ultimoControllo ? `controllo ${conData('del', v.ultimoControllo)}` : '',
  ].filter(Boolean);
  return `
    <a class="tc-lista__riga tc-veicolo-riga" href="/veicolo?id=${v.id}">
      <span class="tc-lista__testo">
        <span class="tc-veicolo-riga__titolo">
          <span class="tc-targa">${esc(formattaTarga(v.targa))}</span>
          ${veicolo ? `<span>${esc(veicolo)}</span>` : ''}
        </span>
        <small>${esc(dettagli.join(' · '))}</small>
      </span>
      ${
        v.stato
          ? badgeStato(v.stato)
          : `<span class="tc-stato tc-stato--nessuno">${icona(CircleDashed)}Nessun controllo</span>`
      }
    </a>`;
}

// Senza testo cercato, il messaggio dice quale filtro non ha trovato niente
const VUOTO_PER_FILTRO: Record<Filtro, string> = {
  TUTTI: 'Nessun veicolo',
  ROSSO: 'Nessun veicolo in questo stato',
  GIALLO: 'Nessun veicolo in questo stato',
  STAGIONE: 'Nessun veicolo con le gomme fuori stagione',
  RICONTROLLO: 'Nessun veicolo da ricontrollare',
};

/** `testo` è quello digitato (con `trim()`, non in minuscolo): si mostra così com'è. */
function nessunRisultato(testo: string, filtro: Filtro): string {
  return `
    <div class="tc-vuoto">
      <span class="tc-vuoto__icona">${icona(Search)}</span>
      <p class="tc-vuoto__titolo">
        ${testo ? `Nessun veicolo per «${esc(testo)}»` : VUOTO_PER_FILTRO[filtro]}
      </p>
      <p class="tc-vuoto__testo">
        ${
          testo
            ? 'Controlla la targa o prova con il cognome del cliente. Se il veicolo è nuovo, registralo con "Nuovo veicolo".'
            : 'Quando un veicolo rientra in questo filtro lo trovi qui.'
        }
      </p>
      <button type="button" class="btn btn-outline-light mt-3" data-mostra-tutti>
        Mostra tutti i veicoli
      </button>
    </div>`;
}
