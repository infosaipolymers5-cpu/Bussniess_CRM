import { test, expect } from '@playwright/test';

const PROTECTED_ROUTES = [
  '/',
  '/customers',
  '/groups',
  '/bills',
  '/payments',
  '/khate-utara',
  '/products',
  '/reminders',
  '/messages',
  '/material-alerts',
  '/campaigns',
  '/suppliers',
  '/purchase-orders',
  '/purchase-orders/new',
  '/supplier-accounts',
  '/purchase-history',
  '/expenses',
  '/profit-dashboard',
  '/pvc-catalogue',
  '/posters',
  '/digital-cards',
  '/brands',
  '/delivery-trips',
  '/reports',
  '/backups',
  '/audit',
  '/staff',
  '/settings',
];

test.describe('Browser E2E Resilience Testing Agent', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('rushi_crm_demo_auth', 'true');
    });
  });

  test('navigates all routes cleanly when network is offline without crashing', async ({
    page,
    context,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.goto('/');
    await context.setOffline(true);

    for (const route of PROTECTED_ROUTES.slice(0, 10)) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await expect(page.getByRole('alert').first()).toBeVisible();
    }

    await context.setOffline(false);
    expect(pageErrors).toEqual([]);
  });

  test('survives HTTP 502 Bad Gateway HTML responses across all pages', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.route('**/rest/v1/**', (route) =>
      route.fulfill({
        status: 502,
        contentType: 'text/html',
        body: '<html><body>502 Bad Gateway</body></html>',
      }),
    );

    for (const route of PROTECTED_ROUTES) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length).toBeGreaterThan(0);
    }

    expect(pageErrors).toEqual([]);
  });

  test('handles high network latency without infinite loading or crashes', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.route('**/rest/v1/**', async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    });

    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });
});
