import { catalogo, IMG_PADRAO, porBase } from '../catalogo.js';
import { emCentavos, formatarMoeda, precoValido } from '../monetario.js';
import { emHomologacao } from '../catalogo-publicado.js';
import { normalizarBusca } from '../util.js';
import { lojaAberta } from '../regras.js';
import { $ } from './dom.js';

const hamburguerPorVibe = { classico: 7, bacon: 5, galactico: 14 };
const refrigerantes = 300;
const nomesPublicados = { classico: 'Eclipse', bacon: 'Decola Bacon', galactico: 'Missão Crocante' };

export function recomendarMissao(vibe, formato) {
    if (!Object.hasOwn(hamburguerPorVibe, vibe) || !['hamburguer', 'combo'].includes(formato)) return null;
    if (emHomologacao) {
        const hamburguer = catalogo.find(
            (item) => !item.publicado.combo && normalizarBusca(item.nome) === normalizarBusca(nomesPublicados[vibe])
        );
        if (!hamburguer) return null;
        const produto =
            formato === 'hamburguer'
                ? hamburguer
                : catalogo.find(
                      (item) =>
                          item.publicado.combo &&
                          item.publicado.item.fixed.some(({ product_id }) => product_id === hamburguer.id)
                  );
        return produto ? { hamburguer: produto, bebida: null, opcoes: [], publicado: true } : null;
    }
    const hamburguer = porBase(hamburguerPorVibe[vibe]);
    const bebida = formato === 'combo' ? porBase(refrigerantes) : null;
    const opcoes = bebida?.opcoes?.filter((opcao) => opcao.disponivel !== false && precoValido(opcao.preco)) ?? [];
    if (!hamburguer?.foto || !precoValido(hamburguer.preco) || (formato === 'combo' && !opcoes.length)) return null;

    return { hamburguer, bebida, opcoes };
}

export function iniciarMissao({ adicionarProdutos, adicionarPublicado, abrirCarrinho }) {
    const abrir = $('#iniciar-missao');
    const dialogo = $('#missao-dialog');
    if (!abrir || !dialogo) return;

    const titulo = $('#missao-titulo');
    const orbita = dialogo.querySelector('.missao-orbita');
    const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
    const progresso = $('#missao-progresso');
    const etapas = [...dialogo.querySelectorAll('[data-missao-etapa]')];
    const voltar = $('#missao-voltar');
    const adicionar = $('#missao-adicionar');
    const erro = $('#missao-erro');
    const foto = $('#missao-foto');
    const seletor = $('#missao-bebidas');
    const opcoesBebida = $('#missao-opcoes-bebida');
    const avisoFechada = $('#missao-fechada');
    const preco = $('#missao-preco');
    const precoBebida = $('#missao-preco-bebida');
    let confirmando = false;
    let etapa = 0;
    let vibe;
    let formatoEscolhido;
    let recomendacao;
    let bebidaEscolhida;

    function mostrar(indice) {
        etapa = indice;
        dialogo.dataset.etapa = String(indice);
        etapas.forEach((painel, i) => (painel.hidden = i !== indice));
        titulo.textContent = etapas[indice].dataset.titulo;
        progresso.value = indice + 1;
        for (const opcao of dialogo.querySelectorAll('[data-missao-vibe], [data-missao-formato]')) {
            const selecionada = opcao.hasAttribute('data-missao-vibe')
                ? opcao.dataset.missaoVibe === vibe
                : opcao.dataset.missaoFormato === formatoEscolhido;
            opcao.setAttribute('aria-pressed', String(selecionada));
        }
        voltar.hidden = indice === 0;
        erro.textContent = '';
        dialogo.scrollTop = 0;
        titulo.focus({ preventScroll: true });
        atualizarOrbita();
    }

    function atualizarOrbita() {
        if (dialogo.open && etapa === 0 && !movimentoReduzido.matches) orbita.unpauseAnimations();
        else orbita.pauseAnimations();
    }

    dialogo.addEventListener('close', atualizarOrbita);
    movimentoReduzido.addEventListener('change', atualizarOrbita);
    atualizarOrbita();

    function atualizarTotal() {
        if (!recomendacao) return;
        const { hamburguer, bebida, opcoes } = recomendacao;
        const escolha = opcoes.find((opcao) => opcao.id === bebidaEscolhida);
        const pronto = !bebida || Boolean(escolha);
        adicionar.disabled = confirmando || !pronto;
        adicionar.textContent = confirmando
            ? 'Adicionando…'
            : recomendacao.publicado
              ? 'Revisar opções e adicionar'
              : 'Confirmar e adicionar ao carrinho';
        $('#missao-combo').disabled = confirmando;
        $('#missao-bebida-rotulo').textContent = escolha?.nome ?? 'Escolher marca e volume';
        $('#missao-bebida-ajuda').hidden = pronto;
        $('#missao-linha-bebida').hidden = !escolha;
        precoBebida.textContent = escolha ? formatarMoeda(escolha.preco) : '';
        $('#missao-total-rotulo').textContent = pronto && !recomendacao.publicado ? 'Total' : 'Subtotal';
        preco.textContent = formatarMoeda((emCentavos(hamburguer.preco) + emCentavos(escolha?.preco ?? 0)) / 100);
        avisoFechada.hidden = lojaAberta();
        return escolha;
    }

    function criarOpcao(opcao) {
        const rotulo = document.createElement('label');
        const campo = document.createElement('input');
        campo.type = 'radio';
        campo.name = 'missao-bebida';
        campo.value = opcao.id;
        campo.checked = bebidaEscolhida === opcao.id;
        const nome = document.createElement('span');
        nome.textContent = opcao.nome;
        const valor = document.createElement('strong');
        valor.textContent = '+' + formatarMoeda(opcao.preco);
        rotulo.append(campo, nome, valor);
        return rotulo;
    }

    function mostrarResultado(formato) {
        formatoEscolhido = formato;
        recomendacao = recomendarMissao(vibe, formato);
        const produto = recomendacao?.hamburguer;
        $('#missao-produto').hidden = !produto;
        adicionar.hidden = !produto;
        $('#missao-financeiro').hidden = !produto;
        $('#missao-combo').hidden = !recomendacao?.bebida;
        avisoFechada.hidden = true;
        if (produto) {
            foto.src = produto.foto || produto.img || IMG_PADRAO;
            foto.alt = produto.nome;
            $('#missao-nome').textContent = produto.nome;
            $('#missao-descricao').textContent = produto.desc;
            $('#missao-item-rotulo').textContent = produto.publicado?.combo ? 'Combo' : 'Hambúrguer';
            $('#missao-preco-hamburguer').textContent = formatarMoeda(produto.preco);
            seletor.open = false;
            opcoesBebida.replaceChildren(...recomendacao.opcoes.map(criarOpcao));
            atualizarTotal();
        }
        mostrar(3);
        if (!produto) erro.textContent = 'Esta recomendação está indisponível. Tente outra missão.';
    }

    function reiniciar(indice) {
        vibe = undefined;
        formatoEscolhido = undefined;
        recomendacao = undefined;
        bebidaEscolhida = undefined;
        mostrar(indice);
    }

    abrir.disabled = false;
    abrir.addEventListener('click', () => {
        abrir.focus({ preventScroll: true });
        dialogo.showModal();
        reiniciar(0);
    });
    $('#missao-comecar').addEventListener('click', () => mostrar(1));
    $('#missao-reiniciar').addEventListener('click', () => reiniciar(1));
    voltar.addEventListener('click', () => mostrar(etapa - 1));

    dialogo.addEventListener('click', (evento) => {
        const botao = evento.target.closest('button');
        if (botao?.hasAttribute('data-missao-fechar')) dialogo.close();
        if (botao?.dataset.missaoVibe) {
            if (vibe !== botao.dataset.missaoVibe) bebidaEscolhida = undefined;
            vibe = botao.dataset.missaoVibe;
            mostrar(2);
        }
        if (botao?.dataset.missaoFormato) mostrarResultado(botao.dataset.missaoFormato);
    });

    opcoesBebida.addEventListener('change', (evento) => {
        bebidaEscolhida = Number(evento.target.value);
        erro.textContent = '';
        atualizarTotal();
    });

    adicionar.addEventListener('click', async () => {
        if (!recomendacao || confirmando) return;
        const itens = recomendacao;
        const escolha = atualizarTotal();
        if (itens.bebida && !escolha) return;

        const selecao = [{ produtoId: itens.hamburguer.id }];
        if (escolha) selecao.push({ produtoId: itens.bebida.id, opcaoId: escolha.id });

        confirmando = true;
        atualizarTotal();
        let adicionado = false;
        try {
            if (itens.publicado) {
                dialogo.close();
                adicionado = await adicionarPublicado(itens.hamburguer);
                if (adicionado) abrirCarrinho(abrir);
                else {
                    dialogo.showModal();
                    titulo.focus();
                }
            } else adicionado = await adicionarProdutos(selecao);
        } catch {
            if (itens.publicado && !dialogo.open) dialogo.showModal();
            erro.textContent = 'Não foi possível adicionar a recomendação. Tente novamente.';
            adicionado = false;
        } finally {
            confirmando = false;
            atualizarTotal();
        }
        if (itens.publicado || !dialogo.open || recomendacao !== itens || etapa !== 3) return;
        if (!adicionado) {
            erro.textContent = 'Não foi possível adicionar a recomendação. Confira as quantidades no carrinho.';
            return;
        }
        dialogo.close();
        abrirCarrinho(abrir);
    });
}
