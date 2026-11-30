import { expect, test } from "./support"

test("E11-S0-01: public pages, sign-in and the not-found page keep the site header and footer", async ({
  page,
}) => {
  for (const path of ["/", "/explore", "/sign-in"]) {
    await page.goto(path)
    await expect(page.getByRole("banner")).toBeVisible()
    await expect(page.getByRole("contentinfo")).toBeVisible()
  }

  await page.goto("/this-page-does-not-exist")
  await expect(page.getByText("Page not found")).toBeVisible()
  await expect(page.getByRole("banner")).toBeVisible()
  await expect(page.getByRole("contentinfo")).toBeVisible()
})
