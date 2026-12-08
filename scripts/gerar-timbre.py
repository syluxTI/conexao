#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GERA O TIMBRE DO PDF DO PEOPLE ANALYTICS a partir do papel timbrado oficial.

    python scripts/gerar-timbre.py "Papel Timbrado - Brl Educação_cor.pdf"

Escreve `frontend/src/modules/people/timbre.ts`. O arquivo gerado é versionado
— ninguém precisa deste script para rodar o portal; ele existe para o dia em
que o timbre mudar, para a mudança não virar arqueologia.

Dependência (só para rodar ESTE script, não o projeto):

    python -m venv .venv && .venv/Scripts/pip install pymupdf

── Por que SVG, e não PNG ──────────────────────────────────────────────────
O timbre é vetor puro: nenhuma imagem embutida, só caminhos e texto. Exportado
como SVG com o texto convertido em caminho, ele não depende de fonte instalada,
sai nítido em qualquer resolução de impressão e ocupa ~105 KB — menos que um PNG
de 150 dpi da mesma folha, que ainda por cima borraria o texto do rodapé.

── O que muda, e por quê ───────────────────────────────────────────────────
O timbre foi desenhado para PAPEL BRANCO e o relatório é escuro (o mesmo tema
escuro do portal). Três peças precisam de ajuste, e só três.

Duas sumiriam, porque são tinta quase preta pousada DIRETO no papel:

    1. a marca "Brl Educação" do topo (#222629 → vira `--ink`);
    2. a linha do CNPJ, abaixo da tarja do pé (#222629 → vira `--biz`).

A terceira é a marca-d'água do miolo, que vai ao contrário: ela não some, ela
GRITA (ver `OPACIDADE_MARCA_DAGUA`).

TODO O RESTO FICA INTACTO, e é de propósito: a faixa amarela do topo, a tarja
escura com "Eleve o seu nível." e a faixa amarela do rodapé com os contatos já
carregam o próprio fundo, então funcionam no escuro exatamente como no branco.
Recolorir por regra geral (inverter tudo, por exemplo) estragaria o amarelo da
marca e acenderia a tarja do rodapé.

Quem decide o que é o quê é a ÂNCORA VERTICAL da peça, em pontos de página
(topo = 0): acima de 100 é o cabeçalho, abaixo de 806 é a linha do CNPJ, e o
meio — onde vivem a tarja e os ícones de contato, também #222629 — não se toca.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    import pymupdf
except ImportError:  # pragma: no cover - mensagem de uso
    sys.exit('pymupdf não instalado: python -m pip install pymupdf')

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / 'frontend' / 'src' / 'modules' / 'people' / 'timbre.ts'

ALTURA_A4 = 841.89
"""Altura da folha em pontos. É o eixo do transform de página do SVG."""

TINTA_ESCURA = '#222629'
"""O quase-preto do timbre: marca do topo, tarja do pé, ícones e CNPJ."""

INK = '#e8ebf6'
"""`--ink` do tema escuro — o texto principal."""

BIZ = '#b4bcd4'
"""`--biz` do tema escuro — o texto secundário."""

CINZA_MARCA_DAGUA = '#d9dbda'
"""O traço da marca-d'água do miolo — o asterisco gigante."""

OPACIDADE_MARCA_DAGUA = '.14'
"""
O PESO da marca-d'água no escuro.

Ela é um fantasma de propósito: no papel branco, #d9dbda sobre #ffffff dá
contraste de 1,1:1 — mal se vê, e é esse o efeito pretendido. Sobre o canvas
escuro o MESMO cinza dá quase 13:1, e o asterisco deixa de ser marca-d'água
para virar um desenho de linhas atravessando os cartões do relatório.

14% devolve o fantasma: o traço cai para algo perto de #1f2433 sobre o fundo,
contraste parecido com o que ele tem no original. Conservar o hex aqui seria
conservar o número e perder a intenção.
"""

ACIMA_DE = 100.0
"""Abaixo deste Y (em pt, topo = 0) está só o cabeçalho."""

ABAIXO_DE = 806.0
"""Acima deste Y está a tarja do rodapé; abaixo, só a linha do CNPJ."""


def ancora_y(tag: str) -> float:
    """
    O Y da peça em coordenadas de página, com o topo em 0.

    O SVG do MuPDF põe o sistema de coordenadas no `transform` de cada peça. São
    duas formas, e elas se leem diferente:

      `matrix(1,0,0,-1,0,841.89)` → o flip da PÁGINA inteira. A posição real
      está dentro do `d`, em espaço invertido: o Y de página é `841.89 - maiorY`.

      `matrix(a,0,0,-a,e,f)` → a peça já vem transladada, e `f` é o Y de página.
    """
    m = re.search(r'transform="matrix\(([-\d.,\s]+)\)"', tag)
    if not m:
        return -1.0
    partes = [float(v) for v in m.group(1).split(',')]
    e, f = partes[4], partes[5]
    if abs(e) > 0.01 or abs(f - ALTURA_A4) > 0.01:
        return f
    d = re.search(r'\sd="([^"]+)"', tag)
    if not d:
        return -1.0
    numeros = [float(v) for v in re.findall(r'(?<![\d.-])(\d+\.?\d*)', d.group(1))]
    return ALTURA_A4 - max(numeros) if numeros else -1.0


def recolorir(svg: str) -> tuple[str, dict[str, int]]:
    """Troca a tinta das duas peças que sumiriam no escuro. Conta o que mudou."""
    contas = {'cabecalho': 0, 'cnpj': 0, 'intactos': 0}

    def peca(m: re.Match[str]) -> str:
        tag = m.group(0)
        if f'fill="{TINTA_ESCURA}"' not in tag:
            return tag
        y = ancora_y(tag)
        if 0 <= y < ACIMA_DE:
            contas['cabecalho'] += 1
            return tag.replace(f'fill="{TINTA_ESCURA}"', f'fill="{INK}"')
        if y > ABAIXO_DE:
            contas['cnpj'] += 1
            return tag.replace(f'fill="{TINTA_ESCURA}"', f'fill="{BIZ}"')
        contas['intactos'] += 1
        return tag

    return re.sub(r'<(?:use|path)[^>]*/?>', peca, svg), contas


CABECALHO = """/*
 * O TIMBRE DO RELATÓRIO — GERADO, NÃO ESCRITO À MÃO.
 *
 * Fonte: `{origem}`, na raiz do repositório.
 * Gerador: `scripts/gerar-timbre.py` — leia o cabeçalho dele antes de mexer
 * aqui; nada neste arquivo é editado na mão.
 *
 * É o papel timbrado oficial, em vetor, com três ajustes para o tema escuro do
 * relatório: a marca do topo e a linha do CNPJ CLAREIAM (são tinta quase preta
 * pousada direto no papel, e sumiriam no fundo escuro), e a marca-d'água do
 * miolo perde peso para 14% (o cinza dela é um fantasma no branco e seria um
 * desenho de linhas no escuro).
 *
 * As faixas amarelas, a tarja do rodapé e os contatos estão byte a byte como no
 * original: eles já carregam o próprio fundo.
 *
 * Mora num módulo só dele porque é grande (~105 KB) e serve a UM botão: o
 * `baixarPdf` o carrega por import dinâmico, e ele não entra no pacote de quem
 * só abre o portal.
 */

/** O papel timbrado inteiro, em SVG, pronto para o fundo do relatório. */
export const TIMBRE_SVG = `"""


def main() -> None:
    origem = Path(sys.argv[1] if len(sys.argv) > 1 else 'Papel Timbrado - Brl Educação_cor.pdf')
    if not origem.exists():
        sys.exit(f'não achei o timbre em {origem}')

    doc = pymupdf.open(origem)
    if doc.page_count != 1:
        sys.exit(f'o timbre tem {doc.page_count} páginas; esperava 1')
    pagina = doc[0]
    if abs(pagina.rect.height - ALTURA_A4) > 1:
        sys.exit(f'o timbre não é A4 retrato: {pagina.rect}')

    svg, contas = recolorir(pagina.get_svg_image(text_as_path=True))
    if contas['cabecalho'] == 0 or contas['cnpj'] == 0:
        sys.exit(f'nada recolorido ({contas}) — o desenho mudou, confira as âncoras')

    marca = f'fill="{CINZA_MARCA_DAGUA}"'
    if marca not in svg:
        sys.exit("não achei a marca-d'água — o desenho do timbre mudou")
    svg = svg.replace(marca, f'{marca} fill-opacity="{OPACIDADE_MARCA_DAGUA}"')

    # O SVG entra num template literal do TS: não pode trazer crase nem ${.
    if '`' in svg or '${' in svg:
        sys.exit('o SVG tem crase ou ${ — escape antes de gerar o módulo')

    SAIDA.write_text(
        CABECALHO.format(origem=origem.name) + svg.strip() + '`\n',
        encoding='utf-8',
    )
    print(f'{SAIDA.relative_to(RAIZ)} — {len(svg) / 1024:.0f} KB, recolorido {contas}')


if __name__ == '__main__':
    main()
