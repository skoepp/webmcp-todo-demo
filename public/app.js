// ================================================================
//  Todo App — State, CRUD, Rendering, and UI Event Handlers
// ================================================================

// ── State ───────────────────────────────────────────────────────
let todos = [];
let nextId = 1;

// ── DOM references ──────────────────────────────────────────────
const todoListEl = document.getElementById("todo-list");
const emptyMsgEl = document.getElementById("empty-message");
const logEl = document.getElementById("event-log");

// ── Render hook ─────────────────────────────────────────────────
let onRenderCallback = null;

export function setOnRender(cb) {
  onRenderCallback = cb;
}

// ── Helpers ─────────────────────────────────────────────────────

export function log(label, labelClass, message) {
  const placeholder = logEl.querySelector(".log-placeholder");
  if (placeholder) placeholder.remove();

  const time = new Date().toLocaleTimeString();
  const entry = document.createElement("div");
  entry.className = "log-entry";

  const timestamp = document.createElement("span");
  timestamp.className = "timestamp";
  timestamp.textContent = `[${time}]`;

  const tag = document.createElement("span");
  tag.className = labelClass;
  tag.textContent = `[${label}]`;

  entry.append(timestamp, " ", tag, " ", String(message));
  logEl.appendChild(entry);
  logEl.scrollTop = logEl.scrollHeight;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Render ──────────────────────────────────────────────────────

function render() {
  todoListEl.innerHTML = "";
  emptyMsgEl.style.display = todos.length === 0 ? "block" : "none";

  todos.forEach((todo) => {
    const li = document.createElement("li");
    if (todo.done) li.classList.add("done");

    li.innerHTML = `
      <button class="btn-icon btn-toggle" data-id="${todo.id}" title="Toggle done">
        ${todo.done ? "✅" : "⬜"}
      </button>
      <span class="todo-text">${escapeHtml(todo.description)}</span>
      <span class="todo-id">#${todo.id}</span>
      <button class="btn-icon btn-delete" data-id="${todo.id}" title="Delete">🗑️</button>
    `;
    todoListEl.appendChild(li);
  });

  if (onRenderCallback) onRenderCallback();
}

// ── Core CRUD ───────────────────────────────────────────────────

export function addTodo(description) {
  const todo = { id: nextId++, description: description.trim(), done: false };
  todos.push(todo);
  render();
  return todo;
}

export function toggleTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return null;
  todo.done = !todo.done;
  render();
  return todo;
}

export function deleteTodo(id) {
  const index = todos.findIndex((t) => t.id === id);
  if (index === -1) return null;
  const [removed] = todos.splice(index, 1);
  render();
  return removed;
}

export function listTodos() {
  return todos;
}

// ── UI event handlers (human clicks) ────────────────────────────

todoListEl.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const id = Number(btn.dataset.id);

  if (btn.classList.contains("btn-toggle")) {
    toggleTodo(id);
  } else if (btn.classList.contains("btn-delete")) {
    deleteTodo(id);
  }
});

// ── Seed example todos ──────────────────────────────────────────

addTodo("Read the WebMCP W3C specification");
addTodo("Try the Model Context Tool Inspector extension");
