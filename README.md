# WebMCP Todo Demo

A minimal, zero-dependency Todo application that demonstrates **WebMCP** (Web Model Context Protocol). WebMCP is the emerging W3C standard that lets websites expose structured tools for AI agents directly through the browser.

> **📝 Article:** This demo accompanies the article [WebMCP: Making Your Web App Agent-Ready](https://pub.towardsai.net/webmcp-making-your-web-app-agent-ready-d7d4d9cb790d?source=friends_link&sk=749e2500eece51230058c92c2642bea3) published on Towards AI.

## What is WebMCP?

WebMCP is a browser-native API (`navigator.modelContext`) that allows web pages to register **tools**. Tools are named functions with natural-language descriptions and JSON Schema inputs that AI agents can discover and invoke. Instead of screen-scraping or DOM parsing, agents interact with your app through explicit, structured contracts.

Think of it as your website becoming an MCP server that runs entirely client-side.

## What this demo covers

| Concept | Where in the code |
|---|---|
| **Feature detection** | `webmcp.js`: `navigator.modelContextTesting \|\| navigator.modelContext` |
| **Declarative API** with visible submit button | `index.html`: `<form toolname="add-todo">` |
| **Declarative API** with hidden auto-submit forms | `index.html`: `<form toolautosubmit hidden>` |
| **Agent-aware form submission** | `webmcp.js`: `e.respondWith()` |
| **Contextual tool descriptions** | `webmcp.js`: `updateToolContext()` on every render |
| **Imperative API** (future-ready, guarded) | `webmcp.js`: `registerImperativeTools()` |
| **Human-in-the-loop** (future-ready, guarded) | `webmcp.js`: `agent.requestUserInteraction()` |
| **Batch registration** (future-ready, guarded) | `webmcp.js`: `mcpApi.provideContext()` |

## Registered tools

The app exposes four tools to any AI agent visiting the page.

| Tool | Registration | Description |
|---|---|---|
| `add-todo` | Declarative, visible form | Adds a new todo item. The agent fills in the description and the user confirms by clicking Add. |
| `list-todos` | Declarative, hidden `toolautosubmit` form | Lists all todos with an optional `all`, `pending`, or `done` filter. |
| `toggle-todo` | Declarative, hidden `toolautosubmit` form | Toggles a todo between done and pending by numeric ID. |
| `delete-todo` | Declarative, hidden `toolautosubmit` form | Deletes a todo by numeric ID. |

## Prerequisites

- **Node.js 18** or newer. It is only used for the static file server and no `npm install` is needed.
- **Chrome 146 Canary** or newer with the WebMCP testing flag enabled.

## Quick start

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/webmcp-todo-demo.git
cd webmcp-todo-demo

# 2. Start the dev server (zero dependencies)
node server.js

# 3. Enable the WebMCP flag in Chrome
#    Navigate to chrome://flags/#enable-webmcp-testing, set it to Enabled, and relaunch.

# 4. Open the app
#    Navigate to http://localhost:3000
```

## Testing with the Model Context Tool Inspector

1. Install the **[Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)** Chrome extension.
2. Open the extension popup while on `http://localhost:3000`.
3. All four tools appear with their schemas and descriptions.
4. Select a tool, provide input arguments, and click **Execute Tool**.
5. For `add-todo`, the form pre-fills and waits for the user to click Add. This is the human-in-the-loop confirmation step. For the other three tools, `toolautosubmit` triggers execution immediately.

## Project structure

```
webmcp-todo-demo/
├── server.js          # Zero-dependency Node.js static file server
├── package.json
├── README.md
└── public/
    ├── index.html     # HTML with declarative WebMCP form attributes
    ├── style.css      # Minimal UI styles
    ├── app.js         # Todo app logic: state, CRUD, render, and UI handlers
    └── webmcp.js      # WebMCP integration covering Steps 1 to 5 (module entry point)
```

`webmcp.js` is the module entry point. It imports `app.js` and owns all agent-facing code.

## How it works

### Chrome 146: Declarative API

Chrome 146's `navigator.modelContextTesting` exposes only consumer methods such as `listTools` and `executeTool`. There is no `registerTool`. Instead, the browser registers tools automatically by reading `<form toolname="...">` attributes from the DOM.

The demo uses two declarative patterns.

**1. Visible form with a submit button (`add-todo`)**

The user sees this form on the page. When an agent invokes the tool, the browser pre-fills the input and waits for the user to click Add before submitting. This provides natural human-in-the-loop confirmation.

```html
<form
  toolname="add-todo"
  tooldescription="Add a new todo item to the list."
>
  <input type="text" name="description" required />
  <button type="submit">Add</button>
</form>
```

**2. Hidden auto-submit forms (`list-todos`, `toggle-todo`, `delete-todo`)**

These forms are hidden from the user and marked with `toolautosubmit`. The browser submits them immediately when an agent invokes the tool and no user interaction is required.

```html
<form
  id="delete-todo-form"
  toolname="delete-todo"
  tooldescription="Permanently delete a todo item by its numeric ID."
  toolautosubmit
  hidden
>
  <input type="number" name="id" />
</form>
```

The `submit` event handler in `webmcp.js` processes the action and returns a structured result via `e.respondWith()`.

**3. Contextual tool descriptions**

On every state change, `updateToolContext()` updates the `tooldescription` attribute of the `list-todos` form with a snapshot of the current todos. This means the agent always has up-to-date context embedded in the tool description without needing a separate read call first.

### Future: Imperative API (spec-defined, not yet in Chrome 146)

The W3C spec defines `registerTool()`, `provideContext()`, and `requestUserInteraction()` for programmatic tool registration. `webmcp.js` includes this code behind feature guards that activate automatically when Chrome ships the full API.

```javascript
function registerImperativeTools() {
  if (!mcpApi || typeof mcpApi.registerTool !== "function") return;
  // registerTool() calls here. These are currently no-ops in Chrome 146.
}
```

## Key takeaways

- WebMCP is additive. Your app works identically for human users and the tools are an invisible layer consumed only by agents.
- No backend changes are needed. Tools run in the browser using your existing client-side JavaScript.
- Tools operate within the user's authenticated browser session so no separate OAuth flow is required.
- The demo includes both APIs in one codebase. The declarative forms work today and the imperative code is guarded and ready for when Chrome ships the full API.

## Resources

- [W3C WebMCP Specification](https://webmachinelearning.github.io/webmcp/)
- [Chrome Blog: WebMCP Early Preview](https://developer.chrome.com/blog/webmcp-epp)
- [Chrome Blog: When to use WebMCP and MCP](https://developer.chrome.com/blog/webmcp-mcp-usage)
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)
- [GoogleChromeLabs/webmcp-tools](https://github.com/GoogleChromeLabs/webmcp-tools)
- [webmachinelearning/webmcp](https://github.com/webmachinelearning/webmcp)

## License

MIT
