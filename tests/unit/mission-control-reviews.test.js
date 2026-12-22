import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewSummary } from '../../backend/app/web/js/dashboard-reviews.js';

test('avaliações vazias mantêm as dez faixas zeradas e satisfação indisponível', () => {
    const summary = reviewSummary(0, {});
    assert.equal(Object.keys(summary.counts).length, 10);
    assert.ok(Object.values(summary.counts).every((count) => count === 0));
    assert.deepEqual([summary.positive, summary.neutral, summary.negative, summary.satisfaction], [0, 0, 0, null]);
});

test('avaliações mantêm precisão de meia estrela e critérios de satisfação', () => {
    const summary = reviewSummary(10, { 0.5: 1, 2.5: 1, 3: 2, 3.5: 1, 4: 2, 4.5: 2, 5: 1 });
    assert.deepEqual([summary.positive, summary.neutral, summary.negative, summary.satisfaction], [5, 3, 2, 50]);
    assert.equal(summary.counts[4.5], 2);
    assert.equal(summary.counts[1.5], 0);
});
