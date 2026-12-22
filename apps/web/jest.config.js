const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

const customJestConfig = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@whats-for-dinner/utils$': '<rootDir>/../../packages/utils/src/index.ts',
    '^@whats-for-dinner/server$': '<rootDir>/../../packages/server/src/index.ts',
    '^@whats-for-dinner/ui$': '<rootDir>/../../packages/ui/src/index.ts',
  },
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.stories.{js,jsx,ts,tsx}',
    '!src/**/__tests__/**',
    '!src/**/__mocks__/**',
  ],
  coverageThreshold: {
    // Coverage baseline is low for this legacy codebase (~19% statements today).
    // Keep a floor and raise it as coverage improves; do not treat 80% as a target.
    global: {
      branches: 17,
      functions: 16,
      lines: 18,
      statements: 18,
    },
  },
  testMatch: [
    '**/__tests__/**/*.{js,jsx,ts,tsx}',
    '**/*.{spec,test}.{js,jsx,ts,tsx}',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/tests/',
  ],
  transformIgnorePatterns: [
    '/node_modules/',
    '^.+\\.module\\.(css|sass|scss)$',
  ],
};

module.exports = createJestConfig(customJestConfig);
