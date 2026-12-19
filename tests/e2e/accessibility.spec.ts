import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function openPage(page: Page, path: string, testId: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  const heading = page.locator(`[data-testid="${testId}"]`)
  await heading.waitFor()
  await expect(heading).toHaveCSS('opacity', '1')
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([])
}

test.describe('Accessibility Audits', () => {
  test('dashboard has no serious accessibility violations', async ({ page }) => {
    await openPage(page, '/dashboard/', 'dashboard-title')
    await expect(page.getByText('+20.1%')).toHaveCount(0)
    await expect(page.getByText('+5.2%')).toHaveCount(0)
    await expect(page.getByText('No farm sensors are connected.')).toBeVisible()
    await expectNoAxeViolations(page)
  })

  test('inventory page has no serious accessibility violations', async ({ page }) => {
    await openPage(page, '/inventory/', 'inventory-title')
    await expectNoAxeViolations(page)
  })

  test('sales page has no serious accessibility violations', async ({ page }) => {
    await openPage(page, '/sales/', 'sales-title')
    await expectNoAxeViolations(page)
  })

  test('activities page has no serious accessibility violations', async ({ page }) => {
    await openPage(page, '/activities/', 'activities-title')
    await expectNoAxeViolations(page)
  })

  test('poultry page has no serious accessibility violations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/poultry/')
    await expect(page.getByRole('heading', { name: 'Poultry records' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('Do not enter real farm records')
    await expectNoAxeViolations(page)
  })

  test('inventory headings stay in order', async ({ page }) => {
    await openPage(page, '/inventory/', 'inventory-title')
    const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((nodes) =>
      nodes.map((node) => Number(node.tagName.slice(1))),
    )
    expect(levels[0]).toBe(1)
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i]).toBeLessThanOrEqual(levels[i - 1] + 1)
    }
  })

  test('inventory buttons have an accessible name', async ({ page }) => {
    await openPage(page, '/inventory/', 'inventory-title')
    const buttons = page.locator('button')
    const count = await buttons.count()
    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i)
      const name = (await button.getAttribute('aria-label')) || (await button.textContent())
      expect(name?.trim()).toBeTruthy()
    }
  })

  test('keyboard focus can move through the inventory page', async ({ page }) => {
    await openPage(page, '/inventory/', 'inventory-title')
    await page.keyboard.press('Tab')
    await expect(page.locator(':focus')).toBeVisible()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator(':focus')).toBeVisible()
  })

  test('reduced motion shortens transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openPage(page, '/inventory/', 'inventory-title')
    const duration = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.transition = 'opacity 1s'
      document.body.appendChild(probe)
      const value = getComputedStyle(probe).transitionDuration
      probe.remove()
      return value
    })
    const milliseconds = duration.endsWith('ms') ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1000
    expect(milliseconds).toBeLessThan(1)
  })

  test('inventory form labels the name field and reports a missing name', async ({ page }) => {
    await openPage(page, '/inventory/', 'inventory-title')
    await page.getByRole('button', { name: 'Add New Item' }).click()
    await expect(page.locator('label[for="name"]')).toBeVisible()
    await expect(page.getByTestId('item-name')).toHaveAttribute('id', 'name')
    await page.getByTestId('submit-button').click()
    await expect(page.getByTestId('name-error')).toBeVisible()
  })
})
