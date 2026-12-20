# NinjaClaw — Context Preview

**Om Dapke** · Frigga Cloud Software Developer Intern submission

[Submission PDF](docs/NinjaClaw-Om-Dapke.pdf) · [Screenshot demo](#try-context-preview) · [Code0 evidence](docs/code0/README.md) · [Run locally](#run-locally)

NinjaClaw is a browser IDE for small coding projects. Open a file and see which local functions the AI assistant can reference before you ask for an edit. Review the proposed change in Monaco and decide whether to save it.

This edition adapts [my original NinjaClaw project](https://github.com/omdapke01/NinjaClaw-updated). It reuses its Tree-sitter workers, dependency analysis, style detection, diff parser and parts of the React editor. **Context Preview** is new here. The preview and chat share a single analysis of the saved project revision.

![Monaco showing checkout.js with a direct import from cart.js and an indirect import from tax.js](docs/context.png)

## Features and technology

- **Private projects.** Register or sign in, create files and folders, and save edits to MongoDB. The API checks project ownership and rejects stale revisions.
- **Code intelligence.** Inspect a saved file's direct and indirect imports, jump to a dependency and see the project's coding patterns in Style DNA.
- **AI editing.** Ask Gemini about the active file, review a proposed patch in Monaco and accept or reject it. The editor and preview work without an API key.

The MERN stack consists of **MongoDB, Express.js, React and Node.js**. The client uses TypeScript, Vite, Tailwind CSS and Monaco. The backend uses the MongoDB Node.js driver, JWT, bcrypt and Tree-sitter WebAssembly parsers in worker threads.

## Run locally

Use Git, Node.js 22.14+ and npm. From the folder where you want the project, run the following commands.

```sh
git clone https://github.com/omdapke01/frigga-cloud-mern.git
cd frigga-cloud-mern
npm ci
npm run dev
```

Open [the editor](http://127.0.0.1:5173) once the terminal reports `MongoDB ping OK`. The [health endpoint](http://127.0.0.1:4000/api/health) checks the database and reports whether the server has a chat key configured.

By default, the backend launches a real MongoDB process on loopback using `mongodb-memory-server-core`. The first start downloads the MongoDB binary, which can be several hundred MB on Windows. The development database persists under `.local/data`. Tests use separate temporary databases.

To run the built client and API together, stop the dev servers, run `npm run build` followed by `npm start`, and open [port 4000](http://127.0.0.1:4000). Vite bundles Monaco locally, so the editor does not depend on a CDN.

## Try Context Preview

[Open the editor screenshot](docs/context.png) · [See the corrected arrow signature](docs/code0/preview-after.png) · [View a diff review](docs/review.png)

1. Create an account and select **Open sample project**.
2. Open `checkout.js`. The preview shows `total(price)` from `cart.js` and `tax(price)` from `tax.js`. The unrelated `unused.js` stays out of the dependency list.
3. Click `cart.js` in the preview. Replace the whole file with the function below and save with **Ctrl+S** or **Cmd+S**.

   ```js
   export function total(price) {
     return price;
   }
   ```

4. Reopen `checkout.js`. Only `cart.js` remains in the preview because the tax import is gone. Reload the page to verify the saved edit.
5. Use **New File** with a path such as `src/discount.js` to create a nested file. The explorer also supports creating, renaming, moving and deleting folders.

## Optional configuration

Copy [backend/.env.example](backend/.env.example) to `backend/.env` and restart the backend after making changes. Keep credentials out of Git.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Enables live Gemini chat and AI edits. Editing, Context Preview and Style DNA work without a key. |
| `GEMINI_MODEL` | Select a Gemini model available to your key. The default is `gemini-2.5-flash`. |
| `MONGODB_URI` | Use an existing MongoDB server instead of the bundled development process. |
| `MONGODB_DB_NAME` | Defaults to `ninjaclaw_frigga`. Use a dedicated database. |
| `JWT_SECRET` | A random secret of at least 32 characters. Without it, development sessions expire on server restart. |

For `NODE_ENV=production`, both `JWT_SECRET` and `MONGODB_URI` are required. The included local database is for development on a trusted machine.

## AI chat and diff review

With a key configured, open **AI Chat** in `checkout.js` and ask "Add a dollar sign to the total using a search/replace diff." Choose **Review diff**, inspect the change, then **Reject** or **Accept & save**. The screenshot below uses the repeatable browser test response.

![Monaco reviewing a one-line currency formatting change](docs/review.png)

Each question sends the request, saved active file, selected dependency signatures, project metadata, style conventions and up to two example snippets to Gemini. Chat questions are independent. The preview shows the dependency portion of that context. Sensitive filenames are excluded and common secret patterns are filtered, but filtering is best effort. Use sample code without private data.

## Architecture

| Layer | Responsibility |
| --- | --- |
| [React and TypeScript](frontend/src/App.tsx) | Project explorer, tabs, Monaco editor, unsaved changes, chat and review. |
| [Express on Node.js](backend/app.js) | Validates requests, verifies JWTs, enforces ownership and serves the built client. Passwords are hashed with bcrypt. |
| [MongoDB](backend/projects.js) | Users and projects live in separate collections. Each small project stores its files and folders in one document so a rename updates all descendants atomically. Revision checks prevent silent concurrent overwrites. |
| [Tree-sitter analysis](backend/intelligence/analyze.js) | Worker threads parse files. A breadth-first walk follows relative imports for two levels, records the parent path and avoids cycles. The cache key includes the account, project and revision. |
| [Style DNA](backend/intelligence/styleExtractor.js) | Samples parsed code to identify class usage, early returns, error patterns and representative code. |
| [AI edits](backend/intelligence/diffEngine.js) | A search block must match a unique set of complete lines. The editor previews the replacement before saving. |

## Verification

The submission passed **15 backend tests**, the TypeScript check, the production build and the Chrome workflow. A separate live Gemini check on the checkout sample returned both imported function names and a patch that applied and saved in an isolated database.

```sh
npm test
npm run build
npm run test:browser
```

The last command requires a built frontend and an installed Chrome browser. Set `BROWSER_CHANNEL=msedge` to use Edge. The [backend tests](backend/test/app.test.js) cover authentication, project isolation, MongoDB operations, stale revisions, context selection and diff parsing. The [browser test](scripts/browser.mjs) registers a temporary user, opens the sample, rejects and accepts a patch, reloads the page, edits an import and checks the updated graph. Tests inject a fixed provider response and never require a Gemini key.

## Scope and limitations

- Projects support up to 80 entries, 100 KB per file and 1 MB of serialized project entries. The project list loads saved file contents for this small-workspace design.
- Static relative JavaScript and TypeScript imports give the most reliable graph. Dynamic imports, aliases, package resolution and full language semantics are outside this demo. Style DNA is heuristic.
- Chat reviews one file at a time. The IDE does not execute submitted code or guarantee that a proposed patch compiles.
- This edition omits the terminal, execution services, shared workspaces, Redis queues and cloud snapshot storage.

## How I used Code0

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) with Copilot on the original NinjaClaw workspace. I focused on a bug that changed the context shown to developers when they rewrote a function as an arrow. The checks below were run separately in this submission repository.

| Task | What I used Code0 for | Independent check and outcome |
| --- | --- | --- |
| [Trace an exported arrow](docs/code0/03-trace.png) | I asked Code0 to follow a declaration from the parser to the preview and chat. Its code search located the parser and dependency files. | Comparing the Tree-sitter nodes showed that the variable declaration owns the name. The arrow itself has no name field. |
| [Design regression cases](docs/code0/04-tests.png) | I asked Code0's Test Writer to review coverage for ordinary functions, arrow bodies and nested callbacks. | The first expanded run reproduced five failures. The final tests cover both arrow forms, a nested callback, TypeScript and the existing declaration format. |
| [Scope the fix](docs/code0/02-scope.png) | I asked for a small change that kept the source available to Style DNA while separating it from the signature. | A browser check confirmed that the preview changed from `(price) => price * 0.18` to `tax(price)`. A separate test checks the dependency section of the AI prompt. |

The useful distinction was between **a function's signature and an example of its implementation**. A check against the whole prompt would also inspect Style DNA examples. The final test isolates the dependency section instead.

[Development log, four Code0 screenshots and before/after evidence](docs/code0/README.md)

OpenAI Codex assisted with the MERN adaptation, Context Preview, the parser patch, tests and documentation. Code0 provided investigation and test-planning assistance. The screenshots record the prompts and tool activity in the original workspace.
