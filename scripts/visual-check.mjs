import { chromium } from "playwright-core";

const baseUrl = process.env.BASE_URL ?? "http://localhost:3000";
const executablePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox"],
});

const errors = [];
const context = await browser.newContext({
  viewport: { width: 390, height: 932 },
  deviceScaleFactor: 1,
});
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(`${baseUrl}/reinvent2026`, { waitUntil: "networkidle" });
await page.screenshot({ path: "/tmp/some-useful-links-reinvent.png" });
const publicMetrics = await page.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  links: document.querySelectorAll(".link-row").length,
  title: document.querySelector("h1")?.textContent,
}));
await page.getByRole("button", { name: "Share this page" }).last().click();
await page.locator("canvas.ready").waitFor({ timeout: 10000 });
await page.getByRole("button", { name: "Close share dialog" }).click();

await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
await page.screenshot({ path: "/tmp/some-useful-links-login-mobile.png" });
const loginMetrics = await page.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  inputs: document.querySelectorAll(
    '.auth-widget input:not([type="hidden"])',
  ).length,
  actions: document.querySelectorAll(
    '.auth-widget [data-testid="authenticator-submit"]',
  ).length,
}));

const credentials = {
  username: "visual-check-admin",
  password: "Visual2026",
};
const authenticate = async (action) =>
  page.evaluate(
    async ({ baseUrl, action, credentials }) => {
      const response = await fetch(`${baseUrl}/aws-blocks/api`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          method: "authApi.setAuthState",
          params: [{ action, ...credentials }],
          id: action,
        }),
      });
      return response.json();
    },
    { baseUrl, action, credentials },
  );

let authResult = await authenticate("signIn");
if (authResult.result?.state !== "signedIn") {
  authResult = await authenticate("signUp");
}
if (authResult.result?.state !== "signedIn") {
  throw new Error(`AuthBasic setup failed: ${JSON.stringify(authResult)}`);
}

const adminDefault = await page.evaluate(
  async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/aws-blocks/api`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "api.getDefaultPage",
        params: [],
        id: "default-page",
      }),
    });
    return response.json();
  },
  { baseUrl },
);
const adminSlug = adminDefault.result?.slug;
if (!adminSlug) {
  throw new Error(
    `Default admin page lookup failed: ${JSON.stringify(adminDefault)}`,
  );
}

await page.setViewportSize({ width: 1440, height: 1024 });
await page.goto(`${baseUrl}/admin/${adminSlug}/links`, {
  waitUntil: "networkidle",
});
await page.screenshot({
  path: "/tmp/some-useful-links-admin-links.png",
  fullPage: true,
});
const linksMetrics = await page.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  rows: document.querySelectorAll(".editable-link").length,
  tabs: document.querySelectorAll(".admin-tabs a").length,
  pages: document.querySelectorAll(".page-switcher option").length,
}));

await page.goto(`${baseUrl}/admin/${adminSlug}/appearance`, {
  waitUntil: "networkidle",
});
await page.screenshot({
  path: "/tmp/some-useful-links-admin-appearance.png",
  fullPage: true,
});
const appearanceMetrics = await page.evaluate(() => ({
  colors: document.querySelectorAll('.color-control input[type="color"]').length,
  preview: document.querySelectorAll(".appearance-phone").length,
}));

await page.goto(`${baseUrl}/admin/${adminSlug}/share`, {
  waitUntil: "networkidle",
});
await page.locator("canvas.ready").waitFor({ timeout: 10000 });
await page.screenshot({
  path: "/tmp/some-useful-links-admin-share.png",
  fullPage: true,
});

await page.goto(`${baseUrl}/admin/${adminSlug}/analytics`, {
  waitUntil: "networkidle",
});
await page.screenshot({
  path: "/tmp/some-useful-links-admin-analytics.png",
  fullPage: true,
});
const analyticsMetrics = await page.evaluate(() => ({
  kpis: document.querySelectorAll(".kpi-panel").length,
  chart: document.querySelectorAll(".recharts-wrapper").length,
}));

const temporarySlug = "visual-check-page";
const { createStatus, publicStatus, deleteStatus } = await page.evaluate(
  async ({ temporarySlug }) => {
    let deleteStatus = 0;
    try {
      const createResponse = await fetch("/api/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: temporarySlug,
          title: "Visual Check Page",
        }),
      });
      const publicStatus = (await fetch(`/${temporarySlug}`)).status;
      deleteStatus = (
        await fetch(`/api/pages/${temporarySlug}`, { method: "DELETE" })
      ).status;
      return {
        createStatus: createResponse.status,
        publicStatus,
        deleteStatus,
      };
    } finally {
      if (deleteStatus !== 200) {
        await fetch(`/api/pages/${temporarySlug}`, { method: "DELETE" });
      }
    }
  },
  { temporarySlug },
);

await browser.close();

const result = {
  publicMetrics,
  loginMetrics,
  linksMetrics,
  appearanceMetrics,
  analyticsMetrics,
  createStatus,
  publicStatus,
  deleteStatus,
  errors,
};
console.log(JSON.stringify(result, null, 2));

if (
  publicMetrics.width > 390 ||
  publicMetrics.links !== 5 ||
  publicMetrics.title !== "re:Invent 2026 Field Guide" ||
  loginMetrics.width > 390 ||
  loginMetrics.inputs !== 4 ||
  loginMetrics.actions !== 2 ||
  linksMetrics.width > 1440 ||
  linksMetrics.rows !== 5 ||
  linksMetrics.tabs !== 4 ||
  linksMetrics.pages !== 2 ||
  appearanceMetrics.colors !== 5 ||
  appearanceMetrics.preview !== 1 ||
  analyticsMetrics.kpis !== 4 ||
  analyticsMetrics.chart !== 1 ||
  createStatus !== 201 ||
  publicStatus !== 200 ||
  deleteStatus !== 200 ||
  errors.length > 0
) {
  process.exit(1);
}
