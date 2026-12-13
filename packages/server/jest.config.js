module.exports = {
  roots: ['<rootDir>/test'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    // `jose` is published as an ES module only, and a suite's modules are CommonJS: its files are
    // compiled to CommonJS on their way into a suite (test/esModule.transform.js says how).
    '/node_modules/jose/.+\\.js$': '<rootDir>/test/esModule.transform.js',
  },
  transformIgnorePatterns: ['/node_modules/(?!jose/)'],
  testRegex: '(/__tests__/.*|(\\.|/)(test|spec))\\.tsx?$',
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  // LINKED WORKSPACES ONLY: one reflection copy per process — the globalThis-adopting singleton
  // (reflection >=1.2.0) must never adopt an instance minted by an older copy reached through
  // a symlinked workspace. CI's npm dedupe makes this a no-op there.
  moduleNameMapper: {
    '^@proteinjs/([^/]+)$': '<rootDir>/node_modules/@proteinjs/$1',
    '^@proteinjs/([^/]+)/test$': '<rootDir>/node_modules/@proteinjs/$1/test',
  },
  testEnvironment: 'node',
  testTimeout: 60000,
  setupFiles: ['./test/setup'],
  globalSetup: './test/emulatorLock.globalSetup.js',
  globalTeardown: './test/emulatorLock.globalTeardown.js',
};
