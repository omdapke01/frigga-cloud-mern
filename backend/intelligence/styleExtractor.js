export function extractStyleProfile({ configFacts, sampledFiles, allNodes }) {
  const nodes = sampledFiles.flatMap(file => file.rawNodes);
  const signatures = nodes.map(node => node.signatures);
  const hasClasses = nodes.some(node => node.type === "class");
  const errors = signatures.find(item => item.errorPattern && item.errorPattern !== "none");
  const validation = signatures.find(item => item.validationLibrary !== "none");
  return {
    conventions: {
      oopAndPatterns: {
        primaryParadigm: hasClasses ? "class_based" : nodes.length ? "functional_modular" : "not_detected",
        dependencyInjection: signatures.some(item => item.hasDependencyInjection) ? "constructor_injection" : "not_detected"
      },
      errorHandling: { strategy: errors?.errorPattern || "not_detected" },
      edgeCasesAndGuards: {
        guardClauseStyle: signatures.some(item => item.hasEarlyReturn) ? "early_return" : "not_detected",
        validationApproach: validation?.validationLibrary || configFacts.installedValidation[0] || "not_detected"
      },
      namingAndTypes: { typeStrictness: configFacts.strictTypeChecking ? "strict_typescript" : "standard" }
    },
    exemplars: findExamples(allNodes)
  };
}

function findExamples(allNodes) {
  const exemplars = [];
  const usedCodes = new Set();

  if (exemplars.length < 3) {
    // Look for a method with early return + custom error
    const serviceExemplar = allNodes.find(
      (n) => (n.type === "method" || n.type === "function") &&
             n.signatures.hasEarlyReturn &&
             (n.signatures.errorPattern === "throws_custom_error" || n.signatures.errorPattern === "try_catch_wrapped") &&
             !usedCodes.has(n.code)
    );
    if (serviceExemplar) {
      usedCodes.add(serviceExemplar.code);
      exemplars.push({
        category: "service_method",
        symbolPath: serviceExemplar.symbolPath,
        filePath: serviceExemplar.filePath,
        code: serviceExemplar.code
      });
    }
  }

  if (exemplars.length < 3) {
    // Look for a class with dependency injection or clean methods
    const classExemplar = allNodes.find(
      (n) => n.type === "class" && !usedCodes.has(n.code)
    );
    if (classExemplar) {
      usedCodes.add(classExemplar.code);
      exemplars.push({
        category: "class_di",
        symbolPath: classExemplar.symbolPath,
        filePath: classExemplar.filePath,
        code: classExemplar.code
      });
    }
  }

  if (exemplars.length < 3) {
    // Look for an error handler or function with validation
    const guardExemplar = allNodes.find(
      (n) => (n.type === "method" || n.type === "function" || n.type === "error_handler") &&
             n.signatures.validationLibrary !== "none" &&
             !usedCodes.has(n.code)
    );
    if (guardExemplar) {
      usedCodes.add(guardExemplar.code);
      exemplars.push({
        category: "error_handler",
        symbolPath: guardExemplar.symbolPath,
        filePath: guardExemplar.filePath,
        code: guardExemplar.code
      });
    }
  }

  return exemplars.slice(0, 3);
}
