import { astWorkerPool } from "./astWorkerPool.js";
import { sniffConfigFiles } from "./configSniffer.js";
import { sampleStratifiedFiles } from "./fileSampler.js";
import { extractStyleProfile } from "./styleExtractor.js";
import { DependencyGraph } from "./dependencyGraph.js";
import { isSensitiveFile, scrubSecrets } from "./secretScrubber.js";
import { check } from "../projects.js";

async function indexProject(project) {
  const files = project.entries.filter(entry => entry.type === "file" && !isSensitiveFile(entry.path));
  const parsed = await Promise.all(files.map(file => astWorkerPool.parseFile(file.path, file.content)));
  const supported = parsed.filter(file => !file.error);
  const graph = new DependencyGraph();
  graph.updateProjectFiles(supported);
  const profile = extractStyleProfile({
    configFacts: sniffConfigFiles(files),
    sampledFiles: sampleStratifiedFiles(supported),
    allNodes: supported.flatMap(file => file.nodes)
  });
  return { graph, profile };
}

// A revision refers to an immutable snapshot. Bound the cache across accounts.
export function createAnalyzer() {
  const cache = new Map();
  return async (project, path) => {
    const file = project.entries.find(item => item.path === path && item.type === "file");
    check(file, "Select a saved file.", 404);
    check(!isSensitiveFile(path), "Sensitive configuration files are excluded from analysis.", 403);
    const key = JSON.stringify([project.ownerId, project.id, project.revision]);
    if (!cache.has(key)) {
      if (cache.size >= 12) cache.delete(cache.keys().next().value);
      cache.set(key, indexProject(project).catch(error => { cache.delete(key); throw error; }));
    }
    const { graph, profile } = await cache.get(key);
    const dependencies = graph.extractDependencySignatures(path, 2).map(dep => ({
      ...dep, signaturesSummary: scrubSecrets(dep.signaturesSummary, dep.filePath)
    }));
    return { file, profile, dependencies, language: graph.fileMap.get(path)?.language || "plaintext" };
  };
}
