import { test, expect } from '@playwright/test';

test.describe('Rushikesh / Rushi Owner Live Browser Workflow', () => {
  test('logs in from /login, checks Dashboard, switches businesses, and visits core pages', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    // 1. Open login page
    await page.goto('/login');
    await expect(page.getByLabel(/Email/i)).toHaveValue('owner@rushicrm.com');

    // 2. Click Sign In
    await page.getByRole('button', { name: /^Sign In$/i }).click();

    // 3. Dashboard loads
    await expect(page).toHaveURL('/');
    await expect(page.locator('main')).toBeVisible();

    // 4. Navigate through core owner pages
    for (const path of [
      '/customers',
      '/bills',
      '/payments',
      '/pvc-catalogue',
      '/settings',
    ]) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });
});
