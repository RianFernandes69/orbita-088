import { BANCO_CARRINHO, CHAVE_CARRINHO, CHAVE_RECUPERACAO } from '../config.js';
import { normalizarRegistros, serializarCarrinho } from './registros.js';
import { registrarFalha } from '../diagnostico.js';

/** Sincroniza uma sessão e serializa as alterações no armazenamento da mesma origem. */
export function criarPersistencia({ estado, aoAlterar, avisarArmazenamento, aviso }) {
    let ultimoCarrinhoLido;
    let carrinhoEmMemoria = false;
    let revisaoCarrinho = 0;
    let filaCarrinho = Promise.resolve();
    let acoesPendentes = 0;
    let bancoCarrinho;

    /* LEITURA E GRAVAÇÃO */

    function usarCarrinhoEmMemoria(codigo) {
        registrarFalha(codigo);
        carrinhoEmMemoria = true;
        avisarArmazenamento('Carrinho disponível nesta aba. As alterações poderão ser perdidas ao atualizar a página.');
    }

    function lerCarrinhoSalvo() {
        try {
            return localStorage.getItem(CHAVE_CARRINHO);
        } catch {
            usarCarrinhoEmMemoria('leitura-armazenamento');
            return undefined;
        }
    }

    function restaurarCarrinho(bruto) {
        if (carrinhoEmMemoria || bruto === undefined) return false;

        if (bruto === ultimoCarrinhoLido) return false;

        let dados;
        try {
            dados = bruto === null ? { itens: [] } : JSON.parse(bruto);
        } catch {
            dados = null;
        }

        const revisao = Number.isSafeInteger(dados?.revisao) && dados.revisao >= 0 ? dados.revisao : 0;
        if (Array.isArray(dados?.itens) && revisao < revisaoCarrinho) return false;

        ultimoCarrinhoLido = bruto;
        if (!Array.isArray(dados?.itens)) {
            registrarFalha('carrinho-ilegivel');
            avisarArmazenamento('O carrinho salvo está ilegível. As escolhas disponíveis serão recuperadas.');
            return false;
        }

        revisaoCarrinho = revisao;
        const { itens, proximoId, houveAjustes, catalogoMudou, exigeNovaEscolha } = normalizarRegistros(dados);
        estado.itens.clear();
        for (const [id, item] of itens) estado.itens.set(id, item);
        estado.proximoId = proximoId;

        if (catalogoMudou) {
            avisarArmazenamento(
                exigeNovaEscolha
                    ? 'O cardápio mudou. Confira os valores atualizados e adicione novamente os itens indisponíveis ou com opções.'
                    : 'O cardápio mudou. Os valores do carrinho foram atualizados. Confira o total antes de finalizar.'
            );
        } else if (houveAjustes) {
            registrarFalha('registros-carrinho-incompativeis');
            avisarArmazenamento('Algumas escolhas salvas precisam de revisão. Os itens válidos foram recuperados.');
        }
        return true;
    }

    function salvarCarrinho() {
        if (carrinhoEmMemoria) return;
        try {
            const bruto = serializarCarrinho(estado, revisaoCarrinho + 1);
            localStorage.setItem(CHAVE_CARRINHO, bruto);
            ultimoCarrinhoLido = bruto;
            revisaoCarrinho++;
            return bruto;
        } catch {
            usarCarrinhoEmMemoria('gravacao-armazenamento');
        }
    }

    /* TRANSAÇÕES NO INDEXEDDB */

    function abrirBancoCarrinho() {
        bancoCarrinho ??= new Promise((resolve, reject) => {
            const pedido = indexedDB.open(CHAVE_CARRINHO, BANCO_CARRINHO.versao);
            pedido.onupgradeneeded = () => pedido.result.createObjectStore(BANCO_CARRINHO.colecao);
            pedido.onsuccess = () => resolve(pedido.result);
            pedido.onerror = () => reject(pedido.error);
            pedido.onblocked = () => reject(new Error('Armazenamento do carrinho bloqueado.'));
        });
        return bancoCarrinho;
    }

    // A leitura e a gravação da revisão acontecem na mesma transação, inclusive entre abas.
    async function transacaoCarrinho(executar) {
        const banco = await abrirBancoCarrinho();
        return new Promise((resolve, reject) => {
            const transacao = banco.transaction(BANCO_CARRINHO.colecao, 'readwrite');
            const colecao = transacao.objectStore(BANCO_CARRINHO.colecao);
            const leitura = colecao.get(CHAVE_CARRINHO);
            leitura.onsuccess = () => {
                const local = lerCarrinhoSalvo();
                try {
                    if (carrinhoEmMemoria) {
                        executar?.();
                        return;
                    }

                    const precisaRenderizar = restaurarCarrinho(local);
                    const bancoAtualizado = restaurarCarrinho(leitura.result);
                    if (precisaRenderizar || bancoAtualizado) aoAlterar();

                    const canonico = serializarCarrinho(estado, revisaoCarrinho);
                    const dadosExistentes = local !== null || leitura.result !== undefined;
                    const precisaNormalizar = dadosExistentes && (local !== canonico || leitura.result !== canonico);
                    if ((executar && executar() !== false) || precisaNormalizar) {
                        const salvo = salvarCarrinho();
                        if (salvo) colecao.put(salvo, CHAVE_CARRINHO);
                    }

                    // Versões antigas guardavam cópias brutas, inclusive de registros incompatíveis.
                    localStorage.removeItem(CHAVE_RECUPERACAO);
                } catch (erro) {
                    reject(erro);
                    transacao.abort();
                }
            };
            transacao.oncomplete = resolve;
            transacao.onabort = () => reject(transacao.error);
        });
    }

    function alterarCarrinho(operacao) {
        acoesPendentes++;
        filaCarrinho = filaCarrinho
            .then(async () => {
                if (carrinhoEmMemoria) {
                    operacao();
                    return;
                }

                let executou = false;
                try {
                    await transacaoCarrinho(() => {
                        executou = true;
                        return operacao();
                    });
                } catch {
                    usarCarrinhoEmMemoria('transacao-carrinho');
                    if (!executou) operacao();
                }
            })
            .catch(() => {
                registrarFalha('alteracao-carrinho');
                aoAlterar();
                aviso('Não foi possível aplicar a alteração do carrinho. Tente novamente.');
            })
            .finally(() => acoesPendentes--);
        return filaCarrinho;
    }

    /* SINCRONIZAÇÃO ENTRE ABAS */

    function sincronizarCarrinho(bruto) {
        if (restaurarCarrinho(bruto)) aoAlterar();
    }

    function iniciar() {
        restaurarCarrinho(lerCarrinhoSalvo());
        if (!carrinhoEmMemoria) {
            acoesPendentes++;
            filaCarrinho = transacaoCarrinho()
                .catch(() => usarCarrinhoEmMemoria('abertura-carrinho'))
                .finally(() => acoesPendentes--);
        }
        window.addEventListener('storage', (e) => {
            if (!carrinhoEmMemoria && e.key === CHAVE_CARRINHO) sincronizarCarrinho(e.newValue);
        });
    }

    return {
        iniciar,
        alterarCarrinho,
        sincronizarCarrinho,
        lerCarrinhoSalvo,
        get ocupado() {
            return acoesPendentes > 0;
        }
    };
}
