// ================================================================
//  WebMCP Integration — Declarative Handlers + Imperative API
//  Structured to match the article's Step 1–5.
// ================================================================

import {
  addTodo,
  toggleTodo,
  deleteTodo,
  listTodos,
  log,
  setOnRender,
} from "./app.js";

// ── Step 1: Feature detection ───────────────────────────────────
// Chrome 146+ exposes the testing API as navigator.modelContextTesting
// (enable chrome://flags/#enable-webmcp-testing).
// The stable API will use navigator.modelContext.

const mcpApi =
  navigator.modelContextTesting || navigator.modelContext || null;

// ── DOM references ──────────────────────────────────────────────

const statusEl = document.getElementById("webmcp-status");
const addForm = document.getElementById("add-todo-form");
const listForm = document.getElementById("list-todos-form");
const toggleForm = document.getElementById("toggle-todo-form");
const deleteForm = document.getElementById("delete-todo-form");

// ── Helper: structured MCP tool result ──────────────────────────

function respondToAgent(e, resultObj) {
  if (e.agentInvoked && typeof e.respondWith === "function") {
    e.respondWith(
      Promise.resolve({
        content: [{ type: "text", text: JSON.stringify(resultObj) }],
      })
    );
  }
}

// ================================================================
//  Step 2: Declarative API — Form Submit Handlers
//  These work today in Chrome 146. The browser discovers tools
//  from <form toolname="..."> attributes in the DOM.
// ================================================================

addForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = addForm.querySelector("input[name='description']");
  const desc = input.value.trim();
  if (!desc) return;

  const todo = addTodo(desc);
  input.value = "";

  log("INVOKE", "label-invoke", `add-todo: "${desc}"`);
  respondToAgent(e, {
    success: true,
    message: `Todo #${todo.id} created.`,
    todo,
  });
});

listForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const filter = new FormData(listForm).get("filter") || "all";
  log("INVOKE", "label-invoke", `list-todos (filter=${filter})`);

  let result = listTodos();
  if (filter === "pending") result = result.filter((t) => !t.done);
  if (filter === "done") result = result.filter((t) => t.done);

  const text =
    result.length === 0
      ? "No todos found."
      : result
          .map(
            (t) =>
              `#${t.id} [${t.done ? "done" : "pending"}] ${t.description}`
          )
          .join("\n");

  log("RESULT", "label-result", `Returned ${result.length} todo(s)`);
  respondToAgent(e, { success: true, count: result.length, text });
});

toggleForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const id = Number(new FormData(toggleForm).get("id"));
  log("INVOKE", "label-invoke", `toggle-todo (id=${id})`);

  const todo = toggleTodo(id);
  if (!todo) {
    log("RESULT", "label-result", `Todo #${id} not found`);
    respondToAgent(e, { success: false, error: `Todo #${id} not found.` });
    return;
  }

  const status = todo.done ? "done" : "pending";
  log("RESULT", "label-result", `Todo #${id} is now ${status}`);
  respondToAgent(e, { success: true, todo });
});

deleteForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const id = Number(new FormData(deleteForm).get("id"));
  log("INVOKE", "label-invoke", `delete-todo (id=${id})`);

  const removed = deleteTodo(id);
  if (!removed) {
    log("RESULT", "label-result", `Todo #${id} not found`);
    respondToAgent(e, { success: false, error: `Todo #${id} not found.` });
    return;
  }

  log("RESULT", "label-result", `Deleted todo #${id}`);
  respondToAgent(e, { success: true, deleted: removed });
});

// ================================================================
//  Step 3: Imperative API — Tool Registration (future-ready)
//  The W3C spec defines registerTool() for programmatic registration.
//  Chrome 146's testing implementation does not yet expose this method;
//  the guard ensures this code activates only when the API ships.
// ================================================================

function registerImperativeTools() {
  if (!mcpApi || typeof mcpApi.registerTool !== "function") return;

  // ── list-todos (read-only) ──────────────────────────────────
  mcpApi.registerTool({
    name: "list-todos",
    description: "List all current todo items with their status.",
    inputSchema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["all", "pending", "done"],
          description: "Filter by status. Defaults to 'all'.",
        },
      },
    },
    execute: async ({ filter = "all" }) => {
      log("INVOKE", "label-invoke", `list-todos (filter=${filter})`);
      let result = listTodos();
      if (filter === "pending") result = result.filter((t) => !t.done);
      if (filter === "done") result = result.filter((t) => t.done);

      const text =
        result.length === 0
          ? "No todos found."
          : result
              .map(
                (t) =>
                  `#${t.id} [${t.done ? "done" : "pending"}] ${t.description}`
              )
              .join("\n");

      log("RESULT", "label-result", `Returned ${result.length} todo(s)`);
      return { content: [{ type: "text", text }] };
    },
    annotations: { readOnlyHint: true },
  });
  log("REGISTER", "label-register", `registerTool → "list-todos"`);

  // ── toggle-todo ─────────────────────────────────────────────
  mcpApi.registerTool({
    name: "toggle-todo",
    description:
      "Mark a todo as done or revert it to pending. Requires the todo's numeric ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "The todo ID (e.g. 1, 2, 3)" },
      },
      required: ["id"],
    },
    execute: async ({ id }) => {
      log("INVOKE", "label-invoke", `toggle-todo (id=${id})`);
      const todo = toggleTodo(id);
      if (!todo) {
        return {
          content: [{ type: "text", text: `Error: Todo #${id} not found.` }],
          isError: true,
        };
      }
      const status = todo.done ? "done" : "pending";
      log("RESULT", "label-result", `Todo #${id} is now ${status}`);
      return {
        content: [
          { type: "text", text: JSON.stringify({ success: true, todo }) },
        ],
      };
    },
  });
  log("REGISTER", "label-register", `registerTool → "toggle-todo"`);

  // ── Step 4: delete-todo with human-in-the-loop ──────────────
  mcpApi.registerTool({
    name: "delete-todo",
    description: "Permanently delete a todo item by its numeric ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "The todo ID to delete" },
      },
      required: ["id"],
    },
    execute: async ({ id }, agent) => {
      log(
        "INVOKE",
        "label-invoke",
        `delete-todo (id=${id}) — requesting user confirmation`
      );

      // Human-in-the-loop: ask the user before deleting
      let confirmed = true;
      if (agent && typeof agent.requestUserInteraction === "function") {
        confirmed = await agent.requestUserInteraction(async () => {
          return window.confirm(
            `An AI agent wants to delete todo #${id}. Allow?`
          );
        });
      }

      if (!confirmed) {
        log("RESULT", "label-result", `User denied deletion of #${id}`);
        return {
          content: [{ type: "text", text: "Deletion cancelled by user." }],
        };
      }

      const removed = deleteTodo(id);
      if (!removed) {
        return {
          content: [{ type: "text", text: `Error: Todo #${id} not found.` }],
          isError: true,
        };
      }
      log("RESULT", "label-result", `Deleted todo #${id}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, deleted: removed }),
          },
        ],
      };
    },
  });
  log("REGISTER", "label-register", `registerTool → "delete-todo"`);
}

// ================================================================
//  Step 5: Contextual Re-registration
//  Tool descriptions should reflect current app state so agents
//  always have up-to-date context.
// ================================================================

function updateToolContext() {
  // Declarative: update the tooldescription attribute (works today)
  const snapshot = listTodos()
    .map((t) => `#${t.id} [${t.done ? "done" : "pending"}] ${t.description}`)
    .join("; ");
  listForm.setAttribute(
    "tooldescription",
    `List all current todo items. Current state: ${
      listTodos().length === 0 ? "empty list" : snapshot
    }`
  );

  // Imperative: batch-replace all tools when provideContext ships
  if (mcpApi && typeof mcpApi.provideContext === "function") {
    registerImperativeTools();
  }
}

// ================================================================
//  Initialization
// ================================================================

if (mcpApi) {
  statusEl.textContent = "✅ WebMCP is supported — tools are registered!";
  statusEl.className = "status status--supported";
  log(
    "INFO",
    "label-register",
    `Detected ${
      mcpApi === navigator.modelContextTesting
        ? "modelContextTesting"
        : "modelContext"
    } API`
  );

  // Attempt imperative registration (no-ops if API not available)
  registerImperativeTools();
} else {
  statusEl.textContent =
    "⚠️ WebMCP not detected — enable chrome://flags/#enable-webmcp-testing in Chrome 146+";
  statusEl.className = "status status--unsupported";
  log(
    "INFO",
    "label-register",
    "WebMCP not available. Tools are NOT registered. App works normally for humans."
  );
}

// Hook into the render cycle for contextual updates
setOnRender(updateToolContext);
