// Open the Player example with ?scenes=1 in a foreground Playwright tab, then
// run playwright-cli run-code --filename=tests/browser/scene-clock.js
async (page) => {
  await page.reload();
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("下一页").click();
  await button("显示目录").click();

  // This sample needs no MP4 or account. Its 30 fps clock must keep running
  // at real time while the open directory updates on almost every frame.
  const results = [];
  for (const [from, to, percent] of [[0, 29, "15%"], [29, 89, "50%"]]) {
    const start = await button("播放").evaluate((el) => {
      const now = performance.now();
      el.click();
      return now;
    });
    await page.waitForFunction((frame) =>
      document.querySelector(".promeo-seek")?.valueAsNumber === frame &&
      document.querySelector(".promeo-play")?.ariaLabel === "播放",
      to, { timeout: 5000 });
    const elapsed = await page.evaluate((start) => performance.now() - start, start);
    const progress = await page.locator('.pr-directory [aria-current="page"] small').textContent();
    const expected = (to - from) * 1000 / 30;
    if (Math.abs(elapsed - expected) > 300 || progress !== percent) {
      throw new Error(`Frames ${from}–${to} took ${elapsed}ms with progress ${progress}, expected ${expected}ms and ${percent}`);
    }
    results.push({ from, to, elapsed, progress });
  }
  return results;
}
