import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const width of [360, 768, 1440]) {
  test(`landing page fits a ${width}px viewport and keeps its routes usable`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Small agents.Big ideas.');
    await expect(page.getByRole('img', { name: /Original pixel landscape/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('.equipment-card')).toHaveCount(6);
    await expect(page.locator('.start-card')).toHaveCount(3);
    const accessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(accessibility.violations).toEqual([]);

    // Validate the links against the actual production preview, including its base path.
    const links = await page.locator('main a[href]').evaluateAll((anchors) =>
      [...new Set(anchors.map((a) => a.href).filter((href) =>
        href.startsWith(location.origin) && !new URL(href).hash))]);
    for (const href of links) {
      expect((await request.get(href)).status(), href).toBe(200);
    }

    await page.getByRole('link', { name: 'Let’s build something' }).click();
    await expect(page).toHaveURL(/#start$/);
    await expect(page.getByRole('button', { name: 'Copy install commands' })).toBeInViewport();
  });
}

test('install copy failure is announced and the commands remain selectable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { throw new Error('Permission denied'); } },
      configurable: true,
    });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Copy install commands' }).click();
  await expect(page.getByRole('status')).toContainText('Clipboard unavailable');
  await expect(page.locator('#install-commands')).toContainText('npm run dev:link');
  await expect(page.locator('#copy-install')).toHaveText('Try again');
});

test('keyboard skip link reaches main content and motion preferences are respected', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await expect(page.locator('.mission')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.reveal').first()).toHaveCSS('opacity', '1');
});

test('mobile menu connects the landing page to the existing documentation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const menu = page.getByRole('button', { name: 'Toggle navigation menu' });
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Docs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Installation');
  await expect(page.locator('.lemmings-home')).toHaveCount(0);
  await page.getByRole('link', { name: 'Lemmings', exact: true }).click();
  await expect(page.locator('.mission')).toBeVisible();
});

test('homepage content and documentation remain available without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(baseURL);
  await expect(page.locator('.reveal').first()).toHaveCSS('opacity', '1');
  await page.getByRole('link', { name: /01 \/ START HERE/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Installation');
  await context.close();
});
