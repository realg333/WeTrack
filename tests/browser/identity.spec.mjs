import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { dateKey } from '../../server/domain.mjs';
import { alpha, beta, member, owner, startIdentityFixture } from '../fixtures/identity.mjs';

test('individual login selects the authorized workspace and clears old dashboard data on logout', async ({
  page,
}) => {
  const fixture = await startIdentityFixture();
  let web;
  try {
    fixture.addWorkspace(alpha, 'Operação Alfa');
    await fixture.migrate();
    fixture.addWorkspace(beta, 'Operação Beta');
    await fixture.addMember();
    const sale = fixture.db.prepare(
      `INSERT INTO sales(id,project_id,external_id,product,amount,status,created_at,day)
       VALUES(?,?,?,?,?,'approved',?,?)`,
    );
    for (const [workspace, product, amount] of [
      [alpha, 'Produto exclusivo Alfa', 37],
      [beta, 'Produto exclusivo Beta', 81],
    ])
      sale.run(
        workspace,
        workspace,
        workspace,
        product,
        amount,
        new Date().toISOString(),
        dateKey(),
      );

    const api = await fixture.start(true);
    web = await createServer({
      server: { host: '127.0.0.1', port: 0, proxy: { '/api': api.base } },
    });
    await web.listen();
    const origin = web.resolvedUrls.local[0];
    await page.goto(new URL('/app#integrations', origin).href);

    async function login(account, forbidden) {
      await page.getByLabel('E-mail').fill(account.email);
      await page.getByLabel('Senha', { exact: true }).fill(account.password);
      const dashboardRequests = [];
      const trackDashboard = (request) => {
        if (request.url().includes('/api/dashboard?')) dashboardRequests.push(request.url());
      };
      page.on('request', trackDashboard);
      await page.getByRole('button', { name: 'Entrar no workspace' }).click();
      await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Integrações', exact: true })).toHaveCount(0);
      return () => {
        page.off('request', trackDashboard);
        expect(dashboardRequests.length).toBeGreaterThan(0);
        expect(
          dashboardRequests.every((url) => new URL(url).searchParams.get('project') !== forbidden),
        ).toBe(true);
      };
    }

    const finishOwner = await login(owner, beta);
    const selector = page.getByRole('combobox', { name: 'Selecionar operação' });
    await expect(selector).toHaveValue(alpha);
    await expect(selector.locator('option')).toHaveText(['Operação Alfa']);
    await expect(page.getByText('Produto exclusivo Alfa')).toBeVisible();
    await expect(page.getByText('Produto exclusivo Beta')).toHaveCount(0);
    finishOwner();
    expect(
      (await page.request.get(new URL(`/api/dashboard?project=${beta}`, origin).href)).status(),
    ).toBe(404);
    await page.evaluate((stale) => localStorage.setItem('wt_project', stale), alpha);
    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await expect(page.getByLabel('E-mail')).toBeVisible();

    const finishMember = await login(member, alpha);
    await expect(selector).toHaveValue(beta);
    await expect(selector.locator('option')).toHaveText(['Operação Beta']);
    await expect(page.getByText('Produto exclusivo Beta')).toBeVisible();
    await expect(page.getByText('Produto exclusivo Alfa')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Exportar relatório' })).toHaveCount(0);
    finishMember();
    expect(
      (await page.request.get(new URL(`/api/dashboard?project=${alpha}`, origin).href)).status(),
    ).toBe(404);
  } finally {
    await web?.close();
    await fixture.close();
  }
});
