import { expect, test } from '@playwright/test';

test('a connected advertiser can select a Page and read its posts in English', async ({ page }) => {
  await page.route(/\/api\/integrations\?project=workspace$/, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.meta.connected = true;
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/meta/pages?project=workspace', (route) =>
    route.fulfill({ json: { pages: [{ id: '123', name: 'Review Page' }] } }),
  );
  await page.route('**/api/meta/pages/123/posts?project=workspace', (route) =>
    route.fulfill({
      json: {
        posts: [
          {
            id: '123_1',
            message: 'Back to school',
            created_at: '2026-12-01T12:00:00Z',
            permalink: 'https://www.facebook.com/review/posts/1',
            shares: 4,
          },
        ],
      },
    }),
  );
  await page.goto('/app?lang=en');
  await page.getByRole('combobox', { name: 'Select operation' }).selectOption('workspace');
  await page.getByRole('button', { name: 'Integrations', exact: true }).click();
  const pages = page.getByRole('region', { name: 'Facebook Pages' });
  await pages.getByRole('button', { name: 'Load Pages' }).click();
  await pages.getByRole('combobox', { name: 'Select a Facebook Page' }).selectOption('123');
  const post = pages.getByRole('row', { name: /Back to school/ });
  await expect(post.getByRole('cell', { name: '4', exact: true })).toBeVisible();
  await expect(post.getByRole('link', { name: 'View on Facebook' })).toHaveAttribute(
    'href',
    'https://www.facebook.com/review/posts/1',
  );
});
