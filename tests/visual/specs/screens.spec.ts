// Screenshot regression: every view, three dialogs and two special states, light and dark, at four widths.
import {test, expect, openHarness, gotoView, openQuickAdd, VIEWS, type Theme} from '../helpers';

const themes: Theme[] = ['light', 'dark'];

for (const theme of themes) {
  test.describe(`${theme}`, () => {
    for (const view of VIEWS) {
      test(`view ${view}`, async ({page}) => {
        await openHarness(page, {theme});
        await gotoView(page, view);
        await expect(page).toHaveScreenshot(`${theme}-${view}.png`, {fullPage: true});
      });
    }

    test('dialog quick add', async ({page}) => {
      await openHarness(page, {theme});
      await openQuickAdd(page);
      await expect(page).toHaveScreenshot(`${theme}-dialog-quick-add.png`);
    });

    test('dialog task editor', async ({page}) => {
      await openHarness(page, {theme});
      await page.getByRole('button', {name: '编辑 写论文第二节初稿'}).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page).toHaveScreenshot(`${theme}-dialog-editor.png`);
    });

    test('dialog delete confirm', async ({page}) => {
      await openHarness(page, {theme});
      await page.getByRole('button', {name: '删除 写论文第二节初稿'}).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page).toHaveScreenshot(`${theme}-dialog-delete.png`);
    });

    test('state empty account', async ({page}) => {
      await openHarness(page, {theme, fixture: 'empty'});
      await expect(page).toHaveScreenshot(`${theme}-empty-Today.png`, {fullPage: true});
    });

    test('state activity timer running', async ({page}) => {
      await openHarness(page, {theme, timer: true});
      await expect(page.locator('.active-timer')).toBeVisible();
      await expect(page).toHaveScreenshot(`${theme}-timer-Today.png`, {fullPage: true});
    });
  });
}
