import globals from 'globals';

export default [
    {
        files: ['js/**/*.js'],
        languageOptions: { globals: globals.browser },
        rules: { 'no-undef': 'error', 'no-unused-vars': 'error', 'no-unreachable': 'error' }
    },
    {
        files: ['tools/*.mjs', 'tests/**/*.js', '*.config.js'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } },
        rules: { 'no-undef': 'error', 'no-unused-vars': 'error', 'no-unreachable': 'error' }
    }
];
