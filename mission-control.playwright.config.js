import { defineConfig } from '@playwright/test';

const origin = new URL(process.env.MC_TEST_ORIGIN || 'http://127.0.0.1:8000');
if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1') {
    throw new Error('Execute os testes do Mission Control em uma instância local descartável.');
}

export default defineConfig({
    testDir: './backend/tests/browser',
    outputDir: 'test-results/mission-control',
    workers: 1,
    timeout: 30_000,
    reporter: 'list',
    use: {
        baseURL: origin.origin,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
            : {})
    }
});
