import { defineConfig } from '@playwright/test';

const alvo = process.argv.find((arg) => /^--project=(integracao|e2e|visual)$/.test(arg))?.split('=')[1] || 'todos';

export default defineConfig({
    testDir: './tests',
    outputDir: `test-results/${alvo}`,
    timeout: 45_000,
    workers: process.env.CI ? 2 : 3,
    forbidOnly: !!process.env.CI,
    reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${alvo}` }]],
    use: {
        baseURL: 'http://127.0.0.1:4173',
        reducedMotion: 'reduce',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
            : {})
    },
    webServer: {
        command: 'npm run dev',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: !process.env.CI,
        timeout: 15_000
    },
    projects: [
        { name: 'integracao', testMatch: '**/integration/*.spec.js' },
        { name: 'e2e', testMatch: '**/e2e/*.spec.js' },
        { name: 'visual', testMatch: '**/visual/*.spec.js' }
    ]
});
