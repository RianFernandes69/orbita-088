import { configurarPublicado, hamburguerPublicado, selecoesEditaveis } from '../catalogo-publicado.js';
import { catalogoPublicado } from '../catalogo.js';
/* IMPORTAÇÕES */

import { $, $$, definirOculto, definirTexto, icone, mediaCarrinho } from './dom.js';
import { IMAGENS_OTIMIZADAS } from '../catalogo.js';
import { LIMITE_OBSERVACAO, LIMITE_QUANTIDADE } from '../config.js';
import {
    aceitaObservacao,
    adicionaisCentavos,
    adicionaisDisponiveis,
    adicionaisSelecionados,
    exemploObservacao,
    nomeProdutoCompleto,
    porBase,
    produtoDoItem,
    variante
} from '../catalogo.js';
import { aviso, feedbackAdd, pulsar } from './feedback.js';
import {
    chaveGrupo,
    gruposCarrinho,
    personalizacoesDiferentes,
    precoUnidade,
    quantidadeGrupo,
    quantidadeValida,
    resumoCarrinho,
    subtotalGrupo
} from '../carrinho.js';
import { esc } from '../util.js';
import { formatarMoeda } from '../monetario.js';
import { imagemProduto } from './catalogo.js';

export function criarCarrinhoUI({
    estado,
    alterarCarrinho,
    atualizarResumoPedido,
    atualizarFuncionamento,
    limparDadosPedido,
    limparPedidoPreparado,
    revalidarPedidoPreparado
}) {
    const carrinho = estado.itens;

    /* 08. VARIAÇÕES DOS PRODUTOS */

    /* RENDERIZAÇÃO DOS ITENS */

    function opcoesAgrupadas(p, item, id) {
        const grupos = [...new Set(p.opcoes.map((o) => o.grupo))];
        const volumes = p.opcoes.filter((o) => o.grupo === item.grupo);

        return `
            <label class="opcao-carrinho">
                ${esc(p.rotulo || 'Marca / sabor')}
                <select data-grupo-carrinho="${id}" ${item.grupo ? '' : `aria-invalid="true" aria-describedby="opcao-pendente-${id}"`}>
                    <option value="">Selecione</option>
                    ${grupos
                        .map(
                            (g) => `
                        <option value="${esc(g)}" ${g === item.grupo ? 'selected' : ''}>
                            ${esc(g)}
                        </option>`
                        )
                        .join('')}
                </select>
            </label>
            <label class="opcao-carrinho">
                Tamanho / volume
                <select data-opcao-carrinho="${id}" ${volumes.length ? (item.opcaoId === null ? `aria-invalid="true" aria-describedby="opcao-pendente-${id}"` : '') : 'disabled'}>
                    <option value="">Selecione</option>
                    ${volumes
                        .map(
                            (o) => `
                        <option value="${o.id}" ${o.id === item.opcaoId ? 'selected' : ''}>
                            ${esc(o.volume)} — ${formatarMoeda(o.preco)}
                        </option>`
                        )
                        .join('')}
                </select>
            </label>`;
    }

    function opcoesSimples(p, item, id) {
        return `
            <label class="opcao-carrinho">
                ${esc(p.rotulo || 'Opção')}
                <select data-opcao-carrinho="${id}" ${item.opcaoId === null ? `aria-invalid="true" aria-describedby="opcao-pendente-${id}"` : ''}>
                    <option value="" disabled ${item.opcaoId === null ? 'selected' : ''}>Selecione</option>
                    ${p.opcoes
                        .map(
                            (o) => `
                        <option value="${o.id}" ${o.id === item.opcaoId ? 'selected' : ''}>
                            ${esc(o.opcao)} — ${formatarMoeda(o.preco)}
                        </option>`
                        )
                        .join('')}
                </select>
            </label>`;
    }

    function opcoesDoItem(p, item, id) {
        if (!p.opcoes) return '';
        return p.agrupado ? opcoesAgrupadas(p, item, id) : opcoesSimples(p, item, id);
    }

    function campoObservacao(p, item, id) {
        if (!aceitaObservacao(p)) return '';

        return `
            <label class="observacao-item">
                Observações (opcional)
                <textarea rows="2" maxlength="${LIMITE_OBSERVACAO}"
                          data-obs-item="${id}" aria-describedby="obs-privacidade-${id}"
                          placeholder="${esc(exemploObservacao(p))}"></textarea>
                <small id="obs-privacidade-${id}">Use apenas instruções sobre o item. Evite dados pessoais.</small>
            </label>`;
    }

    function resumoAdicionais(p, item) {
        return adicionaisSelecionados(p, item.adicionais, item)
            .map((adicional) => adicional.nome)
            .join(', ');
    }

    function dadosAdicionais(p, item) {
        const qtd = item.adicionais.length;
        return `${qtd} ${qtd === 1 ? 'selecionado' : 'selecionados'} · ${formatarMoeda(adicionaisCentavos(p, item) / 100)} por unidade`;
    }

    function opcoesAdicionais(p, item, id, expandido, numero) {
        const adicionais = adicionaisDisponiveis(p, item);
        if (!adicionais.length && !numero) return '';

        const resumo = resumoAdicionais(p, item);
        const titulo = adicionais.length ? 'Personalizar adicionais' : 'Editar observações';

        return `
            <div class="adicionais-item">
                <button type="button" class="alternar-adicionais" data-alternar-adicionais="${id}"
                        aria-expanded="${expandido}" aria-controls="adicionais-${id}">
                    ${numero ? `Unidade ${numero} — ` : ''}${titulo} <span aria-hidden="true">⌄</span>
                </button>
                <div class="painel-adicionais" id="adicionais-${id}" ${expandido ? '' : 'inert'}>
                    <div class="painel-adicionais-conteudo">
                        ${
                            adicionais.length
                                ? `<fieldset>
                            <legend>Adicionais por unidade</legend>
                            <p class="adicionais-dica" id="adicionais-dica-${id}">Deslize para ver mais adicionais</p>
                            <div class="adicionais-lista" role="group" tabindex="0" aria-label="Lista de adicionais"
                                 aria-describedby="adicionais-dica-${id}">
                                ${adicionais
                                    .map(
                                        ({ id: adicionalId, nome, preco }) => `
                                    <label class="adicional-item">
                                        <input type="checkbox" data-item-adicional="${id}" value="${adicionalId}"
                                               ${item.adicionais.includes(adicionalId) ? 'checked' : ''}>
                                        <span class="adicional-controle" aria-hidden="true"></span>
                                        <span>${esc(nome)}</span>
                                        <span class="adicional-preco">+ ${formatarMoeda(preco)}</span>
                                    </label>`
                                    )
                                    .join('')}
                            </div>
                        </fieldset>`
                                : ''
                        }
                        ${numero ? campoObservacao(p, item, id) : ''}
                        <div class="adicionais-rodape">
                            ${adicionais.length ? `<p class="adicionais-total" role="status">${dadosAdicionais(p, item)}</p>` : ''}
                            <button type="button" class="confirmar-adicionais" data-confirmar-adicionais>
                                ${adicionais.length ? 'Confirmar adicionais' : 'Confirmar observações'}
                            </button>
                        </div>
                    </div>
                </div>
                ${
                    numero
                        ? `
                    <p class="unidade-resumo">
                        <span data-resumo-unidade="${id}"></span>
                        <strong data-preco-unidade>${formatarMoeda(precoUnidade(p, item, variante(p, item)) / 100)}</strong>
                    </p>`
                        : `<p class="adicionais-resumo" ${resumo ? '' : 'hidden'}>Adicionais: <span>${esc(resumo)}</span></p>`
                }
            </div>`;
    }
    function descreverUnidade(p, item) {
        const adicionais = adicionaisSelecionados(p, item.adicionais, item)
            .map((a) => `${a.nome} (+ ${formatarMoeda(a.preco)})`)
            .join(', ');
        const observacao = item.observacao.trim();
        const resumo = adicionais || (adicionaisDisponiveis(p, item).length ? 'Sem adicionais' : '');
        if (!observacao) return resumo || 'Sem observações';

        return resumo ? `${resumo} · Obs.: ${observacao}` : `Obs.: ${observacao}`;
    }

    function renderizarItemCarrinho(registros, expandidos, unidadesAbertas) {
        const [id, item] = registros[0];
        const p = produtoDoItem(item);
        if (!p) {
            return `<li class="item" data-id="${id}">
                <p class="erro-campo">Produto indisponível. Retire-o para continuar.</p>
                <button type="button" class="remover-item" data-id="${id}">Retirar item</button>
            </li>`;
        }
        const escolha = variante(p, item);
        const nome = nomeProdutoCompleto(p);
        const quantidade = quantidadeGrupo(registros);
        const varias = aceitaObservacao(p) && registros.length > 1;
        const unidadesExpandidas = registros.some(([chave]) => unidadesAbertas.has(chave) || expandidos.has(chave));

        return `
            <li class="item" data-id="${id}" data-grupo-item="${esc(chaveGrupo(item))}">
                <img src="${esc(IMAGENS_OTIMIZADAS[imagemProduto(p)]?.[0][0] || imagemProduto(p))}"
                     alt="" width="72" height="72" loading="lazy" decoding="async">
                <div class="item-info">
                    <b>${esc(nome)}</b>
                    ${item.publicado ? (item.publicado.label ? '<small>' + esc(item.publicado.label) + '</small>' : '') : opcoesDoItem(p, item, id)}
                    ${varias ? '' : campoObservacao(p, item, id)}
                    <small>Quantidade: ${quantidade}</small>
                    <span id="opcao-pendente-${id}" class="vl ${escolha ? '' : 'pendente'}">${subtotalGrupo(p, registros, escolha)}</span>
                </div>
                <div class="ctl">
                    <button type="button" data-menos="${id}"
                            aria-label="Diminuir ${esc(nome)}">−</button>
                    <button type="button" data-mais="${id}" aria-label="Aumentar ${esc(nome)}"
                            ${quantidade >= LIMITE_QUANTIDADE ? 'disabled' : ''}>+</button>
                    <button type="button" class="remover-item" data-id="${id}"
                            aria-label="Remover ${esc(nome)}">${icone('trash')}</button>
                </div>
                ${
                    varias
                        ? `
                    <div class="unidades-item">
                        <button type="button" class="alternar-adicionais" data-personalizar-unidades="${id}"
                                aria-expanded="${unidadesExpandidas}" aria-controls="unidades-${id}">
                            Personalizar unidades <span aria-hidden="true">⌄</span>
                        </button>
                        <div class="painel-adicionais" id="unidades-${id}" ${unidadesExpandidas ? '' : 'inert'}>
                            <div class="painel-adicionais-conteudo unidades-lista">
                                ${registros.map(([chave, unidade], i) => opcoesAdicionais(p, unidade, chave, expandidos.has(chave), i + 1)).join('')}
                            </div>
                        </div>
                    </div>
                    ${seletorRemocao(registros)}`
                        : opcoesAdicionais(p, item, id, expandidos.has(id))
                }
            </li>`;
    }

    function seletorRemocao(registros) {
        const id = registros[0][0];
        return `
            <div class="remocao-unidade" hidden>
                <label class="opcao-carrinho">
                    Qual unidade deseja remover?
                    <select data-escolher-remocao="${id}">
                        ${registros.map(([chave]) => `<option value="${chave}"></option>`).join('')}
                    </select>
                </label>
                <button type="button" class="confirmar-adicionais" data-remover-unidade disabled>Remover unidade</button>
                <button type="button" class="confirmar-adicionais" data-cancelar-remocao>Cancelar</button>
            </div>`;
    }

    function atualizarCarrinho() {
        const { qtd } = resumoCarrinho(carrinho),
            lista = $('#itens');

        if (lista) {
            const expandidos = new Set(
                [...lista.querySelectorAll('[data-alternar-adicionais][aria-expanded="true"]')].map((botao) =>
                    Number(botao.dataset.alternarAdicionais)
                )
            );
            const unidadesAbertas = new Set(
                [
                    ...lista.querySelectorAll(
                        '.unidades-item > .painel-adicionais:not([inert]) [data-alternar-adicionais]'
                    )
                ].map((botao) => Number(botao.dataset.alternarAdicionais))
            );
            const ativo = document.activeElement;
            const linha = ativo?.closest('#itens li.item');
            lista.innerHTML = [...gruposCarrinho(carrinho).values()]
                .map((registros) => renderizarItemCarrinho(registros, expandidos, unidadesAbertas))
                .join('');
            for (const campo of lista.querySelectorAll('[data-obs-item]')) {
                campo.value = carrinho.get(Number(campo.dataset.obsItem)).observacao;
            }
            for (const resumo of lista.querySelectorAll('[data-resumo-unidade]')) {
                const item = carrinho.get(Number(resumo.dataset.resumoUnidade));
                resumo.textContent = descreverUnidade(produtoDoItem(item), item);
            }

            if (linha) {
                const registro = carrinho.get(Number(linha.dataset.id));
                const chave = registro ? chaveGrupo(registro) : linha.dataset.grupoItem;
                const novaLinha = lista.querySelector(`li[data-grupo-item="${CSS.escape(chave)}"]`);
                const controle =
                    novaLinha &&
                    [...novaLinha.querySelectorAll('button, select, textarea, input')].find(
                        (el) =>
                            !el.disabled &&
                            !el.closest('[hidden], [inert]') &&
                            el.className === ativo.className &&
                            JSON.stringify(el.dataset) === JSON.stringify(ativo.dataset) &&
                            (el.type !== 'checkbox' || el.value === ativo.value)
                    );
                (
                    controle ||
                    novaLinha?.querySelector('[data-menos]') ||
                    lista.querySelector('[data-menos]') ||
                    (mediaCarrinho.matches ? $('#fechar-carrinho') : $('#abrir-carrinho'))
                )?.focus({ preventScroll: true });
            }
        }

        definirOculto('#confirmacao-atendimento', !qtd);
        definirOculto('#aviso-privacidade-pedido', !qtd);
        definirTexto('#badge', qtd);
        definirTexto('#cnt', qtd);
        const textoItens = qtd === 1 ? '1 item no carrinho' : `${qtd} itens no carrinho`;
        definirTexto('#status-itens', textoItens);
        $('#abrir-carrinho')?.setAttribute('aria-label', `Abrir carrinho, ${textoItens}`);
        definirOculto('#vazio', qtd > 0);

        atualizarResumoPedido();
        atualizarFuncionamento();
    }
    function atingiuLimite(item) {
        const registros = gruposCarrinho(carrinho).get(chaveGrupo(item)) || [];
        return quantidadeGrupo(registros) >= LIMITE_QUANTIDADE;
    }

    function inserirUnidade(item) {
        const registros = gruposCarrinho(carrinho).get(chaveGrupo(item)) || [];
        const existente = !aceitaObservacao(produtoDoItem(item)) && registros[0]?.[1];
        if (existente) existente.quantidade++;
        else carrinho.set(estado.proximoId++, { ...item, quantidade: 1, adicionais: [], observacao: '' });
    }

    function adicionarUnidade(item) {
        if (atingiuLimite(item)) {
            aviso('Limite de quantidade atingido.');
            return false;
        }
        inserirUnidade(item);
        atualizarComFeedback();
    }

    /* 21. AÇÕES DO CARRINHO */

    function adicionarProdutos(selecao, aoAdicionar) {
        let adicionou = false;
        return alterarCarrinho(() => {
            const itens = [];
            for (const { produtoId, opcaoId } of selecao) {
                const p = porBase(produtoId);
                if (!p) return recusarAlteracao('Este produto está indisponível. Escolha outro.');
                const opcao = p.opcoes?.find((o) => o.id === opcaoId);
                if (opcaoId !== undefined && !opcao) {
                    return recusarAlteracao('Esta opção está indisponível. Escolha outra.');
                }
                itens.push({
                    produtoId: p.id,
                    opcaoId: opcao?.id ?? (p.agrupado ? null : (p.opcoes?.[0]?.id ?? p.id)),
                    grupo: opcao?.grupo ?? ''
                });
            }
            if (itens.some(atingiuLimite)) return recusarAlteracao('Limite de quantidade atingido.');

            itens.forEach(inserirUnidade);
            atualizarComFeedback();
            adicionou = true;
        }).then(() => {
            if (adicionou) aoAdicionar?.();
            return adicionou;
        });
    }

    async function adicionarPublicado(produto) {
        const release = catalogoPublicado?.snapshot?.release_id;
        if (!produto?.publicado || !release) return false;
        const incluir = async (publicado) => {
            let adicionado = false;
            await alterarCarrinho(() => {
                const result = adicionarUnidade({
                    produtoId: produto.id,
                    opcaoId: produto.id,
                    grupo: '',
                    publicado
                });
                adicionado = result !== false;
            });
            return adicionado;
        };
        if (hamburguerPublicado(produto)) {
            return incluir({
                release,
                label: '',
                editavel: true,
                line: { kind: 'product', selections: [], expected_unit_cents: Math.round(produto.preco * 100) }
            });
        }
        return configurarPublicado(produto, release, incluir);
    }

    function encerrarRemocao() {
        if (!carrinho.size) limparDadosPedido();
        atualizarComFeedback();
    }

    function mudar(id, delta, botao) {
        const item = carrinho.get(Number(id));
        if (!item || !quantidadeValida(item.quantidade) || ![-1, 1].includes(delta)) {
            return recusarAlteracao('Quantidade inválida. Revise este item no carrinho.');
        }
        if (delta > 0) {
            return adicionarUnidade(item);
        }

        const registros = gruposCarrinho(carrinho).get(chaveGrupo(item));
        if (personalizacoesDiferentes(registros)) {
            abrirRemocao(botao);
            return false;
        }

        const [chave, ultimo] = registros.at(-1);
        if (ultimo.quantidade > 1) ultimo.quantidade--;
        else carrinho.delete(chave);
        encerrarRemocao();
    }

    let origemRemocao;

    function abrirRemocao(botao) {
        const seletor = botao.closest('.item').querySelector('.remocao-unidade');
        $$('.remocao-unidade:not([hidden])').forEach((painel) => {
            painel.hidden = true;
        });
        origemRemocao = botao;
        const select = seletor.querySelector('select');
        [...select.options].forEach((opcao, i) => {
            const item = carrinho.get(Number(opcao.value));
            opcao.textContent = `Unidade ${i + 1} — ${descreverUnidade(produtoDoItem(item), item)}`;
        });
        select.selectedIndex = -1;
        seletor.querySelector('[data-remover-unidade]').disabled = true;
        seletor.hidden = false;
        select.focus();
    }

    function remover(id, botao) {
        const item = carrinho.get(Number(id));
        if (!item) return;

        const registros = gruposCarrinho(carrinho).get(chaveGrupo(item));
        if (personalizacoesDiferentes(registros)) {
            abrirRemocao(botao);
            return false;
        }

        for (const [chave] of registros) carrinho.delete(chave);
        encerrarRemocao();
        aviso('Produto removido do carrinho.');
    }

    function limparCarrinho() {
        carrinho.clear();

        limparDadosPedido();
        limparPedidoPreparado();
        rascunhosEmConflito.clear();
        $('#observacao-conflito').value = '';
        definirOculto('#conflito-observacao', true);
        atualizarComFeedback();
        aviso('Carrinho e dados deste pedido limpos nesta página.');
    }

    /* 22. VARIAÇÕES E OBSERVAÇÕES */

    function alterarOpcao(grupo, select, valor) {
        if (!grupo && !select) return;

        const id = Number(grupo ? grupo.dataset.grupoCarrinho : select.dataset.opcaoCarrinho);
        const item = carrinho.get(id);
        if (!item) return;

        const p = produtoDoItem(item);
        if (!p?.opcoes) return recusarAlteracao('As opções deste produto estão indisponíveis.');

        const registros = gruposCarrinho(carrinho).get(chaveGrupo(item));
        let dados;

        if (grupo) {
            if (!p.agrupado || (valor && !p.opcoes.some((o) => o.grupo === valor))) {
                return recusarAlteracao('Esta opção está indisponível. Escolha outra.');
            }
            dados = { grupo: valor, opcaoId: null };
        } else {
            const escolha = p.opcoes.find(
                (o) => valor !== '' && o.id === Number(valor) && (!p.agrupado || o.grupo === item.grupo)
            );
            if (!escolha && (valor || !p.agrupado)) {
                return recusarAlteracao('Esta opção está indisponível. Escolha outra.');
            }
            dados = { opcaoId: escolha?.id ?? null };
        }

        const destino = gruposCarrinho(carrinho).get(chaveGrupo({ ...item, ...dados }));
        if (
            destino &&
            destino[0][0] !== id &&
            quantidadeGrupo(destino) + quantidadeGrupo(registros) > LIMITE_QUANTIDADE
        ) {
            atualizarCarrinho();
            aviso('Limite de quantidade atingido.');
            return;
        }

        for (const [, unidade] of registros) Object.assign(unidade, dados);
        atualizarCarrinho();
        pulsar($('#total'));

        const atributo = grupo ? 'data-grupo-carrinho' : 'data-opcao-carrinho';
        $(`[${atributo}="${id}"]`)?.focus({ preventScroll: true });
    }

    /* RASCUNHOS E CONFLITOS */

    const observacoesPendentes = new WeakMap();
    const rascunhosEmConflito = new Map();

    function alterarObservacao(e) {
        const campo = e.target.closest('[data-obs-item]');
        if (!campo) return;

        const id = Number(campo.dataset.obsItem);
        const anterior = observacoesPendentes.get(campo) ?? carrinho.get(id)?.observacao;
        const texto = campo.value.slice(0, LIMITE_OBSERVACAO);
        observacoesPendentes.set(campo, texto);
        alterarCarrinho(() => {
            const item = carrinho.get(id);
            if (
                !item ||
                !aceitaObservacao(produtoDoItem(item)) ||
                (item.observacao !== anterior && item.observacao !== texto)
            ) {
                conflitoCarrinho();
                // Exibe o rascunho em conflito para o usuário poder recuperá-lo.
                rascunhosEmConflito.set(id, texto);
                $('#observacao-conflito').value = [...rascunhosEmConflito.values()].join('\n\n');
                definirOculto('#conflito-observacao', false);
                return false;
            }

            item.observacao = texto;
            revalidarPedidoPreparado();
            const atual = $(`[data-obs-item="${id}"]`);
            if (atual && atual !== campo && !observacoesPendentes.has(atual)) atual.value = texto;
            const resumo = atual?.closest('.adicionais-item')?.querySelector('[data-resumo-unidade]');
            if (resumo) resumo.textContent = descreverUnidade(produtoDoItem(item), item);
            return true;
        });
    }
    function atualizarComFeedback() {
        atualizarCarrinho();
        pulsar($('#badge'));
        pulsar($('#total'));
    }
    /* 24. EVENTOS DO CARRINHO */

    function alternarPainel(botao, expandido) {
        botao.setAttribute('aria-expanded', String(expandido));
        document.getElementById(botao.getAttribute('aria-controls')).inert = !expandido;
    }

    function estadoGrupo(id) {
        const item = carrinho.get(id);
        return item ? JSON.stringify(gruposCarrinho(carrinho).get(chaveGrupo(item))) : null;
    }

    /* EVENTOS DO CARRINHO */

    function iniciarEventosCarrinho() {
        document.addEventListener('click', (e) => {
            const botao = e.target.closest('button');
            if (!botao || botao.disabled) return;

            if (botao.classList.contains('adicionar-carrinho')) {
                const id = botao.dataset.id;
                const p = porBase(id);
                if (p?.publicado) {
                    void adicionarPublicado(p).then((adicionado) => {
                        if (adicionado) {
                            feedbackAdd(botao);
                            pulsar($('.finalizacao-mobile-conteudo'));
                        }
                    });
                    return;
                }
                adicionarProdutos([{ produtoId: Number(id) }], () => {
                    feedbackAdd(botao);
                    pulsar($('.finalizacao-mobile-conteudo'));
                });
                return;
            }

            const { mais, menos } = botao.dataset;
            const removerGrupo = botao.classList.contains('remover-item');
            if (!removerGrupo && mais === undefined && menos === undefined) return;

            const id = Number(mais ?? menos ?? botao.dataset.id);
            const estado = estadoGrupo(id);
            const chave = carrinho.has(id) ? chaveGrupo(carrinho.get(id)) : null;
            alterarCarrinho(() => {
                const atual = carrinho.get(id);
                if (!atual || (mais === undefined ? estado !== estadoGrupo(id) : chave !== chaveGrupo(atual))) {
                    return conflitoCarrinho();
                }
                const controle = botao.isConnected
                    ? botao
                    : $(removerGrupo ? `.remover-item[data-id="${id}"]` : `[data-menos="${id}"]`);
                return removerGrupo ? remover(id, controle) : mudar(id, mais === undefined ? -1 : 1, controle);
            });
        });

        $('#limpar')?.addEventListener('click', () => {
            const anterior = JSON.stringify([...carrinho]);
            alterarCarrinho(() => (anterior === JSON.stringify([...carrinho]) ? limparCarrinho() : conflitoCarrinho()));
        });
        $('#dispensar-conflito')?.addEventListener('click', () => {
            rascunhosEmConflito.clear();
            $('#observacao-conflito').value = '';
            definirOculto('#conflito-observacao', true);
        });
        $('#itens')?.addEventListener('click', (e) => {
            const removerUnidade = e.target.closest('[data-remover-unidade]');
            const cancelar = e.target.closest('[data-cancelar-remocao]');
            if (removerUnidade || cancelar) {
                const painel = e.target.closest('.remocao-unidade');
                const id = Number(painel.querySelector('select').value);
                painel.hidden = true;
                origemRemocao?.focus();
                if (removerUnidade) {
                    const anterior = JSON.stringify(carrinho.get(id));
                    alterarCarrinho(() => {
                        if (!carrinho.has(id) || JSON.stringify(carrinho.get(id)) !== anterior)
                            return conflitoCarrinho();
                        carrinho.delete(id);
                        encerrarRemocao();
                        aviso('Unidade removida do carrinho.');
                    });
                }
                return;
            }

            const confirmar = e.target.closest('[data-confirmar-adicionais]');
            const botao = confirmar
                ? confirmar.closest('.adicionais-item').querySelector('[data-alternar-adicionais]')
                : e.target.closest('[data-alternar-adicionais], [data-personalizar-unidades]');
            if (!botao) return;

            const expandido = !confirmar && botao.getAttribute('aria-expanded') !== 'true';
            if (confirmar) botao.focus();
            if (expandido && botao.hasAttribute('data-alternar-adicionais')) {
                for (const outro of $$('[data-alternar-adicionais][aria-expanded="true"]')) {
                    if (outro !== botao) alternarPainel(outro, false);
                }
            }
            if (!expandido && botao.hasAttribute('data-personalizar-unidades')) {
                const painel = document.getElementById(botao.getAttribute('aria-controls'));
                painel
                    .querySelectorAll('[data-alternar-adicionais][aria-expanded="true"]')
                    .forEach((outro) => alternarPainel(outro, false));
            }
            alternarPainel(botao, expandido);
        });

        $('#itens')?.addEventListener('change', (e) => {
            if (e.target.matches('[data-escolher-remocao]')) {
                e.target.closest('.remocao-unidade').querySelector('[data-remover-unidade]').disabled = !e.target.value;
                return;
            }

            const campo = e.target.closest('[data-item-adicional]');
            if (!campo) {
                const grupo = e.target.closest('[data-grupo-carrinho]');
                const select = e.target.closest('[data-opcao-carrinho]');
                if (!grupo && !select) return;

                const id = Number(grupo ? grupo.dataset.grupoCarrinho : select.dataset.opcaoCarrinho);
                const anterior = estadoGrupo(id);
                const valor = e.target.value;
                alterarCarrinho(() =>
                    anterior === estadoGrupo(id) ? alterarOpcao(grupo, select, valor) : conflitoCarrinho()
                );
                return;
            }

            const id = Number(campo.dataset.itemAdicional);
            const valor = campo.value;
            const selecionado = campo.checked;
            alterarCarrinho(() => {
                const item = carrinho.get(id);
                if (!item) return conflitoCarrinho();
                const adicionalId = item.publicado?.editavel ? valor : Number(valor);
                if (!adicionaisDisponiveis(produtoDoItem(item), item).some((a) => a.id === adicionalId)) {
                    return recusarAlteracao('Este adicional não está disponível para o produto.');
                }

                const p = produtoDoItem(item);
                const ids = selecionado
                    ? [...item.adicionais, adicionalId]
                    : item.adicionais.filter((id) => id !== adicionalId);
                const proximos = adicionaisSelecionados(p, ids, item).map((adicional) => adicional.id);
                if (
                    item.publicado?.editavel &&
                    selecoesEditaveis(p, proximos).some(({ escolhidas, maximum }) => escolhidas.length > maximum)
                )
                    return recusarAlteracao('Limite de adicionais atingido.');
                item.adicionais = proximos;
                const atual = $(`[data-item-adicional="${id}"][value="${adicionalId}"]`);
                if (!atual) {
                    atualizarCarrinho();
                    return;
                }
                atual.checked = selecionado;
                const linha = atual.closest('.item');
                const secao = atual.closest('.adicionais-item');
                const resumo = secao.querySelector('.adicionais-resumo');
                if (resumo) {
                    const nomes = resumoAdicionais(p, item);
                    resumo.querySelector('span').textContent = nomes;
                    resumo.hidden = !nomes;
                } else {
                    secao.querySelector('[data-resumo-unidade]').textContent = descreverUnidade(p, item);
                    secao.querySelector('[data-preco-unidade]').textContent = formatarMoeda(
                        precoUnidade(p, item, variante(p, item)) / 100
                    );
                }

                secao.querySelector('.adicionais-total').textContent = dadosAdicionais(p, item);
                linha.querySelector('.vl').textContent = subtotalGrupo(
                    p,
                    gruposCarrinho(carrinho).get(chaveGrupo(item)),
                    variante(p, item)
                );
                atualizarResumoPedido();
                atualizarFuncionamento();
                pulsar($('#total'));
            });
        });
        $('#itens')?.addEventListener('input', alterarObservacao);
    }
    function recusarAlteracao(mensagem) {
        atualizarCarrinho();
        aviso(mensagem);
        return false;
    }

    function conflitoCarrinho() {
        return recusarAlteracao('O carrinho mudou em outra aba. Revise a alteração e tente novamente.');
    }

    return { adicionarProdutos, adicionarPublicado, atualizarCarrinho, iniciarEventosCarrinho };
}
