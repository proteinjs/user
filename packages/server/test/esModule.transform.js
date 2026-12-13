'use strict';
// A dependency published as an ES module only cannot be loaded by a suite as it is: jest loads a
// suite's modules as CommonJS. This compiles such a file to CommonJS on its way into a suite and
// changes nothing else of it (the target is syntax Node runs as written), so a suite runs the
// library's own code. Only suites need it: a process under Node loads the library as published.
const ts = require('typescript');

module.exports = {
  process(source, filename) {
    const { outputText } = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, allowJs: true },
    });
    return { code: outputText };
  },
};
