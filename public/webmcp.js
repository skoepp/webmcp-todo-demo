// ================================================================
//  WebMCP Integration — Declarative add-todo + Imperative tools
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
// Prefer the draft spec API, then Chrome's document.modelContext.

const apiName = window.toolManager
  ? "window.toolManager"
  : document.modelContext
    ? "document.modelContext"
    : null;

const statusEl = document.getElementById("webmcp-status");
const addForm = document.getElementById("add-todo-form");

function respondToAgent(e, resultObj) {
  if (e.agentInvoked && typeof e.respondWith === "function") {
    e.respondWith(
      Promise.resolve({
        content: [{ type: "text", text: JSON.stringify(resultObj) }],
      })
    );
  }
}

// ── Step 2: Declarative API — add-todo form ─────────────────────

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

// ── Shared tool descriptions ────────────────────────────────────

const todoSchema = {
  type: "object",
  properties: {
    id: { type: "number" },
    description: { type: "string" },
    done: { type: "boolean" },
  },
  required: ["id", "description", "done"],
};

const tools = {
  list: {
    name: "list-todos",
    description: "List todo items. Optional filter: all, pending, or done.",
    effectHint: "none",
    untrustedOutput: true,
    inputSchema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["all", "pending", "done"],
          description: "Filter by status. Defaults to all.",
        },
      },
    },
    outputSchema: {
      type: "object",
      properties: {
        count: { type: "number" },
        todos: { type: "array", items: todoSchema },
      },
      required: ["count", "todos"],
    },
    execute: async ({ filter = "all" } = {}) => {
      log("INVOKE", "label-invoke", `list-todos (filter=${filter})`);
      let todos = listTodos().map(({ id, description, done }) => ({
        id,
        description,
        done,
      }));
      if (filter === "pending") todos = todos.filter((t) => !t.done);
      if (filter === "done") todos = todos.filter((t) => t.done);
      log("RESULT", "label-result", `Returned ${todos.length} todo(s)`);
      return { count: todos.length, todos };
    },
  },
  toggle: {
    name: "toggle-todo",
    description: "Mark a todo as done or revert it to pending, using its numeric ID.",
    effectHint: "modifies",
    untrustedOutput: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "The todo ID" },
      },
      required: ["id"],
    },
    outputSchema: {
      type: "object",
      properties: {
        success: { type: "boolean" },
        todo: todoSchema,
        error: { type: "string" },
      },
      required: ["success"],
    },
    execute: async ({ id } = {}) => {
      log("INVOKE", "label-invoke", `toggle-todo (id=${id})`);
      const todo = toggleTodo(Number(id));
      if (!todo) {
        log("RESULT", "label-result", `Todo #${id} not found`);
        return { success: false, error: `Todo #${id} not found.` };
      }
      log("RESULT", "label-result", `Todo #${id} is now ${todo.done ? "done" : "pending"}`);
      return { success: true, todo };
    },
  },
  delete: {
    name: "delete-todo",
    description: "Permanently delete a todo item by its numeric ID. Asks the person to confirm.",
    effectHint: "consequential",
    untrustedOutput: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "The todo ID to delete" },
      },
      required: ["id"],
    },
    outputSchema: {
      type: "object",
      properties: {
        success: { type: "boolean" },
        deleted: todoSchema,
        error: { type: "string" },
      },
      required: ["success"],
    },
    execute: async ({ id } = {}) => {
      log("INVOKE", "label-invoke", `delete-todo (id=${id}) — asking the person to confirm`);
      const confirmed = window.confirm(`An AI agent wants to delete todo #${id}. Allow?`);
      if (!confirmed) {
        log("RESULT", "label-result", `User denied deletion of #${id}`);
        return { success: false, error: "Deletion cancelled by user." };
      }
      const removed = deleteTodo(Number(id));
      if (!removed) {
        log("RESULT", "label-result", `Todo #${id} not found`);
        return { success: false, error: `Todo #${id} not found.` };
      }
      log("RESULT", "label-result", `Deleted todo #${id}`);
      return { success: true, deleted: removed };
    },
  },
};

// Convert one description into the shape the active API expects.
function toApiTool(tool, signal) {
  if (apiName === "window.toolManager") {
    return {
      name: tool.name,
      execute: tool.execute,
      signal,
      naturalLanguageProperties: {
        description: tool.description,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema,
        annotations: {
          effectHint: tool.effectHint,
          ...(tool.untrustedOutput ? { outputTrustHint: "untrusted" } : {}),
        },
      },
    };
  }

  const registered = {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    outputSchema: tool.outputSchema,
    execute: tool.execute,
  };
  const annotations = {};
  if (tool.effectHint === "none") annotations.readOnlyHint = true;
  if (tool.effectHint === "consequential") annotations.consequentialHint = true;
  if (tool.untrustedOutput) annotations.untrustedContentHint = true;
  if (Object.keys(annotations).length) registered.annotations = annotations;
  return registered;
}

async function registerTool(tool, signal) {
  const shaped = toApiTool(tool, signal);
  if (apiName === "window.toolManager") {
    await window.toolManager.registerTool(shaped);
  } else if (signal) {
    await document.modelContext.registerTool(shaped, { signal });
  } else {
    await document.modelContext.registerTool(shaped);
  }
  log("REGISTER", "label-register", `registerTool → "${tool.name}"`);
}

// ── Step 3: Register list-todos; offer toggle/delete only when needed ──

let actionTools = null;
let syncQueue = Promise.resolve();

function syncActionTools() {
  syncQueue = syncQueue.then(updateActionTools).catch((error) => {
    log("INFO", "label-register", error.message || String(error));
  });
  return syncQueue;
}

async function updateActionTools() {
  const needed = listTodos().length > 0;
  if (needed && !actionTools) {
    actionTools = new AbortController();
    await registerTool(tools.toggle, actionTools.signal);
    await registerTool(tools.delete, actionTools.signal);
  } else if (!needed && actionTools) {
    actionTools.abort();
    actionTools = null;
    log("REGISTER", "label-register", "Unregistered toggle-todo and delete-todo");
  }
}

async function startTools() {
  await registerTool(tools.list);
  setOnRender(syncActionTools);
  await syncActionTools();
}

// ── Initialization ──────────────────────────────────────────────

if (apiName) {
  statusEl.textContent = `WebMCP is supported (${apiName})`;
  statusEl.className = "status status--supported";
  log("INFO", "label-register", `Detected ${apiName}`);
  startTools();
} else {
  statusEl.textContent = "WebMCP not detected. The app still works for people.";
  statusEl.className = "status status--unsupported";
  log(
    "INFO",
    "label-register",
    "WebMCP not available. Tools are NOT registered. App works normally for humans."
  );
}
