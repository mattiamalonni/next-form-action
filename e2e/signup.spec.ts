import { expect, type Page, test } from "@playwright/test";

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Sign up" }).click();

/** Opens the page and waits until React has taken over the form. */
async function openHydrated(page: Page) {
  await page.goto("/");
  await waitForHydration(page);
}

async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const form = document.querySelector("form");
    return form && Object.keys(form).some((key) => key.startsWith("__reactProps"));
  });
}

async function fillForm(page: Page, email: string) {
  await field(page, "Email").fill(email);
  await field(page, "Password").fill("longenough");
  await field(page, "Confirm password").fill("longenough");
  await page.getByRole("combobox").selectOption("pro");
  await field(page, "City").fill("Rome");
  await field(page, "Avatar").setInputFiles({
    name: "ada.png",
    mimeType: "image/png",
    buffer: Buffer.from("pixels"),
  });
  await field(page, "next").check();
  await field(page, "I accept the terms").check();
}

async function expectTextFieldsKept(page: Page, email: string) {
  await expect(field(page, "Email")).toHaveValue(email);
  await expect(page.getByRole("combobox")).toHaveValue("pro");
  await expect(field(page, "City")).toHaveValue("Rome");
  await expect(field(page, "react")).not.toBeChecked();
  await expect(field(page, "next")).toBeChecked();
  await expect(field(page, "I accept the terms")).toBeChecked();
}

async function expectEverythingKept(page: Page, email: string) {
  await expectTextFieldsKept(page, email);
  await expect(field(page, "Password")).toHaveValue("longenough");
  await expect(field(page, "Avatar")).toHaveValue(/ada\.png$/);
}

test.describe("with JavaScript", () => {
  test("keeps every field after an error of the server, then submits them", async ({ page }) => {
    await openHydrated(page);
    await fillForm(page, "taken@example.com");
    await save(page);
    await expect(page.getByText("This email is already registered.")).toBeVisible();
    await expect(field(page, "Email")).toBeFocused();
    await expect(field(page, "Email")).toHaveAccessibleDescription(
      "This email is already registered.",
    );
    await expectEverythingKept(page, "taken@example.com");

    await field(page, "Email").fill("ada@example.com");
    await expect(page.getByText("This email is already registered.")).toBeHidden();
    await save(page);
    await expect(page.getByRole("status")).toHaveText(
      "Signed up ada@example.com. Topics: next. Avatar: ada.png.",
    );
  });

  test("finds invalid fields without a request, and updates related errors", async ({ page }) => {
    await openHydrated(page);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST") requests.push(request.url());
    });

    await save(page);
    await expect(page.getByText("Enter a valid email.")).toBeVisible();
    await expect(field(page, "Email")).toBeFocused();

    await fillForm(page, "ada@example.com");
    await field(page, "Confirm password").fill("different");
    await save(page);
    await expect(page.getByText("The passwords do not match.")).toBeVisible();
    await field(page, "Password").fill("different");
    await expect(page.getByText("The passwords do not match.")).toBeHidden();
    expect(requests).toEqual([]);
  });

  test("survives a lost connection", async ({ page, context }) => {
    await openHydrated(page);
    await fillForm(page, "ada@example.com");
    await context.setOffline(true);
    await save(page);
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Could not send the form",
    );
    await expectEverythingKept(page, "ada@example.com");
    await context.setOffline(false);
    await save(page);
    await expect(page.getByRole("status")).toContainText("Signed up ada@example.com");
  });

  test("hides unexpected errors", async ({ page }) => {
    await openHydrated(page);
    await fillForm(page, "crash@example.com");
    const response = page.waitForResponse((r) => r.request().method() === "POST");
    await save(page);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Something went wrong. Please try again.",
    );
    expect(await (await response).text()).not.toContain("secret");
  });

  test("follows redirects", async ({ page }) => {
    await openHydrated(page);
    await fillForm(page, "redirect@example.com");
    await save(page);
    await expect(page).toHaveURL("/welcome");
  });

  test("takes over a form that was submitted before JavaScript loaded", async ({ page }) => {
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("/");
    await fillForm(page, "taken@example.com");
    await page.unroute("**/*.js");
    await save(page);
    await expect(page.getByText("This email is already registered.")).toBeVisible();

    await waitForHydration(page);
    await expect(page.getByText("This email is already registered.")).toBeVisible();
    await expectTextFieldsKept(page, "taken@example.com");

    // Hiding the error must not bring back the initial values of the other fields.
    await field(page, "Email").fill("ada@example.com");
    await expect(page.getByText("This email is already registered.")).toBeHidden();
    await expectTextFieldsKept(page, "ada@example.com");
    await field(page, "Password").fill("longenough");
    await field(page, "Confirm password").fill("longenough");
    await save(page);
    await expect(page.getByRole("status")).toContainText(
      "Signed up ada@example.com. Topics: next.",
    );
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows errors and keeps the text, but not the passwords", async ({ page }) => {
    await page.goto("/");
    await fillForm(page, "taken@example.com");
    await save(page);
    await expect(page.getByText("This email is already registered.")).toBeVisible();
    await expect(field(page, "Email")).toHaveAccessibleDescription(
      "This email is already registered.",
    );
    await expectTextFieldsKept(page, "taken@example.com");
    expect(await page.content()).not.toContain("longenough");
  });

  test("submits, uploads files and redirects", async ({ page }) => {
    await page.goto("/");
    await fillForm(page, "ada@example.com");
    await save(page);
    await expect(page.getByRole("status")).toHaveText(
      "Signed up ada@example.com. Topics: next. Avatar: ada.png.",
    );

    await page.goto("/");
    await fillForm(page, "redirect@example.com");
    await save(page);
    await expect(page).toHaveURL("/welcome");
  });
});
