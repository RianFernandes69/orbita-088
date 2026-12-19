import { CIDADES_ATENDIDAS, FORMAS_PAGAMENTO, WHATSAPP } from './config.js';
import { aceitaObservacao, adicionaisSelecionados, nomeProdutoCompleto, produtoDoItem, variante } from './catalogo.js';
import {
    chavePersonalizacao,
    gruposCarrinho,
    precoUnidade,
    quantidadeGrupo,
    resumoCarrinho,
    subtotalGrupo
} from './carrinho.js';
import { erroFormaPagamento, errosPedido } from './regras.js';
import { formatarMoeda } from './monetario.js';
import { possuiChave } from './util.js';

/* MENSAGEM DO PEDIDO */

// A mensagem recebe somente o retrato validado da sessão.
function mensagemPagamento(d) {
    const linhas = ['*FORMA DE PAGAMENTO*', '', `Pagamento: ${FORMAS_PAGAMENTO[d.forma]}`];

    if (d.forma === 'pix') {
        linhas.push('Dados do Pix a informar pelo WhatsApp.');
    } else if (['credito', 'debito'].includes(d.forma)) {
        linhas.push('Pagamento no recebimento ou retirada.');
    } else if (d.forma === 'dinheiro') {
        if (d.precisaTroco === 'nao') {
            linhas.push('Precisa de troco: Não');

            if (!d.financeiro.taxaConhecida) linhas.push('Valor exato sujeito à confirmação do total.');
        } else {
            linhas.push(
                'Precisa de troco: Sim',
                `Valor entregue: ${formatarMoeda(d.valor / 100)}`,
                d.troco !== null
                    ? `Troco estimado: ${formatarMoeda(d.troco / 100)}`
                    : 'Troco sujeito à confirmação do valor final.'
            );
        }
    }

    return linhas;
}
// Somente instruções de preparo reconhecidas podem sair na URL.
function observacaoComercial(texto) {
    return texto
        .split(/[,;\n]+/)
        .every((parte) =>
            /^(?:(?:sem|com|pouco|extra de) (?:cebola|tomate|alface|queijo|bacon|molho|maionese|pimenta|picles|ketchup|mostarda|gelo|açúcar|sal)|ao ponto|bem passad[oa]|mal passad[oa]|molho à parte)$/iu.test(
                parte.trim()
            )
        );
}

export function mensagemPedido(carrinho, d, pagamento, { paraLink = false } = {}) {
    const { subtotalCentavos, qtd, pendente, invalido } = resumoCarrinho(carrinho);

    if (!qtd || pendente || invalido || errosPedido(d).length || erroFormaPagamento(pagamento)) return null;

    const sep = '━━━━━━━━━━━━━━━━';

    const msg = [
        '*ÓRBITA 088 | HAMBURGUERIA*',
        '*NOVO PEDIDO*',
        '',
        sep,
        '',
        paraLink ? '*ATENDIMENTO*' : '*DADOS DO CLIENTE*',
        '',
        ...(!paraLink ? [`Nome: ${d.nome}`] : []),
        `Modalidade: ${d.modalidade === 'entrega' ? 'Entrega' : 'Retirada'}`
    ];

    if (paraLink) {
        msg.push('Nome e demais dados de atendimento serão informados na conversa.');
    } else if (d.modalidade === 'entrega') {
        if (!possuiChave(CIDADES_ATENDIDAS, d.cidade)) return null;

        msg.push(
            `Cidade: ${CIDADES_ATENDIDAS[d.cidade]}`,
            `Rua: ${d.rua}`,
            `Número: ${d.numero}`,
            `Bairro: ${d.bairro}`
        );

        if (d.referencia) msg.push(`Referência: ${d.referencia}`);
    } else {
        msg.push('Retirada no estabelecimento.');
    }

    msg.push('', sep, '', '*ITENS DO PEDIDO*', '');

    let indice = 0,
        possuiObservacoes = false;

    for (const registros of gruposCarrinho(carrinho).values()) {
        const item = registros[0][1];
        const p = produtoDoItem(item);
        const escolha = variante(p, item);
        if (!p || !escolha) return null;

        msg.push(`*${++indice}. ${nomeProdutoCompleto(p)}*`, `Quantidade: ${quantidadeGrupo(registros)}x`);

        if (item.publicado?.label) msg.push('Opções: ' + item.publicado.label);
        if (p.agrupado) {
            if (escolha.grupo) msg.push(`${p.rotulo || 'Marca / sabor'}: ${escolha.grupo}`);
            if (escolha.volume) msg.push(`Tamanho / volume: ${escolha.volume}`);
        } else if (p.opcoes) {
            msg.push(`${p.rotulo || 'Opção'}: ${escolha.opcao || escolha.nome}`);
        }

        const porPersonalizacao = new Map();
        registros.forEach(([, unidade], i) => {
            const chave = chavePersonalizacao(unidade);
            if (!porPersonalizacao.has(chave)) porPersonalizacao.set(chave, { unidade, numeros: [] });
            porPersonalizacao.get(chave).numeros.push(i + 1);
        });

        for (const { unidade, numeros } of porPersonalizacao.values()) {
            if (registros.length > 1 && aceitaObservacao(p)) {
                const rotulo = numeros.length === 1 ? 'Unidade' : 'Unidades';
                msg.push(
                    `${rotulo} ${numeros.join(', ')} — ${formatarMoeda(precoUnidade(p, unidade, escolha) / 100)} por unidade`
                );
            }

            const adicionais = adicionaisSelecionados(p, unidade.adicionais, unidade);
            for (const adicional of adicionais) {
                msg.push(`+ ${adicional.nome}: ${formatarMoeda(adicional.preco)} por unidade`);
            }
            if (aceitaObservacao(p) && unidade.observacao.trim()) {
                const texto = unidade.observacao.trim();
                const observacao = texto.replace(/\r\n|[\r\n\u0085\u2028\u2029]/g, '\n');
                msg.push(
                    paraLink && !observacaoComercial(observacao)
                        ? 'Observação: a informar na conversa.'
                        : `Observação: ${observacao.replaceAll('\n', '\n> ')}`
                );
                possuiObservacoes = true;
            } else if (porPersonalizacao.size > 1 && !adicionais.length) {
                msg.push('Sem personalizações');
            }
        }

        if (!aceitaObservacao(p) && quantidadeGrupo(registros) > 1) {
            msg.push(`Valor unitário: ${formatarMoeda(precoUnidade(p, item, escolha) / 100)}`);
        }
        msg.push(`Subtotal: ${subtotalGrupo(p, registros, escolha)}`, '');
    }

    msg.push(
        sep,
        '',
        '*RESUMO DO PEDIDO*',
        '',
        `Quantidade de itens: ${qtd}`,
        `Subtotal dos produtos: ${formatarMoeda(subtotalCentavos / 100)}`
    );

    if (d.modalidade === 'retirada') {
        msg.push('Taxa de entrega: Grátis', '', `*TOTAL DO PEDIDO: ${formatarMoeda(subtotalCentavos / 100)}*`);
    } else if (d.taxa === null) {
        msg.push(
            'Taxa de entrega: A consultar',
            '',
            `*TOTAL SEM ENTREGA: ${formatarMoeda(subtotalCentavos / 100)}*`,
            '_Taxa de entrega pendente de confirmação._'
        );
    } else {
        if (typeof d.taxa !== 'number') return null;

        msg.push(
            `Taxa estimada de entrega: ${formatarMoeda(d.taxa)}`,
            '',
            `*TOTAL ESTIMADO: ${formatarMoeda(pagamento.financeiro.totalCentavos / 100)}*`,
            '_Taxa de entrega sujeita à confirmação._'
        );
    }

    msg.push('');

    if (possuiObservacoes) msg.push('_Adicionais que alterem o valor estão sujeitos à confirmação._', '');

    msg.push(sep, '', ...mensagemPagamento(pagamento), '', sep, '', 'Obrigado por escolher a Órbita 088!');

    return msg.join('\n');
}

/* DESTINO DO PEDIDO */

export const whatsappConfigurado = () =>
    typeof WHATSAPP === 'string' && /^55[1-9][0-9]{9,10}$/.test(WHATSAPP) && WHATSAPP === WHATSAPP.trim();
export function criarUrlWhatsApp(mensagem = '') {
    if (!whatsappConfigurado() || typeof mensagem !== 'string' || !mensagem.trim()) return null;

    const url = new URL('https://wa.me/');
    url.pathname = WHATSAPP;
    url.searchParams.set('text', mensagem);
    return url.href;
}
