# Registro de sugestões lexicais

## Escopo e leitura deste registro

Este documento reúne as chaves que a CLI ainda reporta como pendentes em
Gênesis 3 nos quatro alvos trabalhados, além de sugestões para uma revisão
posterior da morfologia. As contagens foram obtidas com `list-pending-lexicals`
para o capítulo 3:

| Idioma/alvo | Ocorrências pendentes | Chaves distintas |
|---|---:|---:|
| Hebraico — Stuttgartensia | 52 | 45 |
| Samaritano — Pentateuco Samaritano | 45 | 41 |
| Grego — Septuaginta | 1 | 1 |
| Geʽez — Mashafa Qeddus | 89 | 79 |

As formas abaixo são as **chaves normalizadas que a CLI retorna depois da
segmentação atual**. Portanto, uma chave pendente nem sempre é um lexema
completo: pode ser um fragmento causado por uma regra de prefixo/sufixo, uma
forma cuja segmentação ainda precisa ser revista ou um nome próprio mantido
deliberadamente sem valor. Os versículos indicam onde a chave aparece; uma
mesma chave pode ocorrer mais de uma vez.

Não são propostas definições lexicais para as formas listadas. O objetivo é
facilitar uma revisão humana posterior sem preencher sentidos que ainda não
foram confirmados.

## Formas ainda pendentes

### Hebraico — Stuttgartensia

```text
v. 3: תגע
v. 5: אכלכם, נפקח, עיניכם, יתם, דעי
v. 7: תפקחנה, עיני, עירמם, ם
v. 8: מתהלך, תחבא
v. 9: איכה
v. 11: מי, גיד, צויתיך
v. 12: נתתה, נתנה, י
v. 13: עשית, שיאני
v. 14: מי, עשית, תלך
v. 15: נך, תשופנ, ס
v. 16: ס, רנך, תלדי, נים, ך
v. 17: שמעת, ל, צויתיך, תאכלנה
v. 18: ץ, תצמיח, אכלת
v. 19: חם, ממנה, קחת, תשוב
v. 20: חוה
v. 21: שתו
v. 22: ן, ד
v. 24: ט, ס, מתהפכת
```

**Pontos para revisar**

- `חוה` no v. 20 é o nome de Eva nesse contexto; foi deixado sem valor, de
  acordo com a orientação de não lexicalizar nomes pessoais.
- Chaves muito curtas como `ם`, `י`, `ס`, `ך`, `ל`, `ץ`, `ן`, `ד` e `ט`
  merecem inspeção com `read-lexical` antes de qualquer definição. Podem ser
  resíduos de segmentação, e não lexemas independentes.
- Formas como `אכלכם`, `עיניכם`, `עירמם`, `תפקחנה` e `תאכלנה` são candidatas a
  uma conferência de morfologia flexional e pronominal. Não se recomenda criar
  regra global apenas com base nestas ocorrências: confirme primeiro o corte
  e a correspondência entre cada afixo e os valores já cadastrados.

### Samaritano — Pentateuco Samaritano

```text
v. 3: TG<
v. 5: >KLKM, NPQX, <JNJKM, JTM, D<J
v. 7: TPQXNH, <JNJ
v. 8: MTHLK, TXB>
v. 11: MJ, GJD, YWJTJK
v. 12: NTTH, NTNH, J
v. 13: <FJTJ, CJNJ
v. 14: MJ, <FJT, TLK
v. 15: NK, TCWPN
v. 16: RJWNJK, TLDJ, NJM, K
v. 17: L, YWJTJK, T>KLNH, MJ
v. 18: Y, TYMJX, >KLT
v. 19: XM, MMNH, QXT, TCWB
v. 20: XWH
v. 21: CTW
v. 22: N, D
v. 24: XV, MTHPKT
```

**Pontos para revisar**

- `XWH` no v. 20 é o nome de Eva e foi mantido sem valor.
- Chaves de uma letra (`J`, `K`, `L`, `Y`, `N`, `D`) não devem receber sentido
  lexical sem verificar a segmentação no contexto. Em particular, confira se
  são morfemas que deveriam estar ligados à palavra vizinha ou se pertencem a
  uma forma consonantal completa.
- Formas terminadas em `K`/`KM` e formas verbais como `TPQXNH`, `TLDJ` e
  `T>KLNH` podem justificar revisão de sufixos pronominais ou marcas verbais
  específicas. São apenas candidatas para comparação com padrões já existentes,
  não propostas de regras novas automáticas.

### Grego — Septuaginta

```text
v. 20: Ζωή
```

`Ζωή` é o nome próprio Eva nessa ocorrência. Foi deixado sem definição; não há
outro lexema pendente no capítulo segundo a CLI. O alvo grego segue a opção
metodológica de lexicalizar a palavra integral, sem separar prefixos e
sufixos. Assim, não há recomendação de acrescentar padrões morfológicos gregos
com base neste levantamento.

### Geʽez — Mashafa Qeddus

```text
v. 5: ልዑ
v. 6: ያጤይቅ, በል, ዐት, ዑ
v. 10: ቃለከ, ንሶሱ
v. 11: አይድዐከ, ዕራቅከ, ላዕከ, ንተ, ከላእኩከ
v. 12: ሀብከ, ሀበተ, ላዕኩ
v. 13: ላዕኩ, ንተኑ, ገበርኪ
v. 14: ገበርክዮ, ርግምተ, እንግድዓኪ, ሑሪ, ብልዒ,
     መዋዕለ, ሕይወትኪ
v. 15: አስተፃርር, ማእከሌኪ, ርእኪ, ርኣ, ርእሰኪ,
     አንቲ, ዕቀቢ
v. 16: አብዝኆ, አበዝኆ, ሐዘንኪ, ሥቃይኬ, ሐዘን,
     ዲ, ሊደኪ, ምትኪ, ምግባኢኪ, ቀንየኪ
v. 17: ሰማዕከ, ብእሲትከ, አዘዝኩከ, ትኩን, ተግባርከ,
     ሕይወትከ
v. 18: አሥዋክ, አሜከላ, ብቈልከ
v. 19: ሃፈ, ገጽከ, ኅብስተከ, ትገብ, መሬትከ,
     ኔሃ, ፃእከ
v. 20: ሰመያ, ስመ
v. 21: አዕዳለ, ማእስ, አልበሶ
v. 22: ኔነ, ዮጊ, ያሌዕል, ነሥ, ዕ
v. 23: አውፅኦ, እግዚ, ትድላ, ፅአ
v. 24: አውጽኦ, አኅደሮ, ትፍሥሕት, ሱራፌል,
     )ኪሩቤል, ትትመየጥ, ዕቀቡ, ፍኖተ
```

**Pontos para revisar**

- A ocorrência de `ሰመያ` no v. 20 está no contexto da nomeação de Eva; confirme
  se é a forma nominal pretendida na fonte antes de atribuir valor. `ስመ`
  aparece no mesmo versículo e também exige confirmação contextual.
- Algumas chaves podem ser fragmentos, não lexemas: `በል`/`ዐት`/`ዑ` no v. 6;
  `ሃፈ`, `ገጽከ`, `ኅብስተከ` e `ትገብ` no v. 19; `ነሥ`/`ዕ` no v. 22; e
  `እግዚ` no v. 23. Leia a forma segmentada inteira antes de registrar
  significados.
- As formas com parênteses ou colchetes editoriais precisam de atenção
  particular: `)ኪሩቤል` no v. 24 e as palavras entre colchetes na fonte podem
  não corresponder diretamente à grafia normalizada esperada pela regra.

## Sugestões morfológicas para avaliação

Estas sugestões **não foram aplicadas**. O passo seguro é examinar cada
ocorrência com `read-lexical`, comparar com outras ocorrências já resolvidas e
então decidir se a regra deve ser global, contextual por segmento ou contextual
por palavra.

### Geʽez: candidatos mais úteis para investigar

- **`ከ`**: aparece no fim de formas como `ላዕከ`, `ዕራቅከ`, `ሀብከ`,
  `ብእሲትከ`, `ተግባርከ` e `ገጽከ`. Vale verificar se é o mesmo sufixo
  pronominal em cada forma e se seu valor corresponde aos sufixos já
  cadastrados.
- **`ኪ`**: ocorre, entre outras, em `ገበርኪ`, `ሕይወትኪ`, `ማእከሌኪ`,
  `ርእሰኪ` e `ምግባኢኪ`. Pode ser uma marca pronominal consistente; confirme
  gênero, pessoa e limites morfológicos antes de decidir o valor.
- **`ኩ`**: surge em formas como `ላዕኩ` e `አዘዝኩከ`. Avalie a separação de
  terminações verbais e de pronomes enclíticos sem assumir que toda ocorrência
  de `ኩ` deve ser separada do mesmo modo.
- **Formas flexionadas completas**: antes de dar valor a terminações isoladas,
  verifique se a raiz restante é válida. Isso é especialmente importante para
  `በል` e `ዐት` no v. 6 e para as formas verbais dos vv. 19, 22–24.
- Evite transformar uma terminação candidata em padrão global até confirmar
  que ela não captura parte de outro lexema. As segmentações inesperadas de
  verbos observadas durante o trabalho mostram que a sobreposição de padrões
  pode deixar raízes artificiais.

### Hebraico e Samaritano: revisão de terminações e resíduos

- Compare os resíduos de uma letra dos dois alvos nos mesmos versículos. Como
  o texto samaritanico é apresentado em transliteração consonantal, a
  correspondência visual com o hebraico não garante que o corte esteja
  correto.
- Reexamine primeiro formas em que a CLI deixou uma palavra longa sem
  segmentação (`אכלכם`, `עיניכם`, `עירמם`; `>KLKM`, `<JNJKM`). Só depois decida
  se há um sufixo pronominal identificável e se ele já existe como padrão em
  outras palavras.
- Confirme `ם`/`ס`/`ץ` no hebraico e as chaves de uma letra no samaritanico
  antes de criar entradas lexicais. São bons indicadores de que a segmentação
  pode precisar de correção, não evidência suficiente de lexemas.
- Prefixos de conjunção e preposição já recorrentes nos padrões existentes não
  precisam ser duplicados. Para novas propostas, prefira uma regra contextual
  estreita e confira o resultado na leitura lexical antes de generalizar.

### Grego: preservar o modelo integral

- Não há indicação, neste capítulo, de que a abordagem precise ser alterada:
  a única pendência é um nome próprio. Mantenha a definição integral das formas
  gregas conforme a metodologia adotada, sem criar prefixos e sufixos
  morfológicos para este alvo.

## Observações sobre o procedimento

1. **A contagem é de ocorrências, não apenas de palavras únicas.** As 89
   ocorrências geʽez, por exemplo, correspondem a 79 chaves distintas. Uma
   mesma chave pode ocorrer em mais de um versículo.
2. **Pendência lexical não é sinônimo de lexema conhecido sem tradução.** A
   segmentação vem antes da interpretação; uma chave curta pode ter sido
   criada por uma divisão inadequada.
3. **Regras contextuais são preferíveis quando o corte não é universal.** O
   escopo `segment` trata uma forma segmentada específica; o escopo `word`
   trata a palavra inteira de origem. No Geʽez, sinais editoriais na própria
   palavra podem afetar a correspondência da regra.
4. **Não preencher nomes pessoais como se fossem lexemas comuns.** As formas
   dos vv. 20 foram preservadas sem valor nos alvos em que a ocorrência é
   claramente o nome de Eva.
5. **Manter um valor em branco é uma decisão válida.** Quando a forma é
   ambígua, a segmentação é incerta ou não há segurança suficiente sobre o
   sentido, é melhor registrar a questão para revisão do que criar um valor
   apenas para reduzir a lista de pendências.

## Referência operacional

Os resultados foram levantados com `list-pending-lexicals` e conferidos com
`read-lexical`. Para continuar a revisão, consulte a seção de morfologia e
léxico do [README.md](./README.md), especialmente os comandos
`list-patterns`, `set-distinct-pattern`, `read-lexical` e `set-lexical`.
