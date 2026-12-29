import {
    cotarPublicado,
    emHomologacao,
    registrarPedidoPublicado,
    reiniciarTentativaPublicada
} from '../catalogo-publicado.js';
import { catalogoPublicado } from '../catalogo.js';
/* IMPORTAÇÕES */

import { criarMascaraDinheiro } from './mascara.js';
import { $, $$, definirOculto, definirTexto, icone, valorCampo } from './dom.js';
import { CIDADES_ATENDIDAS, FORMAS_PAGAMENTO, MODO_DEMO, ORIENTACOES_PAGAMENTO, REGRAS_CAMPOS } from '../config.js';
import { aviso, pulsar } from './feedback.js';
import {
    calcularFinanceiro,
    calcularPagamento,
    erroFormaPagamento,
    errosPedido,
    erroValorCampo,
    lojaAberta,
    taxaEntrega
} from '../regras.js';
import { criarUrlWhatsApp, mensagemPedido, whatsappConfigurado } from '../pedido.js?v=8.12.14';
import { formatarMoeda } from '../monetario.js';
import { normalizarCampo, possuiChave } from '../util.js';
import { registrarFalha } from '../diagnostico.js';
import { consultarMesmaOrigem } from '../requisicao.js';
import { resumoCarrinho } from '../carrinho.js';
import { rolarParaCardapio } from './catalogo.js';

export function criarCheckoutUI({ carrinho, persistencia, atualizarFinalizacaoMobile }) {
    const { iniciarMascaraDinheiro, limparValorTroco } = criarMascaraDinheiro(() => {
        atualizarResumoPagamento();
        atualizarFuncionamento();
    });

    const pedidoDireto = () => emHomologacao && catalogoPublicado.snapshot?.direct_orders === true;
    let enviandoPedido = false;
    const telefoneDireto = () => (valorCampo('#contato-direto') || '').replace(/[^0-9]/g, '');
    const telefoneValido = () => /^(?:55)?[1-9][0-9]{9,10}$/.test(telefoneDireto());

    /* 10. CIDADE, ENTREGA E RETIRADA */

    const obterModalidade = () =>
        $('input[name="modalidade"]:checked')?.value === 'retirada' ? 'retirada' : 'entrega';

    const obterCidade = () => valorCampo('#cliente-cidade');
    const cidadeAtendida = () => possuiChave(CIDADES_ATENDIDAS, obterCidade());

    const cidadeNaoAtendida = () => obterModalidade() === 'entrega' && obterCidade() !== '' && !cidadeAtendida();

    const camposEndereco = ['#cliente-rua', '#cliente-bairro'];
    const dadosEndereco = () => camposEndereco.map((campo) => normalizarCampo(valorCampo(campo)));
    let enderecoConfirmado = '';
    let consultaEndereco;
    let esperaEndereco;

    function invalidarEndereco() {
        clearTimeout(esperaEndereco);
        consultaEndereco = undefined;
        enderecoConfirmado = '';
        definirTexto('#estado-endereco', '');
    }

    async function verificarEndereco() {
        const [street, district] = dadosEndereco();
        if (!pedidoDireto() || obterModalidade() !== 'entrega' || !cidadeAtendida()) return;
        if (street.length < 2 || district.length < 2) {
            definirTexto('#estado-endereco', 'Preencha a rua e o bairro para verificar a entrega.');
            return;
        }
        if (consultaEndereco || enderecoConfirmado === JSON.stringify([street, district])) return;

        const consulta = {};
        consultaEndereco = consulta;
        definirTexto('#estado-endereco', 'Consultando rua e bairro…');
        try {
            const { ok, data } = await consultarMesmaOrigem('/api/v1/catalog/address-check', {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                body: JSON.stringify({ street, district })
            });
            if (consultaEndereco !== consulta) return;
            if (!ok) throw new Error();
            if (data.matches === true) {
                enderecoConfirmado = JSON.stringify([street, district]);
                definirTexto('#estado-endereco', 'Rua e bairro confirmados em Tianguá.');
            } else {
                definirTexto('#estado-endereco', 'Rua e bairro não encontrados juntos em Tianguá. Confira os nomes.');
            }
        } catch {
            if (consultaEndereco === consulta)
                definirTexto(
                    '#estado-endereco',
                    'Consulta indisponível. Tente verificar novamente ou fale com a loja.'
                );
        } finally {
            if (consultaEndereco === consulta) {
                consultaEndereco = undefined;
                atualizarFuncionamento();
            }
        }
    }

    function obterTaxaEntrega() {
        return taxaEntrega(obterModalidade(), obterCidade(), valorCampo('#regiao-entrega'));
    }

    function obterDadosPedido() {
        const nome = normalizarCampo(valorCampo('#cliente-nome'));
        const modalidade = obterModalidade();
        if (modalidade === 'retirada') return { nome, modalidade, taxa: 0 };

        return {
            nome,
            modalidade,
            cidade: obterCidade(),
            regiao: valorCampo('#regiao-entrega'),
            rua: normalizarCampo(valorCampo('#cliente-rua')),
            numero: normalizarCampo(valorCampo('#cliente-numero')).toUpperCase(),
            bairro: normalizarCampo(valorCampo('#cliente-bairro')),
            referencia: normalizarCampo(valorCampo('#cliente-referencia')),
            taxa: obterTaxaEntrega()
        };
    }

    /* 11. VALIDAÇÃO DOS CAMPOS — V8.7.1 */

    /* VALIDAÇÃO DOS DADOS DO PEDIDO */

    function erroCampo(id) {
        const campo = document.getElementById(id);
        return campo ? erroValorCampo(id, campo.value) : 'Campo indisponível. Atualize a página.';
    }

    function exibirErroCampo(id, erro = '') {
        const campo = document.getElementById(id);
        if (!campo) return;

        const label = campo.closest('.campo-pedido');
        if (!label) return;

        let mensagem = document.getElementById(`${id}-erro`);

        if (!mensagem && erro) {
            mensagem = document.createElement('small');
            mensagem.id = `${id}-erro`;
            mensagem.className = 'erro-campo';
            mensagem.setAttribute('aria-live', 'polite');
            label.appendChild(mensagem);

            const descricoes = (campo.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);

            campo.setAttribute('aria-describedby', [...new Set([...descricoes, mensagem.id])].join(' '));
        }

        if (mensagem) {
            if (mensagem.textContent !== erro) mensagem.textContent = erro;
            mensagem.hidden = !erro;
        }

        if (erro) campo.setAttribute('aria-invalid', 'true');
        else campo.removeAttribute('aria-invalid');
    }

    function validarDadosPedido(exibirAviso = false) {
        const erros = errosPedido(obterDadosPedido(), erroCampo);

        if (erros.length && exibirAviso) {
            erros.forEach(([id, erro]) => exibirErroCampo(id, erro));
            const [id, mensagem] = erros[0];
            aviso(mensagem);
            document.getElementById(id)?.focus();
        }

        return erros.length === 0;
    }

    function iniciarValidacaoCampos() {
        Object.keys(REGRAS_CAMPOS).forEach((id) => {
            const campo = document.getElementById(id);
            if (!campo) return;

            campo.addEventListener('input', (e) => {
                if (campo.disabled || e.isComposing) return;
                exibirErroCampo(id, erroCampo(id));
                atualizarFuncionamento();
            });

            campo.addEventListener('compositionend', () => {
                if (campo.disabled) return;
                exibirErroCampo(id, erroCampo(id));
                atualizarFuncionamento();
            });

            campo.addEventListener('blur', () => {
                if (campo.disabled || !carrinho.size) return;

                campo.value = normalizarCampo(campo.value);

                if (id === 'cliente-numero') campo.value = campo.value.toUpperCase();

                exibirErroCampo(id, erroCampo(id));
                atualizarFuncionamento();
            });
        });
    }

    /* 12. CONTROLE DO ENDEREÇO */

    /* ENTREGA E RETIRADA */

    function atualizarCidade() {
        const entrega = obterModalidade() === 'entrega';
        const atendida = entrega && cidadeAtendida();
        const invalida = cidadeNaoAtendida();

        definirOculto('#status-cidade', !atendida);
        definirOculto('#aviso-cidade', !invalida);
        definirOculto('#campos-endereco', !atendida);

        const cidade = $('#cliente-cidade');

        if (cidade) {
            cidade.disabled = !entrega;
            cidade.required = entrega;
            cidade.setAttribute('aria-invalid', String(invalida));
        }

        $$('#campos-endereco input, #campos-endereco select').forEach((campo) => {
            campo.disabled = !atendida;
            campo.required = atendida && campo.id !== 'cliente-referencia';

            if (!atendida) exibirErroCampo(campo.id);
            else if (campo.value.trim() && possuiChave(REGRAS_CAMPOS, campo.id))
                exibirErroCampo(campo.id, erroCampo(campo.id));
        });

        atualizarResumoPedido();
        atualizarFuncionamento();
    }

    function atualizarModalidade() {
        const entrega = obterModalidade() === 'entrega';
        definirOculto('#dados-entrega', !entrega);
        definirOculto('#dados-retirada', entrega);

        if (!entrega) {
            const cidade = $('#cliente-cidade');
            if (cidade) cidade.value = '';
            limparEndereco();
            exibirErroCampo('cliente-cidade');
        }

        atualizarCidade();
    }

    function escolherRetirada() {
        const retirada = $('input[name="modalidade"][value="retirada"]');
        if (!retirada) return;

        retirada.checked = true;
        atualizarModalidade();
        retirada.focus({ preventScroll: true });
        pulsar($('#total'));
        aviso('Retirada no estabelecimento selecionada.');
    }

    function limparEndereco() {
        invalidarEndereco();
        $$('#campos-endereco input, #campos-endereco select').forEach((campo) => {
            campo.value = '';
            exibirErroCampo(campo.id);
        });
    }

    /* 13. DADOS FINANCEIROS */

    /* RESUMO FINANCEIRO */

    function obterFinanceiro() {
        return calcularFinanceiro(resumoCarrinho(carrinho), obterTaxaEntrega());
    }

    function atualizarResumoPedido() {
        const f = obterFinanceiro();
        const retirada = obterModalidade() === 'retirada';
        const invalida = cidadeNaoAtendida();

        definirOculto('#dados-pedido', !f.qtd);
        definirOculto('#resumo-pedido', !f.qtd);
        definirTexto('#subtotal-produtos', formatarMoeda(f.subtotalCentavos / 100));

        const textoTaxa = retirada
            ? 'Grátis'
            : invalida
              ? 'Indisponível'
              : f.taxa === null
                ? 'A consultar'
                : f.taxaConhecida
                  ? formatarMoeda(f.taxa)
                  : 'A selecionar';

        definirTexto('#taxa-entrega', textoTaxa);

        const taxa = $('#taxa-entrega');
        taxa?.classList.toggle('indisponivel', invalida);
        taxa?.classList.toggle('consultar', f.taxa === null);
        taxa?.classList.toggle('gratis', retirada);

        let rotulo = 'Total:';
        let valor = formatarMoeda(f.qtd ? f.totalCentavos / 100 : 0);

        if (f.qtd && invalida) valor = '—';
        else if (f.pendente) rotulo = 'Total parcial:';
        else if (f.qtd && !retirada) rotulo = f.taxaConhecida ? 'Total estimado:' : 'Total sem entrega:';

        definirTexto('#rotulo-total', rotulo);
        definirTexto('#total', valor);
        definirTexto('#total-carrinho-fixo', valor + (rotulo === 'Total sem entrega:' ? ' + entrega' : ''));
        definirOculto('#total-carrinho-fixo', !f.qtd || invalida);
        $('#total')?.classList.toggle('indisponivel', f.qtd > 0 && invalida);

        atualizarResumoPagamento();
        atualizarFinalizacaoMobile();
    }

    /* 14. FORMATAÇÃO MONETÁRIA — V8.11 */

    /* 15. FORMAS DE PAGAMENTO */

    /* PAGAMENTO E TROCO */

    const obterPagamento = () => $('input[name="pagamento"]:checked')?.value || '';
    const obterOpcaoTroco = () => $('input[name="precisa-troco"]:checked')?.value || '';

    function obterDadosPagamento() {
        return calcularPagamento(
            obterPagamento(),
            obterOpcaoTroco(),
            $('#valor-troco')?.value || '',
            obterFinanceiro()
        );
    }

    function validarPagamento(exibirAviso = false) {
        const erro = erroFormaPagamento(obterDadosPagamento());
        if (erro && exibirAviso) aviso(erro);
        return !erro;
    }

    /* 16. DEMONSTRATIVO DO TROCO — V8.11 */

    function atualizarResumoPagamento() {
        const d = obterDadosPagamento(),
            f = d.financeiro;
        const campo = $('#valor-troco');
        const ativo = f.qtd > 0 && d.forma === 'dinheiro' && d.precisaTroco === 'sim';

        definirOculto('#dados-pagamento', !f.qtd);
        definirOculto('#resumo-pagamento', !f.qtd || !d.forma);
        definirTexto('#pagamento-selecionado', FORMAS_PAGAMENTO[d.forma] || 'A selecionar');
        definirOculto('#erro-forma-pagamento', !f.qtd || possuiChave(FORMAS_PAGAMENTO, d.forma));
        definirOculto('#erro-opcao-troco', !f.qtd || d.forma !== 'dinheiro' || ['sim', 'nao'].includes(d.precisaTroco));

        let erro = '',
            mostrarTroco = false,
            mostrarAviso = false;

        if (ativo) {
            if (d.erroValor) {
                erro = d.erroValor;
            } else if (d.valor < f.totalCentavos) {
                erro = `Valor insuficiente. Faltam ${formatarMoeda((f.totalCentavos - d.valor) / 100)}.`;
            } else if (!f.taxaConhecida || f.pendente) {
                mostrarAviso = true;
            } else {
                mostrarTroco = true;
                definirTexto('#troco-valor-entregue', formatarMoeda(d.valor / 100));
                definirTexto('#troco-valor-pedido', formatarMoeda(f.totalCentavos / 100));
                definirTexto('#troco-calculado', formatarMoeda(d.troco / 100));
            }
        }

        definirOculto('#resultado-troco', !mostrarTroco);
        definirOculto('#erro-troco', !erro);
        definirOculto('#aviso-troco', !mostrarAviso);
        definirTexto('#erro-troco-texto', erro);
        campo?.setAttribute('aria-invalid', String(Boolean(erro)));
    }

    function atualizarPagamento() {
        const forma = obterPagamento();
        const dinheiro = forma === 'dinheiro';
        const troco = dinheiro && obterOpcaoTroco() === 'sim';

        const orientacao = possuiChave(ORIENTACOES_PAGAMENTO, forma) ? ORIENTACOES_PAGAMENTO[forma] : '';
        definirOculto('#info-pagamento', !orientacao);
        definirTexto('#info-pagamento', orientacao);
        definirOculto('#dados-dinheiro', !dinheiro);
        definirOculto('#campos-troco', !troco);

        $$('input[name="precisa-troco"]').forEach((campo) => {
            campo.disabled = !dinheiro;
            campo.required = dinheiro;
        });

        const valor = $('#valor-troco');

        if (valor) {
            valor.disabled = !troco;
            valor.required = troco;
        }

        atualizarResumoPagamento();
        atualizarFuncionamento();
    }

    function limparPagamento() {
        $$('input[name="pagamento"], input[name="precisa-troco"]').forEach((campo) => (campo.checked = false));

        limparValorTroco();

        atualizarPagamento();
    }

    /* 17. EVENTOS DE PAGAMENTO */

    function iniciarPagamento() {
        $$('input[name="pagamento"]').forEach((campo) => {
            campo.addEventListener('change', () => {
                if (obterPagamento() !== 'dinheiro') {
                    $$('input[name="precisa-troco"]').forEach((r) => (r.checked = false));
                    limparValorTroco();
                }
                atualizarPagamento();
            });
        });

        $$('input[name="precisa-troco"]').forEach((campo) => {
            campo.addEventListener('change', () => {
                if (obterOpcaoTroco() === 'nao') limparValorTroco();

                atualizarPagamento();
            });
        });

        const campo = $('#valor-troco');
        if (campo) iniciarMascaraDinheiro(campo);

        atualizarPagamento();
    }

    /* 18. EVENTOS E LIMPEZA DOS DADOS */

    function limparDadosPedido() {
        if (!enviandoPedido) reiniciarTentativaPublicada();
        $$('#dados-pedido input[type="text"], #dados-pedido input[type="tel"], #dados-pedido select').forEach(
            (campo) => {
                campo.value = '';
                exibirErroCampo(campo.id);
            }
        );

        const entrega = $('input[name="modalidade"][value="entrega"]');
        if (entrega) entrega.checked = true;

        limparPagamento();
        atualizarModalidade();
    }

    function iniciarDadosPedido() {
        $$('input[name="modalidade"]').forEach((campo) => {
            campo.addEventListener('change', () => {
                atualizarModalidade();
                pulsar($('#total'));
            });
        });

        $('#cliente-cidade')?.addEventListener('change', () => {
            limparEndereco();
            exibirErroCampo('cliente-cidade');
            atualizarCidade();
            exibirErroCampo('cliente-cidade', erroCampo('cliente-cidade'));
            pulsar($('#total'));
        });

        $('#regiao-entrega')?.addEventListener('change', () => {
            exibirErroCampo('regiao-entrega', erroCampo('regiao-entrega'));
            atualizarResumoPedido();
            atualizarFuncionamento();
            pulsar($('#total'));
        });

        for (const id of ['cliente-cidade', 'regiao-entrega']) {
            document.getElementById(id)?.addEventListener('blur', (e) => {
                if (!e.target.disabled && carrinho.size) exibirErroCampo(id, erroCampo(id));
            });
        }

        for (const campo of camposEndereco) {
            $(campo).addEventListener('input', () => {
                invalidarEndereco();
                atualizarFuncionamento();
                if (dadosEndereco().every((valor) => valor.length >= 2))
                    esperaEndereco = setTimeout(verificarEndereco, 650);
            });
        }
        $('#verificar-endereco').addEventListener('click', verificarEndereco);
        $('#alternar-retirada')?.addEventListener('click', escolherRetirada);

        iniciarValidacaoCampos();
        atualizarModalidade();
    }

    /* HORÁRIO DE FUNCIONAMENTO */

    function atualizarFuncionamento() {
        const aberto = lojaAberta();
        const { qtd, pendente, invalido } = resumoCarrinho(carrinho);

        const entrega = obterModalidade() === 'entrega';
        const cidadeValida = !entrega || cidadeAtendida();
        const invalida = cidadeNaoAtendida();
        const dadosValidos = qtd > 0 && validarDadosPedido();
        const pagamentoValido = qtd > 0 && validarPagamento();

        const status = $('#status-funcionamento');
        const finalizar = $('#finalizar'),
            pedirHero = $('#pedir-hero');

        status?.classList.toggle('aberto', aberto);
        status?.classList.toggle('fechado', !aberto);

        definirTexto('#status-texto', aberto ? 'Aberto agora' : 'Fechado');
        definirTexto('#status-horario', aberto ? 'Até às 02h' : 'Abre às 18h');

        document.body.classList.toggle('loja-fechada', !aberto);
        definirOculto('#aviso-funcionamento', aberto);
        const finalizarMobile = $('#finalizar-mobile');
        if (finalizarMobile?.getAttribute('aria-disabled') !== String(!aberto)) {
            finalizarMobile?.setAttribute('aria-disabled', String(!aberto));
        }
        definirOculto('#finalizacao-aviso', aberto);
        definirOculto('#campo-contato-direto', !pedidoDireto());
        definirOculto('#verificacao-endereco', !pedidoDireto());

        if (finalizar) {
            finalizar.disabled =
                !aberto ||
                MODO_DEMO ||
                (!pedidoDireto() && !whatsappConfigurado()) ||
                enviandoPedido ||
                (pedidoDireto() && !telefoneValido()) ||
                (pedidoDireto() && obterDadosPedido().regiao === 'outros') ||
                (pedidoDireto() && entrega && enderecoConfirmado !== JSON.stringify(dadosEndereco())) ||
                !qtd ||
                pendente ||
                invalido ||
                !cidadeValida ||
                !dadosValidos ||
                !pagamentoValido;

            finalizar.classList.toggle('fechado', !aberto);
            finalizar.classList.toggle('cidade-invalida', qtd > 0 && invalida);
            finalizar.classList.toggle('pagamento-invalido', dadosValidos && !pagamentoValido);
            finalizar.setAttribute('aria-disabled', String(finalizar.disabled));

            const estado = !aberto ? 'fechado' : qtd && invalida ? 'cidade-invalida' : 'aberto';

            const textoDireto = pedidoDireto() ? 'Confirmar pedido' : '';
            if (finalizar.dataset.estado !== estado || finalizar.dataset.direto !== textoDireto) {
                finalizar.dataset.direto = textoDireto;
                finalizar.innerHTML =
                    estado === 'fechado'
                        ? `${icone('clock')} Pedidos indisponíveis`
                        : estado === 'cidade-invalida'
                          ? `${icone('alert')} Entrega indisponível`
                          : textoDireto || `${icone('wa')} Finalizar pedido no WhatsApp`;

                finalizar.dataset.estado = estado;
            }
        }

        if (pedirHero) {
            pedirHero.disabled = !aberto || MODO_DEMO || !whatsappConfigurado();

            const estado = aberto ? (pedidoDireto() ? 'direto' : 'aberto') : 'fechado';

            if (pedirHero.dataset.estado !== estado) {
                pedirHero.innerHTML = aberto
                    ? pedidoDireto()
                        ? 'Começar pedido'
                        : `${icone('wa')} Pedir pelo WhatsApp`
                    : `${icone('clock')} Fechado no momento`;

                pedirHero.dataset.estado = estado;
            }
        }

        let mensagem = '';

        if (MODO_DEMO) mensagem = 'Modo demonstração: envio desativado.';
        else if (!pedidoDireto() && !whatsappConfigurado()) mensagem = 'Número de WhatsApp não configurado.';
        else if (qtd && invalida) mensagem = 'Escolha retirada ou uma cidade atendida.';
        else if (invalido) mensagem = 'Revise os itens indisponíveis ou inválidos no carrinho.';
        else if (pendente) mensagem = 'Selecione todas as opções dos produtos.';
        else if (pedidoDireto() && entrega && obterDadosPedido().regiao === 'outros')
            mensagem = 'Para essa região, consulte a loja pelo WhatsApp antes de pedir.';
        else if (aberto && qtd && entrega && !obterCidade()) mensagem = 'Selecione sua cidade para continuar.';
        else if (aberto && qtd && !dadosValidos) mensagem = 'Preencha ou corrija os dados do pedido.';
        else if (aberto && qtd && pedidoDireto() && !telefoneValido())
            mensagem = 'Informe o WhatsApp com DDD para que a loja possa responder.';

        definirOculto('#demo', !mensagem);
        definirTexto('#demo', mensagem);
        definirTexto(
            '#texto-privacidade-pedido',
            pedidoDireto()
                ? 'Ao confirmar, os dados necessários são enviados à hamburgueria para atender o pedido.'
                : 'O link preenche apenas o resumo do pedido. Complete os dados na conversa ou copie o pedido completo e substitua o rascunho.'
        );
        definirTexto(
            '#confirmacao-atendimento',
            pedidoDireto()
                ? 'A equipe da hamburgueria precisa confirmar o atendimento.'
                : 'Seu pedido será confirmado pela hamburgueria pelo WhatsApp.'
        );
        definirTexto(
            '#whatsapp-preenchido',
            pedidoDireto() ? 'Falar com a loja pelo WhatsApp' : 'Enviar pedido pelo WhatsApp'
        );
        if (mensagemPreparada && (!aberto || prepararMensagemPedido() !== mensagemPreparada)) limparPedidoPreparado();
    }

    function iniciarFuncionamento() {
        atualizarFuncionamento();
        setInterval(() => {
            if (document.body.classList.contains('loja-fechada') === lojaAberta()) atualizarFuncionamento();
        }, 1000);

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) atualizarFuncionamento();
        });

        window.addEventListener('focus', atualizarFuncionamento);
    }
    /* 28. ENVIO PELO WHATSAPP */

    /* FINALIZAÇÃO VIA WHATSAPP */

    function prepararMensagemPedido(opcoes) {
        try {
            return mensagemPedido(carrinho, obterDadosPedido(), obterDadosPagamento(), opcoes) || '';
        } catch {
            registrarFalha('preparacao-pedido');
            return '';
        }
    }

    let mensagemPreparada = '';
    let referenciaPreparada = '';
    const limiteUrlWhatsApp = 8192;

    function mensagemParaCompartilhar(mensagem) {
        return 'Código do pedido: ' + referenciaPreparada + '\n\n' + mensagem;
    }

    function exibirCopiaManual(mensagem) {
        const campo = $('#texto-pedido');
        campo.value = mensagem;
        definirOculto('#copia-manual', false);
        campo.focus();
        campo.select();
    }

    function limparPedidoPreparado() {
        mensagemPreparada = '';
        referenciaPreparada = '';
        $('#texto-pedido').value = '';
        definirTexto('#estado-copia', '');
        $('#estado-copia')?.removeAttribute('data-resultado');
        definirOculto('#copia-manual', true);
        definirOculto('#pedido-preparado', true);
    }

    function abrirWhatsApp(destino, janela) {
        try {
            if (!destino) return false;

            janela ??= window.open('about:blank', '_blank');
            if (!janela || janela.closed) return false;

            // Desvincula a janela antes de navegar para o serviço externo.
            janela.opener = null;
            janela.location.replace(destino);
            return true;
        } catch {
            registrarFalha('abertura-whatsapp');
            try {
                janela?.close();
            } catch {
                registrarFalha('fechamento-janela-whatsapp');
            }
            return false;
        }
    }

    function pedidoAtual() {
        if (persistencia.ocupado) {
            aviso('Aguarde a atualização do carrinho e tente novamente.');
            return '';
        }

        persistencia.sincronizarCarrinho(persistencia.lerCarrinhoSalvo());
        if (!lojaAberta() || MODO_DEMO || (!pedidoDireto() && !whatsappConfigurado())) {
            aviso('Revise o carrinho e a disponibilidade da loja antes de preparar o pedido.');
            return '';
        }
        if (!validarDadosPedido(true) || !validarPagamento(true)) return '';

        const mensagem = prepararMensagemPedido();
        if (!mensagem) aviso('Não foi possível preparar o pedido. Revise os itens e tente novamente.');
        return mensagem;
    }

    function pedidoPreparadoAtual() {
        const preparada = mensagemPreparada;
        if (pedidoDireto()) return preparada;
        if (!preparada) return '';
        if (preparada === pedidoAtual()) return preparada;

        limparPedidoPreparado();
        $('#finalizar')?.focus();
        aviso('O pedido mudou. Revise os dados e prepare a mensagem novamente.');
        return '';
    }

    let validando = false;

    function validarAntes(acao, { popup = false, preparado = false } = {}) {
        if (!emHomologacao) return () => acao();
        return async () => {
            if (preparado && pedidoDireto()) return acao();
            if (validando) return;
            const obterMensagem = preparado ? pedidoPreparadoAtual : pedidoAtual;
            const inicial = obterMensagem();
            if (!inicial) return;
            const estado = () => JSON.stringify([...carrinho]);
            const original = estado();
            const janela = popup ? window.open('about:blank', '_blank') : null;
            if (janela) janela.opener = null;
            validando = true;
            try {
                await cotarPublicado(catalogoPublicado.snapshot, carrinho);
                if (obterMensagem() !== inicial || estado() !== original)
                    throw new Error('O carrinho mudou. Valide novamente.');
                await acao(popup ? (janela ?? false) : undefined);
            } catch (error) {
                janela?.close();
                limparPedidoPreparado();
                aviso(error.message);
            } finally {
                validando = false;
            }
        };
    }

    async function confirmarPedidoDireto() {
        if (enviandoPedido) return;
        const mensagem = pedidoAtual();
        if (!mensagem) return;
        const dados = obterDadosPedido();
        const pagamento = obterDadosPagamento();
        if (dados.regiao === 'outros') {
            aviso('Confirme a disponibilidade e a taxa dessa região com a loja antes de pedir.');
            return;
        }
        const entrega = dados.modalidade === 'entrega';
        const formas = { pix: 'pix', credito: 'credit', debito: 'debit', dinheiro: 'cash' };
        enviandoPedido = true;
        atualizarFuncionamento();
        aviso('Registrando o pedido…');
        try {
            const codigo = await registrarPedidoPublicado(catalogoPublicado.snapshot, carrinho, {
                customer: dados.nome,
                phone: telefoneDireto(),
                fulfillment: entrega ? 'delivery' : 'pickup',
                address: entrega
                    ? {
                          city: dados.cidade,
                          region: dados.regiao,
                          street: dados.rua,
                          number: dados.numero,
                          district: dados.bairro,
                          reference: dados.referencia
                      }
                    : null,
                payment: formas[pagamento.forma],
                cash_given_cents:
                    pagamento.forma === 'dinheiro' && pagamento.precisaTroco === 'sim' ? pagamento.valor : null,
                expected_total_cents: pagamento.financeiro.totalCentavos
            });
            aviso(`Pedido ${codigo} registrado. Aguarde a confirmação da loja.`);
            if (prepararMensagemPedido() !== mensagem) return;
            limparPedidoPreparado();
            referenciaPreparada = codigo;
            mensagemPreparada = mensagem;
            definirOculto('#pedido-preparado', false);
            definirTexto(
                '#estado-pedido',
                `Pedido ${codigo} registrado. Aguarde a confirmação da loja. Se precisar falar com a equipe, informe esse código pelo WhatsApp.`
            );
            $('#estado-pedido').focus();
        } catch (error) {
            aviso(error.message);
        } finally {
            enviandoPedido = false;
            atualizarFuncionamento();
        }
    }

    function iniciarWhatsApp() {
        $('#contato-direto')?.addEventListener('input', atualizarFuncionamento);
        const prepararWhatsApp = validarAntes(() => {
            const mensagem = pedidoAtual();
            if (!mensagem) return;
            if (mensagem !== mensagemPreparada) {
                limparPedidoPreparado();
                referenciaPreparada =
                    'WEB-' +
                    Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
                        byte.toString(16).padStart(2, '0')
                    ).join('');
                mensagemPreparada = mensagem;
            }
            definirOculto('#pedido-preparado', false);
            definirTexto('#estado-pedido', 'Pedido preparado. Abra o WhatsApp, revise a mensagem e envie na conversa.');
            $('#estado-pedido').focus();
        });
        $('#finalizar')?.addEventListener('click', () => {
            if (pedidoDireto()) void confirmarPedidoDireto();
            else void prepararWhatsApp();
        });
        $('#whatsapp-preenchido')?.addEventListener(
            'click',
            validarAntes(
                (janela) => {
                    const base = pedidoPreparadoAtual();
                    if (!base) {
                        janela?.close?.();
                        return;
                    }
                    const mensagem = mensagemParaCompartilhar(base);
                    const textoLink = prepararMensagemPedido({ paraLink: true });
                    const url = criarUrlWhatsApp(
                        pedidoDireto()
                            ? 'Olá! Gostaria de falar sobre o pedido ' +
                                  referenciaPreparada +
                                  ', já registrado no cardápio.'
                            : textoLink
                              ? mensagemParaCompartilhar(textoLink)
                              : ''
                    );
                    const extensa = url && url.length > limiteUrlWhatsApp;
                    if (!url || extensa) {
                        janela?.close?.();
                        definirTexto(
                            '#estado-pedido',
                            extensa
                                ? 'Pedido extenso demais para o link. Use Copiar pedido para obter a mensagem completa.'
                                : 'Resumo indisponível. Use Copiar pedido.'
                        );
                        exibirCopiaManual(mensagem);
                        return;
                    }
                    const abriu = abrirWhatsApp(url, janela);
                    definirTexto(
                        '#estado-pedido',
                        !abriu
                            ? 'Não foi possível abrir o WhatsApp. Copie o pedido e abra a conversa pelo aplicativo.'
                            : pedidoDireto()
                              ? 'Use a conversa para falar com a equipe sobre o pedido ' + referenciaPreparada + '.'
                              : 'Confira o resumo e complete os dados na conversa. Para enviar o texto integral, use Copiar pedido e substitua o rascunho.'
                    );
                    if (!abriu) exibirCopiaManual(mensagem);
                },
                { popup: true, preparado: true }
            )
        );

        $('#copiar-pedido')?.addEventListener(
            'click',
            validarAntes(
                async () => {
                    const base = pedidoPreparadoAtual();
                    if (!base) return;
                    const referencia = referenciaPreparada;
                    const mensagem = mensagemParaCompartilhar(base);

                    try {
                        await navigator.clipboard.writeText(mensagem);
                        if (base !== mensagemPreparada || referencia !== referenciaPreparada) return;
                        $('#estado-copia').dataset.resultado = 'sucesso';
                        definirTexto('#estado-copia', 'Pedido copiado.');
                        definirOculto('#copia-manual', true);
                        $('#texto-pedido').value = '';
                    } catch {
                        registrarFalha('copia-pedido');
                        if (base !== mensagemPreparada || referencia !== referenciaPreparada) return;
                        $('#estado-copia').dataset.resultado = 'aviso';
                        definirTexto(
                            '#estado-copia',
                            'Não foi possível copiar automaticamente. Selecione e copie o texto abaixo.'
                        );
                        exibirCopiaManual(mensagem);
                    }
                },
                { preparado: true }
            )
        );

        $('#pedir-hero')?.addEventListener('click', () => {
            if (!lojaAberta()) atualizarFuncionamento();
            else rolarParaCardapio();
        });
    }

    function revalidarPedidoPreparado() {
        if (mensagemPreparada && prepararMensagemPedido() !== mensagemPreparada) limparPedidoPreparado();
    }

    return {
        atualizarResumoPedido,
        atualizarFuncionamento,
        limparDadosPedido,
        limparPedidoPreparado,
        revalidarPedidoPreparado,
        iniciarWhatsApp,
        iniciarDadosPedido,
        iniciarPagamento,
        iniciarFuncionamento
    };
}
