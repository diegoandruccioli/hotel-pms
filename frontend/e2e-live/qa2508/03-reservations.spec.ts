import { test, expect } from '@playwright/test';
import { ConsoleGuard } from './support/consoleGuard';

// Blocco 3 — Reservations area, real backend. Selector patterns (aria-label
// "Delete {id}", check-in-btn-{id} testid, dialog Confirm button) confirmed
// against frontend/e2e/reservations.spec.ts (the mocked suite) and
// Reservations.tsx/ActionsCell.
test.describe('Blocco 3 — Reservations', () => {
  test('list loads, search filters, new-reservation navigates', async ({ page }) => {
    const guard = new ConsoleGuard(page, { role: 'admin', locale: 'it' });
    await page.goto('/reservations');
    await page.getByRole('heading', { name: /prenotazioni|reservations/i }).waitFor();
    guard.checkpoint('reservations list loaded');

    const search = page.getByRole('searchbox');
    await search.fill('zzz-no-such-guest-zzz');
    await page.waitForTimeout(500);
    // With a search active the table gives way to an empty state offering a way out.
    await expect(page.getByTestId('reservations-show-all-btn')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(0);
    guard.checkpoint('search with no matches shows empty state, no crash');
    await search.fill('');

    await page.getByRole('button', { name: /nuova prenotazione|new reservation/i }).click();
    await expect(page).toHaveURL(/\/reservations\/new/);
    guard.checkpoint('new-reservation navigates');
  });

  test('create a reservation end-to-end via the UI, then delete it', async ({ page }) => {
    const guard = new ConsoleGuard(page, { role: 'admin', locale: 'it' });
    await page.goto('/reservations/new');
    await page.getByRole('heading', { name: /nuova prenotazione|new reservation/i }).waitFor();
    guard.checkpoint('reservation form loaded');

    const dateInputs = page.locator('input[type=date]');
    const inDate = new Date();
    inDate.setMonth(inDate.getMonth() + 4);
    const outDate = new Date(inDate);
    outDate.setDate(outDate.getDate() + 2);
    const fmt = (d: Date) => d.toISOString().split('T')[0];
    await dateInputs.nth(0).fill(fmt(inDate));
    await dateInputs.nth(1).fill(fmt(outDate));
    const nextBtn = page.getByRole('button', { name: /^(avanti|next)$/i });
    await nextBtn.click();

    // Any AVAILABLE room, not a hardcoded "101" — RoomButton disables the
    // tile via the `disabled` attribute exactly when occupied
    // (RoomSelection.tsx), so this never picks an unclickable one, unlike a
    // fixed room number that other specs sharing the seed data may have left
    // dirty/occupied (see REPORT.md "Nota operativa").
    const roomTile = page.locator('.md\\:grid-cols-4 > button:not([disabled])').first();
    await expect(roomTile).toBeVisible({ timeout: 8000 });
    await roomTile.click();
    guard.checkpoint('room selected');
    await nextBtn.click();

    await page.getByPlaceholder(/cerca ospite|search guest/i).fill('Qa Round');
    await page.waitForTimeout(500);
    const suggestion = page.getByRole('button', { name: /qa round/i }).first();
    await expect(suggestion).toBeVisible({ timeout: 5000 });
    await suggestion.click();
    guard.checkpoint('guest selected');
    await nextBtn.click();

    const confirmBtn = page.getByRole('button', { name: /conferma prenotazione|confirm reservation/i });
    await expect(confirmBtn).toBeEnabled({ timeout: 5000 });
    await confirmBtn.click();
    await expect(page).toHaveURL(/\/reservations$/, { timeout: 8000 });
    guard.checkpoint('reservation created, redirected to list');

    // Clean up: delete the reservation we just created (CONFIRMED is deletable).
    await page.getByRole('searchbox').fill('Qa Round');
    await page.waitForTimeout(500);
    // Delete sits in the row's "Actions for <guest>" menu, not as a standalone button.
    // Other fixture reservations of the same guest may be listed too: pick ours by its check-in date
    // (the cell reads M/D/YYYY or D/M/YYYY, padded or not, depending on the UI language).
    const [y, m, d] = fmt(inDate).split('-').map(Number);
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateText = new RegExp(`^(${m}/${d}/${y}|${d}/${m}/${y}|${pad(d)}/${pad(m)}/${y})$`);
    const ourRow = page.locator('tbody tr').filter({ has: page.getByRole('cell', { name: dateText }) });
    await expect(ourRow).toHaveCount(1, { timeout: 10000 });
    const actionsButton = ourRow.getByRole('button', { name: /^(Azioni per|Actions for) / });
    await expect(actionsButton).toBeVisible({ timeout: 5000 });
    await actionsButton.click();
    await page.getByRole('menuitem', { name: /^(Elimina|Delete)$/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /^(elimina prenotazione|delete reservation)$/i }).click();
    await expect(dialog).not.toBeVisible({ timeout: 5000 });
    guard.checkpoint('reservation deleted');
  });
});
