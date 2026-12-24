import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/target/**',
      'packages/data/.cache/**',
      'packages/data/snapshot/**',
      'apps/app/dev-dist/**',
      'e2e/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports' },
      ],
    },
  },
  {
    files: ['packages/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react/*', 'react-dom', 'react-dom/*'], message: 'Pure Engine Rule: no React in @wf-builder/engine.' },
            { group: ['@tauri-apps/*'], message: 'Pure Engine Rule: no Tauri imports in @wf-builder/engine.' },
            { group: ['dexie', 'dexie/*'], message: 'Pure Engine Rule: no Dexie/IndexedDB in @wf-builder/engine.' },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'Pure Engine Rule: no DOM window in @wf-builder/engine.' },
        { name: 'document', message: 'Pure Engine Rule: no DOM document in @wf-builder/engine.' },
      ],
    },
  },
);
