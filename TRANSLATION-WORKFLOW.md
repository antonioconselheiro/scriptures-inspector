# Tradução de um livro: roteiro para agentes

Este roteiro evita retrabalho: primeiro estabilize a segmentação e os léxicos
de **todo o livro**; em seguida, identifique as palavras de Deus em cada texto
antigo; depois relacione os textos e prepare a tradução; por fim, aplique
variações em cada ponto traduzido. Ideias para variações podem ser registradas
como sugestões desde o início, sem antecipar sobrescrições.

## 0. Preparar e identificar o livro

O projeto, os códices, os textos de origem, o livro e os alvos precisam estar
configurados na aplicação antes de usar os comandos abaixo. O CLI não cria
projetos, fontes, códices ou livros. Confirme seus identificadores:

```sh
si list-books --project PROJETO
si list-sources --project PROJETO
si list-targets --project PROJETO
```

Para aproveitar configurações existentes de outro livro da mesma fonte:

```sh
si import-book-config --project PROJETO --target FONTE --book LIVRO --from-book LIVRO_ORIGEM
```

Padrões, léxicos e sugestões são importados sem substituir nomes ou apagar
sugestões de variações existentes. Consulte `si help import-book-config` e o
README para as opções e a política de conflitos.

Nos exemplos seguintes, substitua `PROJETO`, `FONTE`, `LIVRO`, capítulo,
versículo, índices e valores pelos dados reais. Faça cópia de segurança antes de
operações destrutivas. Os índices de segmento e span começam em zero.

## 1. Estabilizar padrões e léxicos do livro inteiro

Leia os segmentos, configure padrões globais ou contextuais conforme necessário
e associe os valores lexicais a raízes, prefixos e sufixos. Valores lexicais
podem conter a metalinguagem do projeto, incluindo pipes e parênteses;
verifique o significado contextual, não apenas a existência de texto.

```sh
si list-patterns --project PROJETO --target FONTE --book LIVRO
si read-lexical --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si set-pattern 'FORMA' prefix --project PROJETO --target FONTE --book LIVRO
si set-distinct-pattern 'CONTEXTO' suffix 'FORMA' --scope word --project PROJETO --target FONTE --book LIVRO
si set-lexical 'TERMO' root 'VALOR' --project PROJETO --target FONTE --book LIVRO
si set-lexical 'TERMO' prefix 'VALOR' --project PROJETO --target FONTE --book LIVRO
si list-lexicals --project PROJETO --target FONTE --book LIVRO
si count-pending-lexicals --project PROJETO --target FONTE --book LIVRO
si list-pending-lexicals --project PROJETO --target FONTE --book LIVRO --chapter 1
```

Repita para os capítulos e morfemas necessários; confira inclusive termos não
identificados como pendentes. Mudanças em regras e segmentação podem afetar
todo o livro e invalidar índices e associações já criadas. Termine e revise
esta etapa antes de depender da estrutura para traduzir.

Se surgir uma ideia poética, crie a variação e registre a sugestão já agora:

```sh
si add-variations 'NOME' --project PROJETO --target FONTE --book LIVRO
si list-variations --project PROJETO --target FONTE --book LIVRO
si add-variation-suggestion 'ORIGINAL' 'SUGESTÃO' --project PROJETO --target FONTE --book LIVRO --variation UUID
si list-registered-variation-suggestions --project PROJETO --target FONTE --book LIVRO --variation UUID
```

Copie o UUID retornado. Cada par pertence à variação daquele livro; é possível
registrar vários destinos para a mesma origem. O termo original deve coincidir
com o texto serializado da associação, sem seu índice numérico inicial.

## 2. Identificar palavras de Deus nos textos antigos

Antes de criar as relações interlineares, revise os versículos de cada texto
antigo e, quando apropriado, marque seus próprios segmentos como **Word of
God**. Faça isso separadamente para cada fonte: uma tradução antiga que será
relacionada a outro texto pode empregar termos próprios para harmonizar sua
tradução e, por isso, precisar de marcações próprias além das que vier a
herdar. Não suponha que as duas versões tenham as mesmas palavras ou a mesma
segmentação.

Use `read-lexical` para identificar os índices de segmento de cada fonte e
`read-metadata` para conferir as marcações registradas. Os índices são
baseados em zero e as marcações pertencem ao versículo e à fonte indicados:

```sh
si read-lexical --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si set-word-of-god --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --segments 0,1
si read-metadata --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si remove-word-of-god --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --segments 0,1
```

Repita usando o identificador da outra fonte antiga em `--target` e os índices
de seus próprios segmentos. Se necessário, `clean-word-of-god` remove todas as
marcações desse versículo na fonte selecionada, preservando os demais
metadados. Depois de criar as associações, confira também as marcações herdadas
dos textos relacionados; elas complementam as marcações próprias e dependem
das relações efetivamente estabelecidas.

## 3. Relacionar originais e preparar a tradução

Com os léxicos estabilizados, relacione os textos originais na interface
interlinear. O CLI atual permite **consultar** ou limpar essas associações,
mas não criá-las nem editá-las; não substitua esse passo por uma suposição de
que `read-interlinear` grava dados.

```sh
si read-interlinear --project PROJETO --target ALVO_INTERLINEAR --book LIVRO --chapter 1 --verse 1
```

Em paralelo, para cada versículo, derive a tradução dos léxicos, personalize o
texto, confira os spans e ligue cada span ao segmento original adequado:

```sh
si derivate-translation-from-lexical --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si set-translation 'TEXTO PERSONALIZADO' --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si list-translation-spans --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si list-scriptures --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
si set-translation-size --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --span 0 --size 5
si set-translation-scripture --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --span 0 --scripture '0-TERMO'
si read-translation --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1
```

Use os valores reais retornados por `list-scriptures`. Tamanhos são unidades
UTF-16, não caracteres visuais. A derivação sobrescreve texto e metadados do
versículo; alterar texto ou tamanhos pode deslocar spans sem mover as
sobrescrições de variação. Revise as associações antes de aplicar variações.

## 4. Coroar cada versículo com variações

Após concluir a tradução personalizada e suas associações **daquele
versículo**, consulte as sugestões de cada span e escolha a sobrescrição
apropriada. Não é necessário aguardar a tradução do livro inteiro. Uma
sugestão não aplica nenhuma variação por si só; cada sobrescrita é localizada.

```sh
si list-variation-suggestions --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --span 0 --variation UUID
si set-variation-value 'VALOR' --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --span 0 --variation UUID
si read-translation --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --variations UUID
si remove-variation-value --project PROJETO --target FONTE --book LIVRO --chapter 1 --verse 1 --span 0 --variation UUID
si remove-variation-suggestion 'ORIGINAL' 'SUGESTÃO' --project PROJETO --target FONTE --book LIVRO --variation UUID
```

Um valor não vazio associado à origem também vira sugestão para usos futuros;
remover uma sobrescrita não apaga a sugestão e vice-versa. Para opções completas
e detalhes das operações consulte `si help COMANDO` e o README do projeto.
