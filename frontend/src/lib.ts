import type { FileNode, FlatFile } from "./types";

export function buildTree(files: FlatFile[]): FileNode[] {
  const root: FileNode[] = [];

  for (const file of files) {
    const segments = file.path.split("/");
    let pointer = root;
    let currentPath = "";

    segments.forEach((segment, index) => {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      const isLast = index === segments.length - 1;
      const explicitFolder = isLast && file.type === "folder";
      let existing = pointer.find((node) => node.name === segment);

      if (!existing) {
        existing = {
          id: currentPath,
          name: segment,
          path: currentPath,
          type: isLast && !explicitFolder ? "file" : "folder",
          children: isLast && !explicitFolder ? undefined : []
        };
        pointer.push(existing);
      }

      if (!isLast || explicitFolder) {
        existing.children ??= [];
        pointer = existing.children;
      }
    });
  }

  return root.sort(sortNodes).map((node) => sortRecursively(node));
}

function sortRecursively(node: FileNode): FileNode {
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.sort(sortNodes).map((child) => sortRecursively(child))
  };
}

function sortNodes(a: FileNode, b: FileNode) {
  if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
  return a.name.localeCompare(b.name);
}
