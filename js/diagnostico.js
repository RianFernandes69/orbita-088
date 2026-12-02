export const diagnosticosEmitidos = new Set();

export function registrarFalha(codigo) {
    if (diagnosticosEmitidos.has(codigo)) return;
    diagnosticosEmitidos.add(codigo);
    console.warn(`Órbita 088: ${codigo}`);
}
