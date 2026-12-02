export const esc = (texto) =>
    String(texto ?? '').replace(
        /[&<>"']/g,
        (c) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[c]
    );
export const normalizarBusca = (texto) =>
    String(texto || '')
        .toLocaleLowerCase('pt-BR')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

export const normalizarCampo = (valor) =>
    String(valor || '')
        .normalize('NFC')
        .trim()
        .replace(/ {2,}/g, ' ');
export const possuiChave = (obj, chave) => Object.prototype.hasOwnProperty.call(obj, chave);
