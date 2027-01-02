// Acceptance tests. TARGET selects the browser setup:
//   chrome     installed Chrome with document.modelContext
//   canary     installed Chrome Canary with window.toolManager
//   simulated  installed Chrome with a small stand-in for window.toolManager
// Set CHROME_PATH or CANARY_PATH if a browser is not found.
const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const URL = "http://localhost:3000";
const TARGET = process.env.TARGET || "chrome";
const setup = {
  chrome: { channel: "chrome", path: process.env.CHROME_PATH, features: "WebMCP", api: "document.modelContext" },
  canary: { channel: "chrome-canary", path: process.env.CANARY_PATH, features: "WebMCP,WebMCPv2", blink: "WebMCPv2", api: "window.toolManager" },
  simulated: { channel: "chrome", path: process.env.CHROME_PATH, features: "", api: "window.toolManager" },
}[TARGET];
if (!setup) throw new Error(`Unknown TARGET "${TARGET}"`);

let server, browser, page, dialogs, answer;

const launch = (features, blink) =>
  chromium.launch({
    ...(setup.path ? { executablePath: setup.path } : { channel: setup.channel }),
    args: [
      ...(features ? [`--enable-features=${features}`] : []),
      ...(blink ? [`--enable-blink-features=${blink}`] : []),
    ],
  });

// Stand-in that follows the registration rules in the draft of 29 December 2026.
function installSimulatedToolManager() {
  const tools = new Map();
  window.toolManager = {
    async registerTool(tool) {
      const p = tool.naturalLanguageProperties;
      if (!/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name || "")) throw new DOMException("Invalid name", "InvalidStateError");
      if (typeof tool.execute !== "function") throw new TypeError("execute is required");
      if (tools.has(tool.name)) throw new DOMException("Duplicate tool name", "InvalidStateError");
      if (!p) throw new TypeError("This demo needs naturalLanguageProperties");
      if (!p.description) throw new DOMException("Empty description", "InvalidStateError");
      if (typeof p.inputSchema !== "object" || typeof p.outputSchema !== "object") throw new TypeError("Both schemas are required");
      if (tool.signal?.aborted) throw tool.signal.reason;
      tools.set(tool.name, tool);
      tool.signal?.addEventListener("abort", () => tools.delete(tool.name));
    },
    async waitForToolsUntil() {},
  };
  window.ToolSource = class extends EventTarget {
    get tools() {
      return [...tools.values()]
        .map((t) => ({
          name: t.name,
          ...t.naturalLanguageProperties,
          execute: async (input = {}) =>
            JSON.parse(JSON.stringify((await t.execute(input, { signal: new AbortController().signal })) ?? null)),
        }))
        .sort((a, b) => (a.name < b.name ? -1 : 1));
    }
  };
}

// Runs in the page: finds tools through whichever API the browser has.
async function inPage({ action, name, input }) {
  const viaSource = () => (window.ToolSource ? [...new ToolSource(window).tools] : []);
  const viaContext = async () => (document.modelContext?.getTools ? document.modelContext.getTools() : []);
  const context = await viaContext();
  const tools = context.length ? context : viaSource();
  if (action === "list") return tools.map((t) => ({ name: t.name, description: t.description }));
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`Tool ${name} is not registered`);
  const result = context.length ? await document.modelContext.executeTool(tool, input) : await tool.execute(input);
  try { return typeof result === "string" ? JSON.parse(result) : result; } catch { return result; }
}
const listTools = () => page.evaluate(inPage, { action: "list" });
const call = (name, input = {}) => page.evaluate(inPage, { action: "call", name, input });
const items = () => page.locator("#todo-list li").count();
const waitForTools = async (check, message) => {
  for (let i = 0; i < 30; i++) {
    if (check((await listTools()).map((t) => t.name))) return;
    await page.waitForTimeout(100);
  }
  assert.fail(`${message}. Tools: ${(await listTools()).map((t) => t.name).join(", ") || "none"}`);
};
const addByHand = async (text) => {
  await page.fill("#add-todo-form input[name=description]", text);
  await page.click("#add-todo-form button[type=submit]");
};

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "server.js")], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("exit", () => reject(new Error("Server did not start. Is port 3000 already in use?")));
  });
  browser = await launch(setup.features, setup.blink);
});
after(async () => { await browser?.close(); server?.kill(); });

beforeEach(async () => {
  page = await browser.newPage();
  dialogs = [];
  answer = true;
  page.on("dialog", (d) => { dialogs.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  if (TARGET === "simulated") await page.addInitScript(installSimulatedToolManager);
  await page.goto(URL);
  await page.waitForTimeout(300);
});
afterEach(() => page.close());

test("the browser offers the API this target is meant to test", async () => {
  const found = await page.evaluate(() => ({ toolManager: !!window.toolManager, modelContext: !!document.modelContext }));
  const ok = setup.api === "window.toolManager" ? found.toolManager : found.modelContext && !found.toolManager;
  assert.ok(ok, `${TARGET} ${browser.version()} should offer ${setup.api}, found ${JSON.stringify(found)}`);
});

test("the status box names the API in use", async () => {
  assert.match(await page.textContent("#webmcp-status"), new RegExp(setup.api.replace(".", "\\.")));
});

test("list, toggle and delete are registered once", async () => {
  const names = (await listTools()).map((t) => t.name);
  for (const name of ["list-todos", "toggle-todo", "delete-todo"])
    assert.equal(names.filter((n) => n === name).length, 1, `${name} in ${names.join(", ") || "none"}`);
});

test("add-todo is still offered by the HTML form", { skip: TARGET === "simulated" && "needs a real browser API" }, async () => {
  assert.ok((await listTools()).some((t) => t.name === "add-todo"));
});

test("list-todos returns structured data and filters", async () => {
  const all = await call("list-todos");
  assert.equal(all.count, 2);
  assert.deepEqual(Object.keys(all.todos[0]).sort(), ["description", "done", "id"]);
  await call("toggle-todo", { id: 1 });
  assert.deepEqual((await call("list-todos", { filter: "done" })).todos.map((t) => t.id), [1]);
  assert.deepEqual((await call("list-todos", { filter: "pending" })).todos.map((t) => t.id), [2]);
});

test("toggle-todo changes one item and reports an unknown ID", async () => {
  const result = await call("toggle-todo", { id: 2 });
  assert.equal(result.success, true);
  assert.equal(result.todo.done, true);
  const missing = await call("toggle-todo", { id: 999 });
  assert.equal(missing.success, false);
  assert.ok(missing.error);
});

test("delete-todo keeps the item when the person says no", async () => {
  answer = false;
  const result = await call("delete-todo", { id: 1 });
  assert.equal(dialogs.length, 1, "the person must be asked");
  assert.equal(await items(), 2);
  assert.equal(result.success, false);
});

test("delete-todo removes the item when the person says yes", async () => {
  const result = await call("delete-todo", { id: 1 });
  assert.equal(dialogs.length, 1, "the person must be asked");
  assert.equal(await items(), 1);
  assert.equal(result.success, true);
});

test("toggle and delete are only offered while there are todos", async () => {
  const has = (names) => names.includes("toggle-todo") && names.includes("delete-todo");
  const hasNeither = (names) => !names.includes("toggle-todo") && !names.includes("delete-todo");
  while (await items()) await page.locator(".btn-delete").first().click();
  await waitForTools(hasNeither, "toggle-todo and delete-todo should be gone when the list is empty");
  await addByHand("Back again");
  await waitForTools(has, "toggle-todo and delete-todo should return with the first todo");
});

test("todo text never runs as HTML or reaches a tool description", async () => {
  await addByHand('SECRET <img src=x onerror="window.hacked = true">');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.hacked), undefined, "todo text ran as code");
  assert.ok(!(await listTools()).some((t) => t.description.includes("SECRET")), "todo text found in a tool description");
});

test("the app works for people without WebMCP", async () => {
  const plain = await launch("");
  try {
    page = await plain.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    await addByHand("Buy milk");
    assert.equal(await items(), 3);
    if (!(await page.evaluate(() => !!(window.toolManager || document.modelContext))))
      assert.match(await page.textContent("#webmcp-status"), /not detected/i);
    assert.deepEqual(errors, []);
  } finally {
    await plain.close();
  }
});

test("retired API names are gone from public/", () => {
  for (const file of ["index.html", "app.js", "webmcp.js"]) {
    const source = fs.readFileSync(path.join(ROOT, "public", file), "utf8");
    for (const name of ["navigator.modelContext", "provideContext", "requestUserInteraction"])
      assert.ok(!source.includes(name), `${name} is still in ${file}`);
  }
});

test("only add-todo remains as a declarative tool form", async () => {
  const names = await page.$$eval("form[toolname]", (forms) => forms.map((form) => form.getAttribute("toolname")));
  assert.deepEqual(names, ["add-todo"]);
});

test("when both APIs exist, window.toolManager is used alone", async () => {
  const extra = await browser.newPage();
  try {
    if (TARGET !== "canary") await extra.addInitScript(installSimulatedToolManager);
    if (TARGET === "simulated") {
      await extra.addInitScript(() => {
        window.__modelContextCalls = [];
        document.modelContext = {
          async registerTool(tool) { window.__modelContextCalls.push(tool.name); },
          async getTools() { return []; },
        };
      });
    }
    await extra.goto(URL);
    await extra.waitForTimeout(300);
    assert.match(await extra.textContent("#webmcp-status"), /window\.toolManager/);
    if (TARGET === "chrome") {
      const names = await extra.evaluate(async () => (await document.modelContext.getTools()).map((tool) => tool.name));
      for (const name of ["list-todos", "toggle-todo", "delete-todo"])
        assert.ok(!names.includes(name), `${name} was also registered on document.modelContext`);
    }
    if (TARGET === "simulated")
      assert.deepEqual(await extra.evaluate(() => window.__modelContextCalls), []);
    if (TARGET === "canary") {
      const hint = await extra.evaluate(async () => {
        const tools = await document.modelContext.getTools();
        return tools.find((tool) => tool.name === "list-todos")?.annotations?.effectHint;
      });
      assert.equal(hint, "none");
    }
  } finally {
    await extra.close();
  }
});

test("registered tools carry the annotations this API expects", async () => {
  const byName = await page.evaluate(async () => {
    const tools = document.modelContext?.getTools
      ? await document.modelContext.getTools()
      : [...new ToolSource(window).tools];
    return Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations || {}]));
  });
  if (setup.api === "window.toolManager") {
    assert.equal(byName["list-todos"].effectHint, "none");
    assert.equal(byName["toggle-todo"].effectHint, "modifies");
    assert.equal(byName["delete-todo"].effectHint, "consequential");
    for (const name of ["list-todos", "toggle-todo", "delete-todo"])
      assert.equal(byName[name].outputTrustHint, "untrusted");
  } else {
    assert.equal(byName["list-todos"].readOnlyHint, true);
    assert.equal(byName["delete-todo"].consequentialHint, true);
    assert.ok(!byName["toggle-todo"].readOnlyHint && !byName["toggle-todo"].consequentialHint);
    for (const name of ["list-todos", "toggle-todo", "delete-todo"])
      assert.equal(byName[name].untrustedContentHint, true);
  }
});

test("list-todos stays available and can return every item or none", async () => {
  await call("toggle-todo", { id: 1 });
  const all = await call("list-todos", { filter: "all" });
  assert.equal(all.count, 2);
  assert.deepEqual(all.todos.map((todo) => todo.id), [1, 2]);
  while (await items()) await page.locator(".btn-delete").first().click();
  await waitForTools((names) => names.includes("list-todos") && !names.includes("toggle-todo"), "list-todos should stay when the list is empty");
  const empty = await call("list-todos");
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.todos, []);
});

test("list-todos keeps a stable description", async () => {
  const before = (await listTools()).find((tool) => tool.name === "list-todos").description;
  await addByHand("Another item");
  await page.waitForTimeout(400);
  const after = (await listTools()).find((tool) => tool.name === "list-todos").description;
  assert.equal(after, before);
  assert.ok(!after.includes("Another item"));
});

test("delete-todo returns the deleted item", async () => {
  const result = await call("delete-todo", { id: 1 });
  assert.equal(result.success, true);
  assert.equal(result.deleted.id, 1);
  assert.equal(typeof result.deleted.description, "string");
  assert.equal(typeof result.deleted.done, "boolean");
});

test("delete-todo reports an unknown ID", async () => {
  const result = await call("delete-todo", { id: 999 });
  assert.equal(dialogs.length, 1, "the person must be asked");
  assert.equal(await items(), 2);
  assert.equal(result.success, false);
  assert.ok(result.error);
});

test("cancelled deletion returns the required error", async () => {
  answer = false;
  const result = await call("delete-todo", { id: 1 });
  assert.equal(result.success, false);
  assert.equal(result.error, "Deletion cancelled by user.");
});

test("the event log shows todo text as text", async () => {
  const payload = 'SECRET <img src=x onerror="window.hacked = true">';
  await addByHand(payload);
  await page.waitForTimeout(400);
  const log = page.locator("#event-log");
  assert.equal(await log.locator("img").count(), 0, "todo text became HTML in the event log");
  assert.match(await log.innerText(), /SECRET <img src=x/);
});

test("README and package.json name the current APIs", () => {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const pkg = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
  assert.match(readme, /window\.toolManager/);
  assert.match(readme, /document\.modelContext/);
  assert.match(pkg, /window\.toolManager/);
  assert.match(pkg, /document\.modelContext/);
});

test("the add-todo form is not marked as returning untrusted output", async () => {
  const attrs = await page.$eval("#add-todo-form", (form) => [...form.attributes].map((attr) => attr.name));
  assert.deepEqual(attrs.filter((name) => /untrusted|trust/i.test(name)), []);
  if (TARGET === "simulated") return;
  const annotations = await page.evaluate(async () => {
    const tools = document.modelContext?.getTools
      ? await document.modelContext.getTools()
      : [...new ToolSource(window).tools];
    const tool = tools.find((item) => item.name === "add-todo");
    return tool ? tool.annotations || {} : null;
  });
  assert.ok(annotations, "add-todo should be offered");
  assert.notEqual(annotations.untrustedContentHint, true);
  assert.notEqual(annotations.outputTrustHint, "untrusted");
});

test("toggle-todo and delete-todo keep the untrusted-output mark after they return", async () => {
  while (await items()) await page.locator(".btn-delete").first().click();
  await waitForTools(
    (names) => !names.includes("toggle-todo") && !names.includes("delete-todo"),
    "toggle-todo and delete-todo should be gone when the list is empty"
  );
  await addByHand("Marked again");
  await waitForTools(
    (names) => names.includes("toggle-todo") && names.includes("delete-todo"),
    "toggle-todo and delete-todo should return with the first todo"
  );
  const byName = await page.evaluate(async () => {
    const tools = document.modelContext?.getTools
      ? await document.modelContext.getTools()
      : [...new ToolSource(window).tools];
    return Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations || {}]));
  });
  for (const name of ["toggle-todo", "delete-todo"]) {
    if (setup.api === "window.toolManager") assert.equal(byName[name].outputTrustHint, "untrusted");
    else assert.equal(byName[name].untrustedContentHint, true);
  }
});

test("people can add, toggle and delete todos without WebMCP", async () => {
  const plain = await launch("");
  try {
    const plainPage = await plain.newPage();
    await plainPage.goto(URL);
    if (!(await plainPage.evaluate(() => !!(window.toolManager || document.modelContext))))
      assert.match(await plainPage.textContent("#webmcp-status"), /not detected/i);
    await plainPage.fill("#add-todo-form input[name=description]", "Buy milk");
    await plainPage.click("#add-todo-form button[type=submit]");
    assert.equal(await plainPage.locator("#todo-list li").count(), 3);
    await plainPage.locator(".btn-toggle").first().click();
    assert.equal(await plainPage.locator("#todo-list li.done").count(), 1);
    await plainPage.locator(".btn-delete").first().click();
    assert.equal(await plainPage.locator("#todo-list li").count(), 2);
    await plainPage.close();
  } finally {
    await plain.close();
  }
});
