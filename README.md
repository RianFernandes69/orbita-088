# Órbita 088 — versão de teste responsiva

Abra `index.html` pelo Live Server no VS Code. Não substitua a versão original do repositório antes de validar.

## Arquivos
- `index.html`: estrutura e componentes.
- `css/style.css`: estilos organizados, animações e breakpoints revisados.
- `js/produtos.js`: 15 nomes e preços cadastrados previamente. **Descrições e fotos ainda são provisórias**.
- `js/script.js`: carrinho, filtros, busca, animações e modo demonstração.
- `images/`: foto de destaque, mascote e imagem provisória dos produtos.

## Importante
- WhatsApp está em **modo demonstração** e não envia pedidos.
- Valide o site em 320, 360, 375, 390, 430, 768, 1024 e 1440px.
- Verifique abrir/fechar carrinho, adicionar, +/-, remover, limpar, busca e navegação.
- Preços e nomes são os cadastrados no estudo; confirme-os com o cardápio oficial antes de publicar.


## Órbita com efeito de profundidade

A foto original `images/hero-burger.png` já contém o anel laranja estático.
A animação adicionada ao `index.html` faz um ponto de luz percorrer a órbita:
na metade dianteira ele brilha sobre o hambúrguer; na metade traseira,
uma máscara SVG o oculta enquanto passa por trás do lanche.
Isso produz um efeito de profundidade sem modificar a fotografia.
O efeito foi calibrado visualmente para a imagem 900 × 472 fornecida.
Para usar uma nova foto, será necessário recalibrar o caminho SVG.

O movimento respeita `prefers-reduced-motion` e não interfere no carrinho.


### Atualização visual V5
Cards de altura uniforme e novas imagens ilustrativas para ambas as categorias de adicionais.


## V7 — Personalização pelo carrinho

Os cards mostram fotografias ilustrativas, nome, descrição completa e preço inicial.
Opções de porção, pão, tamanhos de suco e versões de bebidas são selecionadas no carrinho.
A troca da opção recalcula o subtotal e o total automaticamente.
A finalização de pedidos pelo WhatsApp permanece DESABILITADA no modo demonstração (`MODO_DEMO = true`).
Antes de usar comercialmente, confirme dados do cardápio e altere a configuração apenas após os testes.
