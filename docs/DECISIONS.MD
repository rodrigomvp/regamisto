# DECISIONS.md — regamisto

Racional e decisões de design do projeto. O CLAUDE.md diz **o que** fazer; este
documento diz **porquê**. Lê-se quando há dúvidas sobre uma escolha ou quando se
pondera mudá-la.

---

## Âmbito: aconselhar, não atuar

A ideia original era ajustar a pressão da água em tempo real conforme o vento.
Foi abandonada como mecanismo físico, por três razões:

1. **Mecânica.** A pressão de um canhão é dada pela bomba/variador e por todo o
   sistema de carretel, com enorme inércia hidráulica. Modular a pressão ao ritmo
   da rotação do canhão (segundos) não é realista.
2. **Não resolve o problema.** Subir a pressão repõe o *alcance* mas não a
   *uniformidade*: aumenta o caudal (mais água naquele lado) e afina as gotas
   (mais deriva). E o vento de través — o caso real dominante — não se corrige
   com pressão, só com geometria (setor/trajetória).
3. **Patente e custo.** O ajuste de alcance/pressão por vento já está coberto por
   patente ao nível dos pivots, e exigiria hardware (sensores, atuadores) e
   validação de campo cara.

**Decisão:** o produto é software de **apoio à decisão**. Modela o footprint
distorcido e diz ao agricultor *quando* regar e *com que setup*, sem tocar na
máquina. A intuição original (contra o vento precisa de mais força) é correta,
mas é sobre o *esforço para lá chegar*, não sobre *quanta água lá fica*.

## Física do footprint (porque o crescente é o que é)

O que importa não é para onde a água é lançada, é onde **aterra**. O canhão roda
e atira em todo o setor; o mapa é o somatório dos pontos de queda.

- Gota lançada **contra o vento** (barlavento): o vento trava-a e empurra-a de
  volta -> aterra **curto**. O lado de onde o vento sopra fica a seco.
- Gota lançada **a favor** (sotavento): o vento leva-a **mais longe** -> esse lado
  acumula água.

Daí o footprint de uma passagem isolada ser um **crescente com a "boca" (zona
seca) virada para o lado de onde o vento vem**. Analogia: urinar contra o vento —
a água volta para trás, não vai longe para a frente.

## O modelo de deriva (abstração)

Trata-se o padrão como partículas. Cada elemento que cairia em `(r, theta)` sem
vento desloca-se por `Delta(r) = kappa*(r/R0)^p * w*w_hat`.

- Da balística (`t ~ sqrt(r)`) sairia `p = 0.5`. Mas **`p` fica livre na
  calibração** porque há um efeito contrário: as gotas *finas* (que sem vento
  caem perto) são as que mais derivam, por terem pouca inércia. Os dois efeitos
  cancelam-se parcialmente; modelar a distribuição de tamanhos de gota
  explicitamente é trabalho de v2.
- `R0` vem **das tabelas do fabricante**, nunca da balística sem arrasto, que
  sobrestima o alcance ~2x (o arrasto das gotas é dominante).
- A intensidade `I(r) = Q*g(r)/(Phi*r)` tem o fator **`1/r`** porque a mesma água
  de um anel se reparte por uma circunferência maior à medida que `r` cresce.
  É o que explica o centro encharcado e a periferia curta mesmo sem vento.

## Validação física (feita)

Sequência usada e resultados:

1. Com espaçamento irreal (S=23 m) o CU dava ~98% e o mapa saturava — **ponto de
   operação irrealista**, não um modelo perfeito.
2. Com S realista (45-53 m) e vento 8-11 m/s: **CU caiu para 67-75%, DU ~0.5-0.7**,
   gama realista de um canhão em vento forte; surgiram as faixas secas/encharcadas.
3. A **vista de passagem isolada** mostrou o crescente, com a boca virada para o
   lado de onde o vento vem. Sentido correto.
4. **Teste dos ângulos:** ao varrer a direção (90, 180, ...), o crescente roda a
   acompanhar, com a boca sempre oposta à seta do vento -> a conversão de direção
   está certa em qualquer ângulo, não só por sorte a 90.
5. **Vento 0** -> passagem isolada simétrica (sem distorção).
6. Coerência interna confirmada: `perda = 0.10 + 0.03*w` bate nos cartões
   (3 m/s -> 19%, 8 m/s -> 34%, 9 m/s -> 37%, teto 40%); aplicação média cai
   quando S sobe (conservação de água).

Conclusão para o relatório: *modelo de deposição validado fisicamente —
encurtamento a barlavento, alongamento a sotavento, distorção coerente com a
direção, CU/DU na gama realista sob vento forte — com 61 testes de unidade.*

## Lógica das janelas

Uma hora boa = rega uniforme **e** sem desperdício. Dois modos de falha:
uniformidade (vento deforma o padrão) e perda WDEL (vento+calor arrastam/evaporam
a água).

- **Nível simples** (limiar de velocidade de vento) é um proxy de v1, mas é cego
  à direção e às perdas: não distingue 4 m/s alinhado (ok) de 4 m/s de través (mau).
- **Nível baseado no modelo** classifica pelo *desfecho* (DU e perda% previstos por
  hora, corridos com o setup real). A direção/crosswind entra naturalmente. Mais
  defensável; os limiares são afináveis com dados de campo.
- O agricultor precisa de um **bloco contíguo** de horas boas com duração >= à de
  uma posição de rega (que demora horas), não de horas verdes soltas. A
  recomendação procura a melhor sequência.

Fatores, por peso: velocidade do vento > direção face às faixas > procura
evaporativa (calor/humidade, pior ao meio-dia) > rajadas.

## Calibração

Os parâmetros `theta = (kappa, p, L0, L1)` ajustam-se minimizando o erro
quadrático entre o modelo e medições de **catch-cans** (baldes) em sessões reais
com ventos diferentes. A forma `(m, n)` fixa-se da ficha do canhão. Começa-se nos
*priors* e refina-se com os campos-piloto. Isto serve dois fins: melhora o modelo
e produz a prova social ("previmos a faixa seca, aqui está").

## Convenções com história

- **Direção do vento:** a meteorologia dá a direção **de onde** sopra; o vetor de
  deriva aponta para onde **vai** (`+180`). Bug clássico — manter num só sítio.
- **Unidades SI internamente**, conversões só nas bordas; arredondar só no ecrã.
- **Motor em funções puras**, para ser testável e calibrável fora da UI.

## Limitações assumidas (v1) e v2

v1 ignora: distribuição de tamanhos de gota (agregada em `t(r)`), rajadas/turbulência
(usa vento médio), declive do terreno, e assume vento estável durante a passagem.
Candidatos a v2: modelo de gotas explícito, fator evaporativo (ET) nas janelas,
Web Worker para a varredura, persistência multi-utilizador.