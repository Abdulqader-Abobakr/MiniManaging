/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    '^expo-sqlite$': '<rootDir>/__tests__/mocks/expoNativeMock.ts',
    '^expo-secure-store$': '<rootDir>/__tests__/mocks/expoNativeMock.ts',
    '^expo-local-authentication$': '<rootDir>/__tests__/mocks/expoNativeMock.ts',
    '^expo-crypto$': '<rootDir>/__tests__/mocks/expoNativeMock.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          target: 'es2022',
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
          types: ['jest', 'node'],
        },
      },
    ],
  },
};
