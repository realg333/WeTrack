import { test, expect } from '@playwright/test';

test('Brazilian pricing and savings calculator reflect the selected terms', async ({ page }) => {
  await page.goto('/?lang=pt-BR');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Saiba quais campanhas.*dão lucro/,
  );
  const pricing = page.locator('#plano');
  await expect(pricing.locator('.lp-amount strong')).toHaveText('R$ 19,90');
  await expect(pricing.getByText('R$ 238,80 cobrados por ano.')).toBeVisible();
  await pricing.getByRole('button', { name: 'Mensal', exact: true }).click();
  await expect(pricing.locator('.lp-amount strong')).toHaveText('R$ 29,90');
  await expect(pricing.getByText('R$ 29,90 cobrados por mês.', { exact: true })).toBeVisible();

  const calculator = page.locator('#economia');
  await calculator.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(calculator.locator('dd')).toHaveText(['R$ 140,00', 'R$ 1.680,00', 'R$ 0,00']);
  await calculator.getByRole('combobox').selectOption('0.07');
  await expect(calculator.locator('dd')).toHaveText(['R$ 70,00', 'R$ 840,00', 'R$ 0,00']);
});

test('campaign demo updates its totals and the localized application form submits', async ({
  page,
}) => {
  await page.goto('/?lang=pl-PL');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sprawdź, które kampanie');
  const demo = page.locator('#demo');
  const original = await demo.locator('.lp-metrics dd').first().textContent();
  await demo.getByRole('combobox').selectOption('preview.retarget');
  await expect(demo.locator('.lp-metrics dd').first()).not.toHaveText(original);
  const form = page.locator('#acesso');
  await form
    .getByRole('textbox', { name: 'Służbowy adres e-mail' })
    .fill('media-buyer@example.com');
  await form.getByRole('textbox', { name: 'Zespół lub firma' }).fill('Example team');
  await form.getByRole('combobox').selectOption('PL');
  await form.getByRole('button', { name: 'Poproś o dostęp' }).click();
  await expect(form.getByRole('status')).toContainText('Otrzymaliśmy zgłoszenie.');
});

for (const width of [390, 1440]) {
  test(`landing fits ${width}px and links to the access request`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/?lang=en-US');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('actually make money');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toHaveAttribute(
      'href',
      '/app',
    );
    await page.getByRole('link', { name: 'Request access', exact: true }).last().click();
    await expect(page).toHaveURL(/#acesso$/);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/landing-${width}.png`, animations: 'disabled' });
  });
}

test('workspace paths and legacy dashboard hashes still open the dashboard', async ({ page }) => {
  for (const path of ['/app', '/login', '/#sales']) {
    await page.goto(path);
    await expect(page.getByRole('combobox', { name: 'Selecionar operação' })).toBeVisible();
  }
  await expect(page).toHaveURL(/\/app#sales$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Vendas', exact: true })).toBeVisible();
});
