import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'out/**', '.npm-cache/**', '.electron-cache/**'] },
  ...tseslint.configs.recommended,
  { rules: { 'no-debugger': 'error' } },
);
