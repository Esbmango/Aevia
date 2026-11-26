// Screenshot regression: every view, three dialogs and two special states, light and dark, at four widths,
// in Chinese (source) and English. English files are prefixed "en-".
import {test, expect, openHarness, gotoView, openQuickAdd, VIEWS, type Theme} from '../helpers';

const themes: Theme[] = ['light', 'dark'];
const languages = [
  {lang: 'zh-CN', prefix: '', edit: '编辑 写论文第二节初稿', remove: '删除 写论文第二节初稿'},
  {lang: 'en', prefix: 'en-', edit: 'Edit 写论文第二节初稿', remove: 'Delete 写论文第二节初稿'}
] as const;

for (const {lang, prefix, edit, remove} of languages) {
  for (const theme of themes) {
    test.describe(`${prefix}${theme}`, () => {
      for (const view of VIEWS) {
        test(`view ${view}`, async ({page}) => {
          await openHarness(page, {theme, lang});
          await gotoView(page, view);
          await expect(page).toHaveScreenshot(`${prefix}${theme}-${view}.png`, {fullPage: true});
        });
      }

      test('dialog quick add', async ({page}) => {
        await openHarness(page, {theme, lang});
        await openQuickAdd(page);
        await expect(page).toHaveScreenshot(`${prefix}${theme}-dialog-quick-add.png`);
      });

      test('dialog task editor', async ({page}) => {
        await openHarness(page, {theme, lang});
        await page.getByRole('button', {name: edit}).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page).toHaveScreenshot(`${prefix}${theme}-dialog-editor.png`);
      });

      test('dialog delete confirm', async ({page}) => {
        await openHarness(page, {theme, lang});
        await page.getByRole('button', {name: remove}).click();
        await expect(page.getByRole('alertdialog')).toBeVisible();
        await expect(page).toHaveScreenshot(`${prefix}${theme}-dialog-delete.png`);
      });

      test('state empty account', async ({page}) => {
        await openHarness(page, {theme, fixture: 'empty', lang});
        await expect(page).toHaveScreenshot(`${prefix}${theme}-empty-Today.png`, {fullPage: true});
      });

      test('state activity timer running', async ({page}) => {
        await openHarness(page, {theme, timer: true, lang});
        await expect(page.locator('.active-timer')).toBeVisible();
        await expect(page).toHaveScreenshot(`${prefix}${theme}-timer-Today.png`, {fullPage: true});
      });
    });
  }
}
