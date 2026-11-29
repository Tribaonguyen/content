/**
 * E2E smoke test: đăng nhập từng vai trò → tự dò (crawl) mọi link nội bộ → bắt lỗi 500 / lỗi runtime / lỗi console.
 * Kèm kiểm tra bảo mật chéo phạm vi. Chạy khi server đang chạy:  BASE=http://localhost:3100 node e2e/smoke.mjs [thư-mục-ảnh]
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // Playwright cài sẵn trong môi trường

const BASE = process.env.BASE ?? "http://localhost:3100";
const SHOTS = process.argv[2];
const MAX_PAGES = Number(process.env.MAX_PAGES ?? 60);
const ROLES = {
  admin: "admin@demo.vn",
  managerAP: "quanly.anphat@demo.vn",
  managerBM: "quanly.binhminh@demo.vn",
  accountant: "ketoan@demo.vn",
  technician: "kythuat@demo.vn",
  sales: "sales@demo.vn",
  sales2: "sales2@demo.vn",
  investorAP: "cdt.anphat@demo.vn",
  ownerBM: "chunha.binhminh@demo.vn",
};
const failures = [];
const fail = (msg) => { failures.push(msg); console.log("  ✗", msg); };

async function login(browser, email, viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email);
  await page.fill("#password", "demo1234");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }), page.click("button[type=submit]")]);
  return { ctx, page };
}

const BAD_TEXT = /Application error|Unhandled Runtime Error|Internal Server Error|This page couldn.t load|Something went wrong/i;

async function crawl(role, email) {
  console.log(`\n▶ ${role} (${email})`);
  const browser = await chromium.launch();
  const { page } = await login(browser, email);
  const consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push(String(e)));
  const seen = new Set();
  const queue = ["/"];
  const patternSeen = new Map(); // giới hạn số trang cùng mẫu (vd /rooms/[id]) để crawl nhanh
  const patternOf = (p) => p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id");
  let visited = 0;
  while (queue.length && visited < MAX_PAGES) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    const pat = patternOf(path.split("?")[0]);
    const n = patternSeen.get(pat) ?? 0;
    if (n >= 3) continue;
    patternSeen.set(pat, n + 1);
    visited++;
    consoleErrors.length = 0;
    let status = 0;
    try {
      const resp = await page.goto(BASE + path, { waitUntil: "load", timeout: 30000 });
      status = resp?.status() ?? 0;
    } catch (e) { fail(`[${role}] ${path} timeout/lỗi tải: ${e.message.split("\n")[0]}`); continue; }
    const body = await page.locator("body").innerText().catch(() => "");
    if (status >= 500) fail(`[${role}] ${path} → HTTP ${status}`);
    else if (BAD_TEXT.test(body)) fail(`[${role}] ${path} → lỗi hiển thị: ${body.match(BAD_TEXT)[0]}`);
    const realErrors = consoleErrors.filter((t) => !/favicon|404 \(Not Found\)|Failed to load resource/.test(t));
    if (realErrors.length) fail(`[${role}] ${path} → console error: ${realErrors[0].slice(0, 200)}`);
    const hrefs = await page.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of hrefs) {
      if (!h || h.startsWith("/api/") || h.startsWith("/print/") || h.includes("logout")) continue;
      if (!seen.has(h)) queue.push(h);
    }
  }
  console.log(`  ✓ đã duyệt ${visited} trang`);
  await browser.close();
  return seen;
}

async function securityProbes() {
  console.log("\n▶ Kiểm tra bảo mật chéo phạm vi");
  const browser = await chromium.launch();
  // Lấy 1 phòng + 1 tòa của GV01 bằng admin
  const { page: adminPage, ctx: adminCtx } = await login(browser, ROLES.admin);
  await adminPage.goto(`${BASE}/buildings`, { waitUntil: "load" });
  const bLinks = await adminPage.$$eval("a[href^='/buildings/']", (as) => as.map((a) => ({ href: a.getAttribute("href"), text: a.innerText })));
  const gv = bLinks.find((l) => /GV01|Gò Vấp/i.test(l.text) && /^\/buildings\/[0-9a-f-]{36}$/.test(l.href));
  let roomHref = null, invoiceHref = null;
  if (gv) {
    await adminPage.goto(BASE + gv.href, { waitUntil: "load" });
    roomHref = await adminPage.$eval("a[href^='/rooms/']", (a) => a.getAttribute("href")).catch(() => null);
  }
  await adminPage.goto(`${BASE}/invoices`, { waitUntil: "load" }).catch(() => {});
  const invs = await adminPage.$$eval("a[href^='/invoices/']", (as) => as.map((a) => ({ href: a.getAttribute("href"), text: a.closest("tr,li,div")?.innerText ?? "" }))).catch(() => []);
  invoiceHref = invs.find((i) => /GV01/.test(i.text) || /GV01/.test(i.href))?.href ?? null;
  await adminCtx.close();

  const { page } = await login(browser, ROLES.managerBM);
  for (const [label, href] of [["tòa GV01", gv?.href], ["phòng GV01", roomHref], ["hóa đơn GV01", invoiceHref]]) {
    if (!href) { console.log(`  · bỏ qua ${label} (không tìm thấy link)`); continue; }
    const resp = await page.goto(BASE + href, { waitUntil: "load" });
    const body = await page.locator("body").innerText();
    if ((resp?.status() ?? 0) === 200 && !/404|không tìm thấy|not found|could not be found/i.test(body)) fail(`[bảo mật] Quản lý BM mở được ${label}: ${href}`);
    else console.log(`  ✓ Quản lý BM bị chặn ${label}`);
  }
  // Trang công khai /s/[token]: không cần đăng nhập, token sai → thông báo thân thiện, không lỗi 500
  {
    const ctx = await browser.newContext();
    const pub = await ctx.newPage();
    const resp = await pub.goto(`${BASE}/s/token-khong-ton-tai-123`, { waitUntil: "load" });
    const body = await pub.locator("body").innerText();
    if ((resp?.status() ?? 0) >= 500 || new URL(pub.url()).pathname.startsWith("/login")) fail(`[công khai] /s/<token sai> → HTTP ${resp?.status()} · ${pub.url()}`);
    else if (BAD_TEXT.test(body)) fail("[công khai] /s/<token sai> hiển thị lỗi");
    else console.log("  ✓ /s/<token sai> trả trang thân thiện, không đòi đăng nhập");
    await ctx.close();
  }
  // Sale không vào được trang quản trị nguồn nhà ngoài / đầu tư
  {
    const { page: sp, ctx } = await login(browser, ROLES.sales);
    for (const path of ["/sources", "/investment", "/settings"]) {
      await sp.goto(BASE + path, { waitUntil: "load" });
      if (new URL(sp.url()).pathname.startsWith(path)) fail(`[bảo mật] Sale mở được ${path}`);
      else console.log(`  ✓ Sale bị chặn ${path}`);
    }
    await ctx.close();
  }

  // Chủ nhà: không thấy sale / đầu tư / quản trị; không mở được tòa ngoài phạm vi
  {
    const { page: op, ctx } = await login(browser, ROLES.ownerBM);
    for (const path of ["/sales/board", "/investment", "/settings", "/sources"]) {
      await op.goto(BASE + path, { waitUntil: "load" });
      if (new URL(op.url()).pathname.startsWith(path)) fail(`[bảo mật] Chủ nhà mở được ${path}`);
      else console.log(`  ✓ Chủ nhà bị chặn ${path}`);
    }
    if (gv?.href) {
      const resp = await op.goto(BASE + gv.href, { waitUntil: "load" });
      const body = await op.locator("body").innerText();
      if ((resp?.status() ?? 0) === 200 && !/404|không tìm thấy|not found|could not be found/i.test(body)) fail("[bảo mật] Chủ nhà BM mở được tòa GV01");
      else console.log("  ✓ Chủ nhà BM bị chặn tòa GV01");
    }
    await ctx.close();
  }
  const { page: inv } = await login(browser, ROLES.investorAP);
  await inv.goto(`${BASE}/settings`, { waitUntil: "load" });
  if (new URL(inv.url()).pathname.startsWith("/settings")) fail("[bảo mật] CĐT mở được /settings");
  else console.log("  ✓ CĐT bị chặn /settings");
  await browser.close();
}

async function screenshots() {
  if (!SHOTS) return;
  console.log("\n▶ Chụp màn hình");
  const browser = await chromium.launch();
  const shots = [
    ["managerAP", "desktop", { width: 1366, height: 900 }],
    ["managerAP", "mobile", { width: 390, height: 844 }],
  ];
  for (const [role, kind, viewport] of shots) {
    const { page } = await login(browser, ROLES[role], viewport);
    const targets = [["dashboard", "/"], ["buildings", "/buildings"], ["billing", "/billing"], ["logbook", "/logbook"], ["tenants", "/tenants"], ["contracts", "/contracts"], ["invoices", "/invoices"]];
    await page.goto(`${BASE}/buildings`, { waitUntil: "load" });
    const b = await page.$eval("a[href^='/buildings/']", (a) => a.getAttribute("href")).catch(() => null);
    if (b && /^\/buildings\/[0-9a-f-]{36}$/.test(b)) {
      targets.push(["building", b]);
      await page.goto(BASE + b, { waitUntil: "load" });
      const r = await page.$eval("a[href^='/rooms/']", (a) => a.getAttribute("href")).catch(() => null);
      if (r) targets.push(["room", r]);
    }
    for (const [name, href] of targets) {
      await page.goto(BASE + href, { waitUntil: "load" }).catch(() => {});
      await page.screenshot({ path: `${SHOTS}/${kind}-${name}.png`, fullPage: kind === "desktop" });
    }
  }
  await browser.close();
}

const only = process.env.ROLES?.split(",");
for (const [role, email] of Object.entries(ROLES)) {
  if (only && !only.includes(role)) continue;
  await crawl(role, email);
}
await securityProbes();
await screenshots();
console.log(`\n${failures.length ? `✗ ${failures.length} lỗi` : "✓ Không phát hiện lỗi"}`);
process.exit(failures.length ? 1 : 0);
