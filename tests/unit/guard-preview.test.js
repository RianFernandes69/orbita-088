import assert from 'node:assert/strict';
import test from 'node:test';
import { requireIsolatedPreview } from '../../tools/guard-preview.mjs';

const evidence = {
    approved: { projectId: 'approved-project', deploymentId: 'approved-deployment', alias: 'approved.example.test' },
    actualApprovedDeploymentId: 'approved-deployment',
    candidate: {
        projectId: 'isolated-project',
        gitLinked: false,
        protected: true,
        target: 'preview',
        aliases: [],
        githubDeployment: false
    }
};

test('preflight de Preview rejeita projeto, alias ou associação Git compartilhados', () => {
    assert.doesNotThrow(() => requireIsolatedPreview(evidence));
    for (const candidate of [
        { projectId: 'approved-project' },
        { gitLinked: true },
        { protected: false },
        { target: 'production' },
        { aliases: ['approved.example.test'] },
        { githubDeployment: true }
    ]) {
        assert.throws(() =>
            requireIsolatedPreview({ ...evidence, candidate: { ...evidence.candidate, ...candidate } })
        );
    }
    assert.throws(() => requireIsolatedPreview({ ...evidence, actualApprovedDeploymentId: 'other-deployment' }));
});
