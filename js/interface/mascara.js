import { $ } from './dom.js';
import { aviso } from './feedback.js';
import { calcularEdicaoDinheiro, extrairCentavosDinheiro, formatarCentavosDigitados } from '../monetario.js';

export function criarMascaraDinheiro(aoAlterar) {
    function editarMascaraDinheiro(campo, insercao, tipo) {
        const edicao = calcularEdicaoDinheiro(campo.value, campo.selectionStart, campo.selectionEnd, insercao, tipo);
        if (!edicao) return false;
        campo.value = edicao.valor;
        campo.setSelectionRange(edicao.cursor, edicao.cursor);
        return true;
    }

    let textoTrocoAceito = '';

    function limparValorTroco() {
        textoTrocoAceito = '';
        const campo = $('#valor-troco');
        if (campo) campo.value = '';
    }

    function iniciarMascaraDinheiro(campo) {
        let selecaoNativa;

        const atualizar = () => {
            textoTrocoAceito = campo.value;
            aoAlterar();
        };

        campo.addEventListener('beforeinput', (e) => {
            selecaoNativa = [campo.selectionStart, campo.selectionEnd];
            if (!e.cancelable || e.isComposing) return;

            const digitando = /^\d+$/.test(e.data || '');
            const apagando = ['deleteContentBackward', 'deleteContentForward', 'deleteByCut'].includes(e.inputType);
            if (e.inputType.startsWith('insert') && e.data !== null && !digitando) {
                selecaoNativa = undefined;
                e.preventDefault();
                return;
            }

            if ((digitando || apagando) && editarMascaraDinheiro(campo, digitando ? e.data : '', e.inputType)) {
                selecaoNativa = undefined;
                e.preventDefault();
                atualizar();
            }
        });

        campo.addEventListener('paste', (e) => {
            if (!e.clipboardData) return;
            e.preventDefault();

            const texto = e.clipboardData.getData('text').trim();
            if (!texto) return;
            const numerico = /^\d+$/.test(texto);
            const digitos = numerico ? texto : extrairCentavosDinheiro(texto);
            if (digitos === null) {
                aviso('Cole um valor válido em dinheiro.');
                return;
            }

            if (!numerico || !editarMascaraDinheiro(campo, digitos, 'insertFromPaste')) {
                campo.value = formatarCentavosDigitados(digitos);
            }
            atualizar();
        });

        const validarEdicaoNativa = (e) => {
            const anterior = textoTrocoAceito;
            const atual = campo.value;
            const selecao = selecaoNativa;
            selecaoNativa = undefined;
            if (atual === anterior) return;

            // Compara antes e depois quando o navegador não permite cancelar a edição.
            let inicio = 0;
            while (inicio < anterior.length && inicio < atual.length && anterior[inicio] === atual[inicio]) inicio++;

            let fimAntes = anterior.length;
            let fimDepois = atual.length;
            while (fimAntes > inicio && fimDepois > inicio && anterior[fimAntes - 1] === atual[fimDepois - 1]) {
                fimAntes--;
                fimDepois--;
            }

            const insercao = atual.slice(inicio, fimDepois);
            campo.value = anterior;
            if (/^\d*$/.test(insercao) && (e.data == null || /^\d+$/.test(e.data))) {
                const tipo = e.inputType || (insercao ? 'insertText' : 'deleteContentBackward');
                const apagarComCursor =
                    !insercao &&
                    selecao &&
                    selecao[0] === selecao[1] &&
                    ['deleteContentBackward', 'deleteContentForward'].includes(tipo);
                campo.setSelectionRange(...(apagarComCursor ? selecao : [inicio, fimAntes]));
                editarMascaraDinheiro(campo, insercao, tipo);
            } else {
                campo.setSelectionRange(...(selecao || [inicio, inicio]));
            }
            atualizar();
        };

        campo.addEventListener('input', validarEdicaoNativa);
        campo.addEventListener('compositionend', validarEdicaoNativa);
    }

    return { iniciarMascaraDinheiro, limparValorTroco };
}
