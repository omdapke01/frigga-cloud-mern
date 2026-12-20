import { randomUUID } from "node:crypto";

export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}

export function text(value, max, label) {
  check(typeof value === "string" && value.trim() && value.length <= max, label + " is required (max " + max + " characters).");
  return value.trim();
}

function validatePath(path) {
  check(typeof path === "string" && path.length <= 180 &&
    path.split("/").every(part => /^[\w.@ ()+-]+$/.test(part) && part.trim() === part && ![".", ".."].includes(part)),
    "Use a relative path, for example src/cart.js.");
}

const starter = {
  "checkout.js": "import { total } from './cart.js';\n\n// Show the final price, including tax.\nexport function checkout(items) {\n  if (!items.length) return 'Cart is empty';\n\n  const subtotal = items.reduce((sum, item) => {\n    return sum + item.price * item.quantity;\n  }, 0);\n\n  return total(subtotal).toFixed(2);\n}\n",
  "cart.js": "import { tax } from './tax.js';\n\nexport function total(price) {\n  return price + tax(price);\n}\n",
  "tax.js": "export function tax(price) {\n  return price * 0.18;\n}\n",
  "unused.js": "export function greet(name) {\n  return 'Hello ' + name;\n}\n"
};

export function createProject(ownerId, body) {
  const name = text(body.name, 60, "Project name");
  const entries = Object.entries(body.sample === true ? starter : { "index.js": "" })
    .map(([path, content]) => ({ path, content, type: "file" }));
  return { ownerId, id: randomUUID(), name, revision: 0, entries, updatedAt: new Date() };
}

// One MongoDB document per small project makes directory operations atomic.
export function updateEntries(entries, body) {
  const { action, path, newPath, content, type } = body;
  validatePath(path);
  const current = entries.find(entry => entry.path === path);
  const inside = entry => entry.path === path || entry.path.startsWith(path + "/");
  if (action === "create") {
    check(!current, "That path already exists.", 409);
    check(["file", "folder"].includes(type), "Choose file or folder.");
    entries.push(type === "file" ? { path, type, content: "" } : { path, type });
  } else {
    check(current, "Entry not found.", 404);
    if (action === "save") {
      check(current.type === "file" && typeof content === "string", "Select a text file.");
      check(Buffer.byteLength(content) <= 100000, "Files must be 100 KB or smaller.", 413);
      current.content = content;
    } else if (action === "delete") {
      entries = entries.filter(entry => !inside(entry));
    } else if (action === "rename") {
      validatePath(newPath);
      check(!newPath.startsWith(path + "/"), "Cannot move an entry into itself.");
      for (const entry of entries.filter(inside)) {
        entry.path = newPath + entry.path.slice(path.length);
        validatePath(entry.path);
      }
    } else check(false, "Unknown operation.");
  }

  const byPath = new Map(entries.map(entry => [entry.path, entry]));
  check(entries.length === byPath.size, "Destination already exists.", 409);
  for (const entry of entries) {
    const parts = entry.path.split("/");
    while (parts.length > 1) {
      parts.pop();
      const parent = parts.join("/");
      check(byPath.get(parent)?.type !== "file", "A file blocks this folder path.", 409);
      if (!byPath.has(parent)) byPath.set(parent, { type: "folder", path: parent });
    }
  }
  check(byPath.size <= 80 && Buffer.byteLength(JSON.stringify(entries)) <= 1000000,
    "Small projects support 80 entries and 1 MB total.", 413);
  return [...byPath.values()];
}
