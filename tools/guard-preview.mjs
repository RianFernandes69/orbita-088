import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// This preflight validates evidence only. It does not deploy or change aliases.
export function requireIsolatedPreview(evidence) {
    const { approved, candidate } = evidence;
    if (!approved?.projectId || !approved?.deploymentId || !approved?.alias || !candidate?.projectId) {
        throw new Error('Identidades verificadas do deployment e alias são obrigatórias.');
    }
    if (
        candidate.projectId === approved.projectId ||
        candidate.gitLinked !== false ||
        candidate.protected !== true ||
        candidate.target !== 'preview'
    ) {
        throw new Error('O Preview precisa de projeto independente, protegido e sem associação Git.');
    }
    if (
        !Array.isArray(candidate.aliases) ||
        candidate.aliases.includes(approved.alias) ||
        candidate.githubDeployment !== false
    ) {
        throw new Error('Metadados de alias ou Git incompatíveis com a publicação isolada.');
    }
    if (evidence.actualApprovedDeploymentId !== approved.deploymentId) {
        throw new Error('O alias aprovado não corresponde ao deployment de referência.');
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    requireIsolatedPreview(JSON.parse(readFileSync(process.argv[2], 'utf8')));
    console.log('Evidências locais de isolamento aceitas.');
}
