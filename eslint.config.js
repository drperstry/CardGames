// https://docs.expo.dev/guides/using-eslint/
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['dist/*', 'coverage/*', '.expo/*', 'node_modules/*', 'store-assets/.raw/*']),
  expoConfig,
  {
    // Node-side files: relay server, build/store scripts, configs, tests.
    files: ['server/**/*.js', 'scripts/**/*.js', 'assets/brand/*.js', '*.config.js', '**/__tests__/**'],
    languageOptions: {
      globals: { require: 'readonly', module: 'writable', process: 'readonly', __dirname: 'readonly', console: 'readonly', Buffer: 'readonly' },
    },
  },
]);
