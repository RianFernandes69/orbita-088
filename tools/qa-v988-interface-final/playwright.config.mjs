import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:8766';
export default defineConfig({
    testDir: '.',
    testMatch: 'interface.spec.mjs',
    outputDir: '../../test-results/v988-interface-final',
    workers: 2,
    reporter: 'list',
    use: {
        baseURL: origin,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
        trace: 'retain-on-failure',
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
            : {})
    },
    webServer: {
        command: 'node preview.mjs',
        cwd: fileURLToPath(new URL('.', import.meta.url)),
        url: origin + '/mission-control/dashboard',
        reuseExistingServer: false
    }
});
