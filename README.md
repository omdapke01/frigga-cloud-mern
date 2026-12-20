# NinjaClaw

NinjaClaw is a browser IDE for working on multi-file projects. When a developer asks for help with a function call, the editor can find the imported function's signature in a neighboring file. That saves the developer from copying related code into chat.

**Status** — This repository contains the plan for a focused edition of [NinjaClaw-updated](https://github.com/omdapke01/NinjaClaw-updated). The runnable source is currently in the original repository.

## Proposed demo

1. Sign in, create a project, edit several JavaScript files in Monaco and reload the page to verify that the changes persist.
2. Open `checkout.js`. It imports `total(price)` from `cart.js`, which imports `tax(price)` from `tax.js`.
3. Inspect the context selected for the active file. Both function signatures should appear. An unrelated file, `unused.js`, should stay out of the dependency list.
4. Remove the import from `cart.js`, save and confirm that `tax(price)` disappears from the list after indexing.

## Architecture

The React client uses Monaco for editing. The Node.js and Express API checks workspace access and stores projects and files in MongoDB. Tree-sitter parses source files in background workers. A project-specific graph follows supported relative imports up to two levels deep and extracts signatures for the AI prompt.

The proposed addition is a **Context preview** panel that shows which files contributed signatures and why. The panel should work without an AI key. The first demo will focus on JavaScript relative imports. Dynamic imports and package aliases are outside its scope.

## Verification plan

- Check that a second account cannot read the first account's files or dependency context.
- Test direct and indirect imports, circular imports, renamed files and deleted dependencies.
- Confirm the preview and AI prompt use the same dependency selection.
- Verify that editing and saving still work with no AI key or code execution service.
