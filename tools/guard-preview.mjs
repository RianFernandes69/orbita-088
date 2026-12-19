import { readFileSync } from 'node:fs';
import { domainToASCII, pathToFileURL } from 'node:url';

function canonicalAlias(alias) {
    if (typeof alias !== 'string' || !alias || /[\s/:@?#%\\]/u.test(alias)) {
        throw new Error('Alias deve ser um nome de domínio válido.');
    }
    const hostname = domainToASCII(alias).toLowerCase().replace(/\.$/, '');
    const labels = hostname.split('.');
    if (
        hostname.length > 253 ||
        labels.length < 2 ||
        labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    ) {
        throw new Error('Alias deve ser um nome de domínio válido.');
    }
    return hostname;
}

function aliasSet(aliases) {
    if (!Array.isArray(aliases)) throw new Error('Coleção de aliases inválida.');
    return new Set(aliases.map(canonicalAlias));
}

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
    const protectedAliases = aliasSet(approved.aliases === undefined ? [] : approved.aliases);
    protectedAliases.add(canonicalAlias(approved.alias));
    const candidateAliases = aliasSet(candidate.aliases);
    if ([...candidateAliases].some((alias) => protectedAliases.has(alias)) || candidate.githubDeployment !== false) {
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
