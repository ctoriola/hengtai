// Render guide.html to PDF (and optional page previews) with Playwright.
//   node render_guide.js ../Hengtai-Raytech-Brand-Guide.pdf [previewDir]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = path.resolve(process.argv[2] || '../Hengtai-Raytech-Brand-Guide.pdf');
  const previews = process.argv[3];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1123, height: 794 } });
  await page.goto('file://' + path.resolve(__dirname, 'guide.html'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: out, width: '297mm', height: '210mm', printBackground: true, preferCSSPageSize: true });
  if (previews) {
    await page.emulateMedia({ media: 'print' });
    const n = await page.locator('section.page').count();
    for (let i = 0; i < n; i++) {
      await page.locator('section.page').nth(i).screenshot({ path: path.join(previews, `p${String(i + 1).padStart(2, '0')}.png`) });
    }
  }
  await browser.close();
  console.log('wrote', out);
})();
