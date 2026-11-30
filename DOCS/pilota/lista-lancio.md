# Lista di controllo del lancio

Pagina per Davide. **Bozza**: spunta le caselle nell'ordine; ogni voce rimanda al documento da seguire.
Le voci D3, D5, D7, D9, D10 e D11 sono le azioni che gli agenti ti hanno lasciato da fare.
Nessun dato reale qui.
Il piano generale è in [`piano-pilota.md`](piano-pilota.md).

## Prima di creare l'officina (Fase 6 — Pilota)

- [ ] **Dominio e email (D3).** Scegli e compra il dominio di TyreCare (verifica prima che il marchio sia
  libero) e passalo agli agenti. Serve per accendere le
  email di riserva (P23). Una volta sola. Guida: [`../PLAN.md`](../PLAN.md) §7 (domanda sul nome); poi
  segui i passi in [`email-dominio.md`](email-dominio.md); gli agenti riprendono dopo (T076, T210).
- [ ] **Dati del titolare (D5).** Scrivi ragione sociale, indirizzo, partita IVA e contatti di chi è
  titolare del trattamento, così le bozze legali non hanno più `[DA COMPLETARE]` sui tuoi dati. Una volta
  sola. Guida: [`../legale/README.md`](../legale/README.md).
- [ ] **Revisione legale (D7).** Dai al consulente le bozze e le sue domande; correggi i testi con le sue
  risposte. Una volta sola. Guida: [`../legale/README.md`](../legale/README.md) → "Domande per il
  consulente" e "Da fare prima del lancio".
- [ ] **Decisioni da confermare.** Sono in
  `progetti/tyrecare/decisioni-rimandate.md` nel repository ai-org (le voci R, dalla più recente in
  cima): leggile e conferma o cambia. Una volta sola.
- [ ] **DPA firmato.** Fai firmare all'officina l'accordo sul trattamento dei dati, nella versione rivista.
  Documento: [`../legale/dpa-officine.md`](../legale/dpa-officine.md). Una volta per officina.
  Senza, niente dati veri dei clienti.
- [ ] **Account ADMIN in produzione (D9).** Rendi amministratore il tuo account nel progetto Supabase di
  produzione, così usi la pagina "Officine da attivare" senza scrivere SQL ogni volta:
  1. registrati nell'app pubblicata con la tua email;
  2. Supabase → progetto di produzione → Authentication → Users: copia l'UID del tuo account;
  3. SQL Editor: `update public.profiles set ruolo = 'ADMIN' where id = '<UID del tuo account>';`
  4. esci e rientra: nel Profilo compare "Officine da attivare".
- [ ] **Procedura per le violazioni.** Una volta sola: rileggi e completa contatti e termini. Documento:
  [`../legale/procedura-violazioni.md`](../legale/procedura-violazioni.md).
- [ ] **Registro degli accessi.** Una volta sola: tienilo pronto per annotare quando entri nei dati
  dell'officina.
  Documento: [`../legale/registro-accessi.md`](../legale/registro-accessi.md).
- [ ] **Copie di sicurezza provate.** Una volta sola: fai una copia a mano e prova il ripristino in locale.
  Documento: [`copie-di-sicurezza.md`](copie-di-sicurezza.md).
- [ ] **Dati del fornitore nell'app.** Una volta sola. Dai agli agenti i dati veri: compileranno i segnaposto
  di `DATI_FORNITORE` in `packages/shared/src/fornitore.ts`, che sono sette: `nome`, `indirizzo`,
  `partitaIva`, `registroImprese`, `emailContatti`, `emailPrivacy` e `pec`. Servono **due email** (possono
  coincidere): `emailContatti` compare nei termini di servizio (`/termini`: contatti, disdetta, chiusura
  dell'account, reclami); `emailPrivacy` nell'informativa (`/privacy`: richieste sui dati personali e
  cancellazione) e nella cookie policy (`/cookie`). Finché ne manca anche uno solo, le tre pagine legali
  mostrano un avviso. In più `CONTATTO_EMAIL` in `packages/shared/src/contatti.ts`: la casella a cui le
  officine scrivono per attivare, rinnovare o cambiare l'abbonamento (pagina «Abbonamento») e per la
  disdetta (pagina «Per le officine»); oggi è il segnaposto `info@tyrecare.it`, da confermare.
  Come per i dati di D5.
- [ ] **Demo per LA SANTI GOMME.** Da fare dopo D10 (voce nella sezione sotto): la demo vuole il database
  pubblicato. Una volta sola, prima di mostrare l'app al titolare.
  Documento: [`demo-la-santi.md`](demo-la-santi.md).

## Avvio con LA SANTI GOMME (Fase 6 — Pilota)

- [ ] **Database e funzioni pubblicati (D10).** Porta sul cloud le migrazioni e le funzioni dell'ultimo
  treno unito, così l'app pubblicata da Vercel non è più avanti del database. Da rifare dopo ogni treno che
  cambia `supabase/`. Guida: [`pubblicazione.md`](pubblicazione.md).
- [ ] **Impostazioni di sicurezza sul cloud (D11).** Una volta sola, dopo D10 e prima di invitare il
  titolare. Dal pannello di Supabase e di Vercel:
  1. `db_pre_request`, solo se `db push` (D10) stampa il warning: comando in `SICUREZZA.md`;
  2. *Authentication → Multi-Factor*: TOTP attivo;
  3. *Authentication → Password*: minimo 10, lettere minuscole, maiuscole e numeri, protezione dalle
     password trapelate e riautenticazione per il cambio password (se disponibili);
  4. cancellare le funzioni `stripe-*`, i segreti `STRIPE_*` e il webhook su Stripe;
  5. aprire `/admin` e registrare la tua app di autenticazione (QR);
  6. Vercel: `VITE_SUPABASE_ANON_KEY` anche in *Preview*; sull'anteprima controlla la console (la CSP non
     deve bloccare accesso, push, «Vicino a me»).

  Guide: [`../SICUREZZA.md`](../SICUREZZA.md) → "Da fare a mano sul cloud" (punti 2–7) e
  [`sicurezza-account.md`](sicurezza-account.md).
- [ ] **Officina creata.** Account del titolare e officina in produzione. Documento:
  [`crea-officina.md`](crea-officina.md).
- [ ] **Officina attivata**, dopo il DPA firmato: da admin, voce "Officine da attivare" del Profilo
  (oppure l'`update` di [`crea-officina.md`](crea-officina.md), punto 4). Prima i clienti non la vedono.
- [ ] **Import dei dati dell'officina.** Con il titolare, clienti e veicoli dal gestionale. Documento:
  [`guida-avvio.md`](guida-avvio.md) passo 4; dettagli in [`guida-officina.md`](guida-officina.md) §5.
- [ ] **Primo cliente invitato** e collegato (ha accettato l'invito). Documento:
  [`guida-avvio.md`](guida-avvio.md) passo 6.
- [ ] **Incontro di avvio fatto** e telefonata settimanale fissata. Documento:
  [`piano-pilota.md`](piano-pilota.md) §4–5. Per i numeri da annotare ogni settimana: **Profilo →
  Andamento del pilota**, periodo «Settimana scorsa» ([`piano-pilota.md`](piano-pilota.md) §3); i totali
  di fine pilota sono in §6.

## Solo per la Fase 7 — Commerciale

- [ ] **Abbonamenti a mano.** Nell'app non ci sono pagamenti (decisione del 2026-11-13): ricevuto il
  bonifico di un'officina, apri **Profilo → Pannello di amministrazione → Officine**, entra nella scheda
  dell'officina e registra l'installazione pagata e il rinnovo (un mese o un anno). Prima conferma
  l'indirizzo email di contatto (`CONTATTO_EMAIL` in `packages/shared/src/contatti.ts`).
