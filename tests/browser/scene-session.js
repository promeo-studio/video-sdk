// Open the local Player example with ?scenes=1, then run
// playwright-cli run-code --filename=tests/browser/scene-session.js
async (page) => {
  const account = "**/api/community/account";
  const respond = (route) => route.fulfill({ json: { actorId: "fixture" } });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const next = button("下一页");
  const ready = page.getByText("下一页已解锁", { exact: true });
  const check = async (expected) => {
    if (await next.isEnabled() !== expected || await ready.isVisible() !== expected)
      throw new Error("Next and its hint must agree with the completion requirements");
  };
  await page.route(account, respond);
  try {
    await page.reload();
    await next.click();
    for (const stop of [29, 89]) {
      await button("播放").click();
      await page.waitForFunction((at) => document.querySelector(".promeo-seek")?.valueAsNumber === at, stop);
    }
    await check(false);
    await page.getByRole("button", { name: /对照样本与参考答案/ }).click();
    await next.click();
    await button("完成并返回").click();
    await ready.waitFor();
    await check(true);

    // A final screenshot misses login cards mounted for a single render.
    await page.evaluate(() => {
      window.authFlashes = 0;
      const observer = new MutationObserver((records) => {
        for (const { addedNodes } of records) for (const el of addedNodes) {
          const panel = ".pr-auth,.pr-loading,.pr-video-locked";
          if (el.matches?.(panel) || el.querySelector?.(panel)) window.authFlashes++;
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await next.click();
    const text = page.getByRole("textbox");
    await text.fill("本周观察了三次");
    await check(false);
    await page.getByRole("radio").first().check();
    await check(true);
    await text.fill(" ");
    await check(false);
    await text.fill("本周观察了三次");
    await next.click();
    await button("完成").waitFor();
    await button("上一页").click();
    if (await text.inputValue() !== "本周观察了三次") throw new Error("Lost answer on return");
    await check(true);
    if (await page.evaluate(() => window.authFlashes)) throw new Error("Login flashed between pages");
  } finally {
    await page.unroute(account, respond);
  }
}
