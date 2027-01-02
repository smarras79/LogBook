import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['build/**', 'node_modules/**', 'functions/node_modules/**', 'src/data/iataCodes.js'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      // An import must not take the name of a built-in such as Map or Set: an
      // icon imported as "Map" silently broke every "new Map()" in the file.
      'no-restricted-syntax': ['error', {
        selector: 'ImportSpecifier[local.name=/^(Map|Set|WeakMap|WeakSet|Date|Promise|Object|Array|Error|Number|String|Symbol|JSON|Math|URL|Blob|File|Image|Text|Event|Request|Response|Headers|Infinity)$/]',
        message: 'This import hides a JavaScript built-in of the same name. Import it under another name ("Map as MapIcon").',
      }],
      // so that components and React used only inside JSX count as "used"
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'react/jsx-no-undef': 'error',
      'react/jsx-key': 'warn',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}', 'src/setupTests.js', 'src/testUtils/**'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
  {
    files: ['scripts/**/*.{js,mjs}', '*.config.mjs'],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.node, ...globals.browser } },
  },
  { files: ['scripts/**/*.js'], languageOptions: { sourceType: 'commonjs' } },
  { files: ['public/**/*.js'], languageOptions: { ecmaVersion: 2020, sourceType: 'script', globals: { ...globals.browser } }, rules: { 'no-unused-vars': ['warn', { caughtErrors: 'none' }] } },
  { files: ['functions/**/*.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node } } },
];
