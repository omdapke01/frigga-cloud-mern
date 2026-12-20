export type FlatFile = { path: string; type: "file" | "folder"; content?: string };
export type FileNode = FlatFile & { id: string; name: string; children?: FileNode[] };
export type Project = { id: string; name: string; revision: number; entries: FlatFile[] };
export type Analysis = {
  language: string;
  dependencies: { filePath: string; via: string; hop: number; signaturesSummary: string }[];
  conventions: {
    oopAndPatterns: { primaryParadigm: string };
    edgeCasesAndGuards: { guardClauseStyle: string };
    errorHandling: { strategy: string };
  };
  examples: string[];
};
