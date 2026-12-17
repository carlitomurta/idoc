import { test, expect } from "@playwright/test";
test("shared stories run in both themes", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  for (const variant of ["", "dark-"])
    for (const type of ["actions", "check", "rules"]) {
      await page.setViewportSize({ width: variant ? 340 : 1100, height: 700 });
      await page.goto(
        "http://127.0.0.1:16116/iframe.html?id=idoc-controls--" +
          variant +
          type +
          "&viewMode=story",
      );
      await expect(page.locator("#storybook-root")).not.toBeEmpty();
      if (type === "actions")
        await expect(page.getByText("Analyzing…")).toBeDisabled();
      if (type === "check")
        await expect(page.getByRole("checkbox")).toBeChecked();
      if (type === "rules")
        await expect(
          page.getByRole("button", { name: "Rules", exact: true }),
        ).toBeFocused();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  expect(failures).toEqual([]);
});
