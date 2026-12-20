import MonacoEditor, { loader } from "@monaco-editor/react";
import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";

self.MonacoEnvironment = { getWorker: () => new Worker() };
loader.config({ monaco });
monaco.editor.defineTheme("claw", {
  base: "vs-dark", inherit: true,
  rules: [{ token: "comment", foreground: "8190a8" }, { token: "string", foreground: "8adcb6" },
    { token: "keyword", foreground: "c599ff" }, { token: "number", foreground: "ffb783" }],
  colors: { "editor.background": "#0d111a", "editor.lineHighlightBackground": "#151c29",
    "editorLineNumber.foreground": "#5f718d", "editorLineNumber.activeForeground": "#b3c6e0" }
});

const options = { automaticLayout: true, minimap: { enabled: false }, fontSize: 14, lineHeight: 24,
  scrollBeyondLastLine: false, padding: { top: 16 }, fontFamily: "Consolas, monospace", tabSize: 2 };

export type Review = { patchedContent: string; stats: { added: number; removed: number } };
type Props = {
  path: string; value: string; review?: Review; busy: boolean; onEdit: (value: string) => void;
};

export function Editor({ path, value, review, busy, onEdit }: Props) {
  const languages: Record<string, string> = { js: "javascript", ts: "typescript", tsx: "typescript", jsx: "javascript",
    py: "python", cpp: "cpp", java: "java", mjs: "javascript", cjs: "javascript" };
  const language = languages[path.split(".").pop() || ""] || "plaintext";
  if (review) return <Diff original={value} modified={review.patchedContent} language={language} />;
  return <MonacoEditor theme="claw" value={value} language={language} onChange={v => onEdit(v ?? "")}
    options={{ ...options, readOnly: busy, wordWrap: "on" }} />;
}

function Diff({ original, modified, language }: { original: string; modified: string; language: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const editor = monaco.editor.createDiffEditor(host.current!, {
      ...options, theme: "claw", readOnly: true, renderSideBySide: false
    });
    const before = monaco.editor.createModel(original, language);
    const after = monaco.editor.createModel(modified, language);
    editor.setModel({ original: before, modified: after });
    return () => {
      // Detach both models before releasing either of them.
      editor.setModel(null);
      editor.dispose();
      before.dispose();
      after.dispose();
    };
  }, [original, modified, language]);
  return <div className="h-full" ref={host} />;
}
