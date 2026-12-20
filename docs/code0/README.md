# Code0 development log

[Project overview](../../README.md) · [Regression tests](../../backend/test/app.test.js) · [Submission PDF](../NinjaClaw-Om-Dapke.pdf)

I ran Code0 in VS Code with Copilot selected as the provider. The screenshots show the original NinjaClaw workspace. This log separates the work I requested there from the implementation and checks in the Frigga Cloud edition.

## Three tasks from the session

1. **Follow the data from the parser to chat.** I supplied three equivalent implementations of a tax function. Code0 searched for the arrow declaration, read `astParser.js` and looked for the dependency and context code. That narrowed the investigation to where the parser records a name and where the graph formats a signature.
2. **Review regression coverage.** I asked for test cases before changing production code. Code0 delegated a read-only review to its Test Writer. The cases included ordinary declarations, both kinds of arrow body and an anonymous callback nested inside a named arrow.
3. **Set boundaries for the fix.** I asked Code0 to use syntax fields, preserve Style DNA and leave regression expectations intact. The submission implements those constraints with a separate field for the arrow signature. The tests check the exact displayed text and the original source independently.

### Session screenshots

| Screenshot | What to look for |
| --- | --- |
| [Reproduction and trace request](01-reproduction.png) | Three inputs, the missing name and the expected signature |
| [Code search](03-trace.png) | The search for the binding, dependency code and parser |
| [Test Writer and implementation request](04-tests.png) | The read-only test review and limits on changes |
| [Scope and verification prompts](02-scope.png) | The distinction between dependency signatures and Style DNA examples |

These are prompts and tool traces. The results below come from the submission code and its tests. OpenAI Codex assisted with implementation, verification and documentation in this repository.

## Reproducing the missing arrow name

At commit `911e0fe`, the sample checkout project uses `checkout.js → cart.js → tax.js`. Changing only the syntax of the tax function altered what the editor showed for the same calculation.

| Source in tax.js | Dependency signature before the change |
| --- | --- |
| `export function tax(price) { return price * 0.18; }` | `function tax(price)` |
| `export const tax = (price) => price * 0.18;` | `(price) => price * 0.18` |
| `export const tax = (price) => { return price * 0.18; };` | `(price) =>` |

The two arrow forms should both display `tax(price)`. The implementation belongs in the source file. Style DNA may separately use selected source examples.

The browser reproduction used an isolated MongoDB database. It registered a test account, opened the checkout sample, edited and saved `tax.js`, reopened `checkout.js` and asserted the text of the second dependency.

![The expression body appears in Context Preview without its binding name](preview-before.png)

## Why the name disappeared

In `const tax = (price) => price * 0.18`, Tree-sitter puts the identifier `tax` on the parent variable declaration. The arrow node starts at `(price)`. Reading its first line therefore lost the name. Splitting that line at an opening brace also left expression bodies intact.

The [parser](../../backend/intelligence/astParser.js) now checks that the arrow is the direct value of a variable declaration with an identifier. It reads the name, parameters and optional type annotations from syntax fields. A nested callback cannot borrow the outer name. The [graph](../../backend/intelligence/dependencyGraph.js) uses the resulting signature and omits unbound arrows. Style DNA can still read the full node source.

![The same dependency after the fix shows tax(price)](preview-after.png)

## Verification in this repository

| Check | Outcome |
| --- | --- |
| Original suite | All 8 tests passed before adding coverage. |
| New cases against the old parser | 9 passed and 5 failed. The failures covered two arrow forms, a callback, TypeScript and the preview-to-chat comparison. |
| Corrected parser and final suite | 15 passed, 0 failed, 0 skipped. The additional test checks that Style DNA still receives the source of a typed arrow with a destructured parameter. |
| Production build and browser | TypeScript and Vite completed. Chrome exercised account creation, diff rejection and acceptance, saving, reloading, import removal and folder creation. The separate arrow reproduction displayed `tax(price)` after saving. |

The integration test initially matched a mention of `<dependency_signatures>` in the prompt instructions. Anchoring the opening and closing tags to their own lines made the assertion inspect the actual dependency block. Style examples elsewhere in the prompt can legitimately contain source code.

To repeat the check, run `npm test`, `npm run build` and `npm run test:browser`. For the visual comparison, open a fresh checkout sample, replace `tax.js` with either arrow form above, save it and return to `checkout.js`. The second dependency should display `tax(price)`.

This fix covers directly bound JavaScript and TypeScript arrows. It does not infer public names for anonymous default exports, object properties or indirect assignments.
