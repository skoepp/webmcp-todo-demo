# WebMCP Todo Demo

A minimal, zero-dependency Todo application that demonstrates **WebMCP**. WebMCP lets websites expose structured tools for AI agents directly through the browser.

> **Article:** This demo accompanies the article [WebMCP: Making Your Web App Agent-Ready](https://pub.towardsai.net/webmcp-making-your-web-app-agent-ready-d7d4d9cb790d?source=friends_link&sk=749e2500eece51230058c92c2642bea3) published on Towards AI.
>
> **Note:** The article shows the older API. This repository is up to date.

## What is WebMCP?

WebMCP is a browser API that lets a page register **tools**. A tool is a named function with a natural-language description and JSON Schema inputs that an AI agent can discover and invoke. Instead of scraping the page, the agent calls the tool.

The draft spec registers tools on `window.toolManager`. Chrome currently documents `document.modelContext`. This demo uses `window.toolManager` when the browser has it, otherwise `document.modelContext`.

## What this demo covers

| Concept | Where in the code |
|---|---|
| **Feature detection** | `webmcp.js`: `window.toolManager`, then `document.modelContext` |
| **Declarative API** with a visible submit button | `index.html`: `<form toolname="add-todo">` |
| **Imperative registration** | `webmcp.js`: `registerTool()` for `list-todos`, `toggle-todo`, and `delete-todo` |
| **Human confirmation** | `webmcp.js`: `window.confirm()` before every `delete-todo` |
| **Tools that follow page state** | `webmcp.js`: `toggle-todo` and `delete-todo` are offered only while the list has items |

## Registered tools

| Tool | Registration | Description |
|---|---|---|
| `add-todo` | Declarative, visible form | Adds a new todo. The agent fills in the description and the person confirms by clicking Add. |
| `list-todos` | Imperative | Returns `{ count, todos }` with an optional `all`, `pending`, or `done` filter. |
| `toggle-todo` | Imperative, only while the list has items | Toggles a todo between done and pending by numeric ID. |
| `delete-todo` | Imperative, only while the list has items | Asks the person to confirm, then deletes a todo by numeric ID. |

## Prerequisites

- **Node.js 18** or newer. It is only used for the static file server. Tests also need the Playwright package already listed in `package.json`.
- **Chrome** with WebMCP enabled, or **Chrome Canary** for `window.toolManager`.

## Quick start

```bash
# 1. Clone the repository
git clone https://github.com/skoepp/webmcp-todo-demo.git
cd webmcp-todo-demo

# 2. Start the app
npm start

# 3. Enable WebMCP in Chrome if the status box says it was not detected
#    chrome://flags/#enable-webmcp-testing

# 4. Open the app
#    http://localhost:3000
```

## Testing

```bash
npm test                 # Chrome and the simulated toolManager
npm run test:chrome      # installed Chrome, document.modelContext
npm run test:canary      # Chrome Canary, window.toolManager
npm run test:simulated   # stand-in for window.toolManager
```

You can also inspect tools with the **[Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)** extension:

1. Open the extension popup on `http://localhost:3000`.
2. The registered tools appear with their schemas and descriptions.
3. Select a tool, provide input, and click **Execute Tool**.
4. For `add-todo`, the form waits for the person to click Add. For `delete-todo`, the page asks for confirmation.

## Project structure

```
webmcp-todo-demo/
├── server.js          # Zero-dependency Node.js static file server
├── package.json
├── README.md
└── public/
    ├── index.html     # Page and the declarative add-todo form
    ├── style.css      # Minimal UI styles
    ├── app.js         # Todo app logic: state, CRUD, render, and UI handlers
    └── webmcp.js      # WebMCP integration (module entry point)
```

`webmcp.js` is the module entry point. It imports `app.js` and owns all agent-facing code. `app.js` knows nothing about WebMCP.

## How it works

### Feature detection

`webmcp.js` checks `window.toolManager` first, then `document.modelContext`, and registers on one of them only. The status box names the API in use. If neither API exists, the page still works for people.

### Declarative API (`add-todo`)

The visible form is a normal HTML form with WebMCP attributes. When an agent invokes the tool, the browser fills in the description and waits for the person to click Add.

```html
<form
  toolname="add-todo"
  tooldescription="Add a new todo item to the list."
>
  <input type="text" name="description" required />
  <button type="submit">Add</button>
</form>
```

### Imperative API (`list-todos`, `toggle-todo`, `delete-todo`)

Each tool is described once. A small function converts that description into the shape the active API needs, then `registerTool()` registers it.

`list-todos` stays available for the life of the page. `toggle-todo` and `delete-todo` are registered while the list has items and unregistered, by aborting their `AbortSignal`, when the list is empty.

`delete-todo` calls `window.confirm()` before every deletion. If the person says no, the tool returns `{ success: false, error: "Deletion cancelled by user." }`.

## Key takeaways

- WebMCP is additive. The app works for people when WebMCP is missing.
- No backend is required. Tools run in the browser with the page's existing JavaScript.
- Tools run in the person's session, so delete still asks the person first.
- The same tool descriptions work with `window.toolManager` and `document.modelContext`.

## Resources

- [WebMCP Specification](https://webmachinelearning.github.io/webmcp/)
- [Chrome: Imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
- [Chrome: Declarative API](https://developer.chrome.com/docs/ai/webmcp/declarative-api)
- [Chrome Blog: WebMCP Early Preview](https://developer.chrome.com/blog/webmcp-epp)
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)

## License

MIT
