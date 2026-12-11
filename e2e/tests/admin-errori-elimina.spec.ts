import { expect, test } from '@playwright/test';
import { accedi, entra, unico } from './aiuti';

test('l’amministratore elimina un gruppo di errori', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const messaggio = `Errore da eliminare ${unico()}`;

  // Un cliente, su una pagina già disegnata, provoca un errore non gestito: l'app lo segnala da sola
  await accedi(page, 'cliente@tyrecare.test');
  await page.goto('/profilo');
  await expect(page.getByRole('link', { name: 'Modifica i tuoi dati' })).toBeVisible();
  await page.evaluate((m) => {
    setTimeout(() => {
      throw new Error(m);
    });
  }, messaggio);

  // L'amministratore lo trova (l'invio è asincrono: si ricarica finché compare)
  const admin = await entra(browser, 'admin@tyrecare.test');
  await admin.goto('/profilo');
  await admin.getByRole('link', { name: "Errori dell'app" }).click();
  await expect(admin).toHaveURL(/\/admin\/errori/);
  await expect(admin.getByRole('heading', { level: 1, name: "Errori dell'app" })).toBeVisible();
  const voce = admin.locator('summary').filter({ hasText: messaggio });
  await expect(async () => {
    await admin.reload();
    await expect(voce).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });

  // Apre il gruppo e lo elimina, confermando nel dialogo
  await voce.click();
  await admin
    .locator('details[open]')
    .getByRole('button', { name: 'Elimina questi errori' })
    .click();
  const dialogo = admin.getByRole('dialog');
  await expect(dialogo.getByText('Eliminare questi errori?')).toBeVisible();
  await expect(dialogo).toContainText(
    `Elimini tutte le segnalazioni di «${messaggio}», anche quelle più vecchie di 30 giorni? Non si possono recuperare.`,
  );
  await dialogo.getByRole('button', { name: 'Elimina', exact: true }).click();

  // Il focus va al titolo; solo a pagina ridisegnata si controlla che il gruppo non ci sia più
  await expect(admin.getByRole('heading', { level: 1, name: "Errori dell'app" })).toBeFocused();
  await expect(admin.getByRole('status').filter({ hasText: 'segnalazion' })).toHaveText(
    'Eliminata 1 segnalazione.',
  );
  await expect(voce).toHaveCount(0);

  // L'eliminazione è definitiva: anche dopo il ricaricamento (pagina disegnata = titolo visibile)
  await admin.reload();
  await expect(admin.getByRole('heading', { level: 1, name: "Errori dell'app" })).toBeVisible();
  await expect(voce).toHaveCount(0);
});
