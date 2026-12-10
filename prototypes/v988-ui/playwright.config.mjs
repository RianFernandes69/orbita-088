import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:8765';
const root = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
    testDir: './tests',
    outputDir: '../../test-results/v988-interface',
    reporter: 'list',
    timeout: 45_000,
    workers: 2,
    use: {
        baseURL: origin,
        colorScheme: 'dark',
        trace: 'retain-on-failure',
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
            : {})
    },
    webServer: {
        command: 'python3 -m http.server 8765 --bind 127.0.0.1',
        cwd: root,
        url: origin + '/prototypes/v988-ui/',
        reuseExistingServer: false,
        stdout: 'ignore',
        stderr: 'ignore'
    }
});
