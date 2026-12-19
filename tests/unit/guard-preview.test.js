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

test('preflight rejeita aliases equivalentes e metadados malformados', () => {
    for (const aliases of [
        ['APPROVED.EXAMPLE.TEST'],
        ['approved.example.test.'],
        [{ alias: 'approved.example.test' }],
        ['https://isolated.example.test'],
        ['isolated..example.test'],
        [' isolated.example.test'],
        ['isolated.example.test:443'],
        ['%69solated.example.test']
    ]) {
        assert.throws(() => requireIsolatedPreview({ ...evidence, candidate: { ...evidence.candidate, aliases } }));
    }
    assert.throws(() =>
        requireIsolatedPreview({
            ...evidence,
            approved: { ...evidence.approved, aliases: ['other.example.test'] },
            candidate: { ...evidence.candidate, aliases: ['OTHER.EXAMPLE.TEST.'] }
        })
    );
    assert.throws(() => requireIsolatedPreview({ ...evidence, approved: { ...evidence.approved, aliases: 'bad' } }));
    assert.doesNotThrow(() =>
        requireIsolatedPreview({
            ...evidence,
            approved: { ...evidence.approved, aliases: ['other.example.test'] },
            candidate: { ...evidence.candidate, aliases: ['isolated.example.test'] }
        })
    );
});
