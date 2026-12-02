import { INTERFACE } from '../config.js';

export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];

export const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const mediaFinalizacao = matchMedia(`(max-width: ${INTERFACE.breakpointBarra}px)`);
export const mediaCarrinho = matchMedia(`(max-width: ${INTERFACE.breakpointGaveta}px)`);
export const comportamentoRolagem = () => (reduz ? 'auto' : 'smooth');
export const valorCampo = (s) => $(s)?.value.trim() || '';
export function definirTexto(s, texto) {
    const el = $(s);
    if (el && el.textContent !== String(texto)) el.textContent = texto;
}

export function definirOculto(s, oculto) {
    const el = $(s);
    if (el && el.hidden !== oculto) el.hidden = oculto;
}
export const icone = (nome) => `<svg class="ic" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
