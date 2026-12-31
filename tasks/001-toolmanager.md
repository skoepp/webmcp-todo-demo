# Task 001: support window.toolManager

## Goal
Register the tools through `window.toolManager` when the browser has it, otherwise through `document.modelContext`.
Remove API names that no longer exist.

## Why
- The draft spec registers tools on `window.toolManager`. Chrome's documentation still describes `document.modelContext`.
- The demo looks for `navigator.modelContextTesting` and `navigator.modelContext`. Both are gone in Chrome 159, so the page says "WebMCP not detected".
- `delete-todo` is an auto-submitting form, so an agent can delete without asking.
- The event log inserts todo text as HTML.

## The two APIs
| | `window.toolManager` | `document.modelContext` |
|---|---|---|
| Register | `registerTool(tool)` | `registerTool(tool, { signal })` |
| Remove | abort `signal`, a field of the tool | abort `signal`, in the second argument |
| `description`, `inputSchema`, `outputSchema` | inside `naturalLanguageProperties`, all required | directly on the tool, `outputSchema` optional |
| Read-only tool | `annotations: { effectHint: "none" }` | `annotations: { readOnlyHint: true }` |
| Changing tool | `annotations: { effectHint: "modifies" }` | no hint |
| Deleting tool | `annotations: { effectHint: "consequential" }` | `annotations: { consequentialHint: true }` |

In both, `registerTool()` returns a promise, a duplicate name is rejected, and `execute(input, { signal })` returns plain JSON data.

## Requirements
1. Check `window.toolManager` first, then `document.modelContext`. Register on one of them only.
2. Describe each tool once. One small function converts that description into the shape each API needs.
3. Register `list-todos`, `toggle-todo` and `delete-todo` in JavaScript. Remove their three hidden forms and handlers, because names must be unique.
4. Keep `add-todo` as the declarative form example.
5. Return plain objects:
   - `list-todos` -> `{ count, todos: [{ id, description, done }] }`, with optional `filter`: `all`, `pending` or `done`
   - `toggle-todo` -> `{ success: true, todo }`
   - `delete-todo` -> `{ success: true, deleted }`
   - unknown ID -> `{ success: false, error }`
   - person says no -> `{ success: false, error: "Deletion cancelled by user." }`
6. `delete-todo` asks with `window.confirm()` before every deletion. Remove `requestUserInteraction()`.
7. Replace `provideContext()` and the changing `list-todos` description. Instead, offer `toggle-todo` and `delete-todo` only while the list has items.
8. Escape text in the event log in `public/app.js`.
9. The status box names the API in use, for example "WebMCP is supported (window.toolManager)", and contains "not detected" when there is none.
10. Update `README.md` and the description in `package.json`.

## Done when
`npm run test:chrome` and `npm run test:simulated` pass. `npm run test:canary` passes, or the reason it cannot run is written down.

## Result
(Builder fills this in.)

### Article impact
| Article step | Still correct? | What changed |
|---|---|---|
| Introduction and "What is WebMCP?" | | |
| Step 1: Feature detection | | |
| Step 2: Declarative form | | |
| Step 3: JavaScript registration | | |
| Step 4: Human confirmation | | |
| Step 5: Contextual re-registration | | |
| Testing, status and setup | | |
