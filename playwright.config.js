import { defineConfig } from '@playwright/test';

// CONFIGURAÇÕES

const porta = process.env.PORT || 4173;
const baseURL = `http://127.0.0.1:${porta}`;
const alvo = process.argv.find((arg) => /^--project=(integracao|e2e|visual)$/.test(arg))?.split('=')[1] || 'todos';

export default defineConfig({
    testDir: './tests',
    outputDir: `test-results/${alvo}`,
    timeout: 45_000,
    workers: process.env.CI ? 2 : 3,
    forbidOnly: !!process.env.CI,
    reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${alvo}` }]],
    use: {
        baseURL,
        reducedMotion: 'reduce',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
            : {})
    },
    webServer: {
        command: 'npm run dev',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 15_000
    },
    projects: [
        { name: 'integracao', testMatch: '**/integration/*.spec.js' },
        { name: 'e2e', testMatch: '**/e2e/*.spec.js' },
        { name: 'visual', testMatch: '**/visual/*.spec.js' }
    ]
});
