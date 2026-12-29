import { expect, test } from "@playwright/test";

// I-207: light by default, the switch works, and the choice is there before the next page paints.
test("dark mode switch", async ({ page, isMobile }) => {
  const html = page.locator("html");
  await page.goto("/faq");
  await expect(html).not.toHaveClass(/dark/);

  if (isMobile) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: "Dark mode" }).click();
  } else {
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
  }
  await expect(html).toHaveClass(/dark/);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(19, 12, 29)");

  // Set by the inline script, so already there when the HTML is parsed, before React starts.
  await page.goto("/about", { waitUntil: "commit" });
  await page.locator("header").first().waitFor({ state: "attached" });
  await expect(html).toHaveClass(/dark/);

  if (isMobile) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: "Light mode" }).click();
  } else {
    await page.getByRole("button", { name: "Switch to light mode" }).click();
  }
  await expect(html).not.toHaveClass(/dark/);
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
});
