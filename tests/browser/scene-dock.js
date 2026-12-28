// Open the local Player example with ?scenes=1, then run
// playwright-cli run-code --filename=tests/browser/scene-dock.js
async (page) => {
  await page.reload();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const grip = button("移动课程面板");
  const workspace = page.locator(".pr-panels");
  const sheet = page.locator(".pr-sheet");
  const preview = page.locator(".pr-preview");
  await button("下一页").click();
  await button("显示目录").click();
  const start = async (x, y) => {
    const box = await workspace.boundingBox();
    const handle = await grip.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 6 });
  };
  for (const [x, y, side] of [[0.1, 0.5, "left"], [0.5, 0.1, "top"], [0.9, 0.5, "right"], [0.5, 0.9, "bottom"]]) {
    await start(x, y);
    if (await preview.getAttribute("data-side") !== side) throw new Error("Wrong target: " + side);
    const expected = await preview.locator("div").boundingBox();
    await page.mouse.up();
    await preview.waitFor({ state: "detached" });
    const actual = await sheet.boundingBox();
    if (Object.keys(actual).some((key) => Math.abs(actual[key] - expected[key]) > 1))
      throw new Error("Preview and final Sheet differ: " + side);
    const handle = await grip.boundingBox();
    if (Math.abs(handle.x + handle.width - actual.x - actual.width) > 16 || Math.abs(handle.y - actual.y) > 16)
      throw new Error("Handle left the top-right corner: " + side);
  }
  await start(0.5, 0.1);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  if (await preview.count() || await workspace.getAttribute("data-video-first") !== "true")
    throw new Error("Escape did not cancel the move");
  await grip.press("Enter");
  await button("左侧").click();
  if (await workspace.getAttribute("data-vertical") !== "false" ||
      await workspace.getAttribute("data-video-first") !== "false")
    throw new Error("Position picker did not move the Sheet to the left");
}
