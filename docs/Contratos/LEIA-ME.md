# Modelos de Contrato e NDA

Os arquivos **não ficam mais aqui**. Eles vivem em:

```
frontend/src/modules/cadastro/modelos/contrato.docx
frontend/src/modules/cadastro/modelos/nda.docx
frontend/src/modules/cadastro/modelos/distrato.docx
```

Precisam estar dentro de `frontend/src` porque o Vite os publica como ativo com
hash, e a tela os baixa no clique de "Gerar .docx".

Uma cópia só, de propósito: dois arquivos iguais em pastas diferentes viram um
desatualizado e outro em uso, e ninguém descobre até sair um contrato com o
texto velho.

## Ao trocar um modelo

1. Substitua o arquivo em `frontend/src/modules/cadastro/modelos/`.
2. Rode `npm test`.
3. Se o modelo ganhou um marcador novo, ele precisa de valor em
   `frontend/src/modules/cadastro/documentos.ts` — senão a geração falha.

Falhar é o comportamento certo: o motor (`frontend/src/shared/lib/docx.ts`)
**recusa gerar** se sobrar qualquer `{{MARCADOR}}` sem valor, e diz qual foi.
Um contrato impresso com `{{CPF}}` no meio é muito pior do que um botão que não
funciona.

## Cuidado ao editar no Word

Cada `{{MARCADOR}}` tem de caber inteiro num único trecho de texto. Ao salvar, o
Word às vezes parte uma palavra em pedaços internos (revisão, corretor
ortográfico) — e aí a substituição não acha o marcador. Quando isso acontece a
geração falha nomeando o marcador; o conserto é apagá-lo e reescrevê-lo à mão,
de uma vez só, dentro do Word.

## Frase partida em dois parágrafos

O modelo do contrato tinha, em cinco lugares, uma frase só quebrada em dois ou
três parágrafos — no Word parecem quebras de linha inocentes, mas cada uma vira
um parágrafo de verdade, e o documento sai com linhas curtas soltas no meio do
texto justificado.

Ao editar um modelo, use **Enter só entre parágrafos**. Para quebrar visualmente
dentro de um, use Shift+Enter.

O mesmo vale para rótulos: o modelo dizia *"prestação de serviços de"* e logo
abaixo *"Cargo: {{CARGO}}"*. O rótulo repete o que a frase já disse. Hoje o
marcador entra no meio da própria frase.

## "&" no texto — o incidente de 28/08/2026

A descrição do cargo da Cibele dizia *"alinhando o T&D às competências"*. Aquele
`&` foi cru para dentro do `word/document.xml`, e `&` cru é XML inválido. O Word
e o LibreOffice abrem assim mesmo, **em recuperação**, e mostram só até o ponto
do erro: o contrato saía com as primeiras páginas e nada depois, sem erro nenhum
na tela. O download parecia ter dado certo.

Duas coisas mudaram:

1. As atribuições agora chegam ao motor **como lista de itens**, e não como XML
   já montado — quem escapa é o motor. Antes elas passavam por uma porta "sem
   escape" que existia para injetar os parágrafos, apoiada na premissa de que
   *"o que o usuário digita nunca entra por aqui"*. Entrava: os itens saem de
   `job_descriptions.dia_a_dia`.
2. O motor **confere se o XML ficou válido** antes de fechar o pacote, e recusa
   gerar se não ficou. É a rede irmã da que já barra `{{MARCADOR}}` sobrando.

Nada a fazer nos modelos por causa disso — `&`, `<` e `>` podem aparecer à
vontade nas descrições de cargo.

## O ano do NDA

O modelo traz `Nº {{NUMERO}}/2026`, com o ano fixo no texto. O portal substitui
o par inteiro pelo número e pelo ano de verdade, então não é preciso reeditar o
arquivo na virada do ano.

## Os que ainda faltam

O sistema antigo também gera **Termo de Recesso Antecipado** e **Termo de Mínimo
Garantido**, e as duas abas existem no portal, vazias. Faltam os modelos: quando
eles chegarem, é só pô-los na pasta acima — o motor e os formatadores já estão
prontos, e os marcadores que eles usam (`{{NOME}}`, `{{CPF}}`, `{{CARGO}}`,
`{{SETOR}}`, `{{DATA_ADMISSAO}}`, `{{DATA_EXTENSO}}`) já têm de onde sair.
