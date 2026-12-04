import { expect, test } from '@playwright/test';
import { accedi, entra, nuovoAccountCliente, partitaIvaUnica, unico } from './aiuti';

test('l’amministratore sospende un’officina con un motivo: il titolare lo legge nell’avviso', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const ragioneSociale = `Gomme Sospesa ${unico()}`;
  const motivo = `Prova ${unico()}`;

  // Un account nuovo registra la sua officina dal modulo (resta in attesa)
  await accedi(page, await nuovoAccountCliente('Marta'));
  await page.goto('/officina/registra');
  await page.getByLabel('Ragione sociale').fill(ragioneSociale);
  await page.getByLabel('Partita IVA').fill(partitaIvaUnica());
  await page.getByLabel('Città').fill('Torino');
  await page.getByRole('button', { name: 'Invia la richiesta' }).click();
  await expect(page.getByText('Officina in attesa')).toBeVisible();

  // L'amministratore la trova dal Profilo e la attiva
  const admin = await entra(browser, 'admin@tyrecare.test');
  await admin.goto('/profilo');
  await admin.getByRole('link', { name: /Officine da attivare/ }).click();
  await expect(admin).toHaveURL(/\/admin\/officine/);
  const riga = admin.locator('.tc-lista__riga').filter({ hasText: ragioneSociale });
  await expect(riga).toBeVisible();
  await riga.getByRole('button', { name: 'Attiva' }).click();
  const dialogoAttiva = admin.getByRole('dialog');
  await expect(
    dialogoAttiva.getByText(
      `Attivare «${ragioneSociale}»? Diventa visibile ai clienti: fallo dopo la firma del DPA.`,
    ),
  ).toBeVisible();
  await dialogoAttiva.getByRole('button', { name: 'Attiva' }).click();
  await expect(riga.locator('.tc-stato')).toHaveText('Attiva');

  // Sospendi con un motivo: l'officina resta SOSPESA, così non è visibile agli altri test
  await riga.getByRole('button', { name: 'Sospendi' }).click();
  const dialogo = admin.getByRole('dialog');
  await expect(
    dialogo.getByText(`Sospendere «${ragioneSociale}»? Non sarà più visibile ai clienti.`),
  ).toBeVisible();
  await dialogo.getByLabel('Motivo (facoltativo)').fill(motivo);
  await dialogo.getByRole('button', { name: 'Sospendi' }).click();
  await expect(riga.locator('.tc-stato')).toHaveText('Sospesa');

  // Il titolare (contesto originale) legge l'avviso con il motivo nelle notifiche
  await page.goto('/notifiche');
  await expect(page.getByText('La tua officina è sospesa')).toBeVisible();
  await expect(
    page.getByText(
      `${ragioneSociale} non è più visibile ai clienti. Per domande scrivici con «Invia un commento». Motivo: ${motivo}`,
    ),
  ).toBeVisible();
});
