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

**Correção posterior:** a seta do vento na vista Diagnóstico tinha a componente
transversal invertida (o mapa desenha `y > 0` para baixo; a seta assumia para cima).
O motor e o mapa estavam certos, mas os pontos 3 e 4 foram lidos com essa seta, por
isso convém repetir a verificação visual. Com a seta corrigida e través de 7 m/s, o
lado de barlavento fica mais curto e o de sotavento mais longo, como esperado; a
lâmina mais alta fica no lado curto, onde o padrão se comprime.

Conclusão para o relatório: *modelo de deposição validado fisicamente —
encurtamento a barlavento, alongamento a sotavento, distorção coerente com a
direção, CU/DU na gama realista sob vento forte.* (À data eram 61 testes de
unidade; a contagem atual está no CLAUDE.md.)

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
evaporativa (calor/humidade, pior ao meio-dia) > rajadas. No v1 só os dois
primeiros entram na classificação; as rajadas apenas se mostram.

**O que o modelo mostrou depois:** a direção pesa menos no DU do que se esperava.
Um través estável sobretudo *translada* o campo periódico, e a translação
cancela-se na sobreposição. A velocidades moderadas é a perda que decide, e no v1
ela só depende do módulo do vento.

**Cache da varredura:** cada hora avaliada guarda-se por setup, vento **e**
`theta` em uso. Sem o `theta` na chave, aplicar uma calibração deixava a timeline
com as classificações antigas (bug corrigido, com teste).

## Campo finito (porque não bastam as faixas infinitas)

As faixas infinitas medem a uniformidade no **interior** de um campo grande. Um
campo real tem contorno: os topos ficam sub-aplicados, as faixas de fronteira não
têm vizinha, e parte da água cai fora. Por isso o `field2d` simula passagens de
comprimento finito numa grelha 2D com margem, e daí saem duas métricas que o caso
infinito não pode dar: **cobertura** e **desperdício**.

As duas vistas mantêm-se: **Campo** responde "o que acontece neste campo";
**Diagnóstico** isola o efeito do vento, sem efeitos de bordo. Os CU/DU das duas
não têm de coincidir.

## Otimização do layout

- **Um só número, com o DU dominante** (`0.6 / 0.25 / 0.15`). Maximizar a cobertura
  sozinha recomendaria encharcar; a cobertura e o desperdício desempatam layouts
  de DU parecido.
- **Coarse-to-fine em vez de varrimento completo:** a grelha 2D é cara. Procura-se
  com poucas partículas e só o vencedor é reavaliado a alta fidelidade.
- **Curva de orientação com S e offset fixos.** Se cada ponto tivesse o seu melhor
  S, a curva misturava os dois efeitos; assim mostra só a orientação.
- **Scores comparam-se à mesma fidelidade.** O score do vencedor é o da procura
  (comparável com a curva e o ranking); só as métricas do cartão são refinadas.
- **Vento de projeto:** o layout fica fixo durante a rega, por isso otimiza-se para
  o vento atual ou para o predominante das próximas 24 h (direção por média
  vetorial ponderada pela velocidade, módulo pela média simples).

## Calibração

Os parâmetros `theta = (kappa, p, L0, L1)` ajustam-se minimizando o erro
quadrático entre o modelo e medições de **catch-cans** (baldes) em sessões reais
com ventos diferentes. A forma `(m, n)` fixa-se da ficha do canhão. Começa-se nos
*priors* e refina-se com os campos-piloto. Isto serve dois fins: melhora o modelo
e produz a prova social ("previmos a faixa seca, aqui está").

**Implementação (`model/calibrate`, `model/nelderMead`, `data/catchcanCsv`):**

- **Dados = ensaio de carretel (tipo ISO 8224-1):** uma linha de baldes
  perpendicular à faixa mede `D(y)` de **uma passagem**. Cada ensaio traz pressão,
  marcha, rumo e vento médio durante a passagem. Convenção: **`y > 0` = à direita
  do sentido de marcha**.
- **Kernel determinístico, não Monte-Carlo.** O SSE com partículas aleatórias é
  ruidoso e o Nelder-Mead perde-se nele. O kernel usa uma rede de Fibonacci fixa
  (`r` pela CDF inversa de `g`, ângulo quase-aleatório no setor), desloca por
  `driftVector` e bina em `y` com *cloud-in-cell*. Reutiliza a física sem a tocar;
  com 60k pontos e `dy = 1 m` difere ~0.4 % (L1) do `depositPass → collapse`, com
  um máximo de ~1 % do pico (~1.5 ms por perfil). Os pontos base calculam-se uma vez por ensaio; só a deriva muda.
- **Projeção variável.** `L0, L1` entram linearmente (`D = (1 - L0 - L1·w)·D_bruto`),
  por isso, para cada `(kappa, p)`, resolvem-se em forma fechada (mínimos
  quadrados 2×2 com o prior como ridge, limitados à caixa). O Nelder-Mead só
  procura em 2D → rápido e robusto. Limites tratados por transformação `sin`.
- **MAP, não mínimos quadrados puros.** O objetivo soma ao SSE (normalizado pelo
  σ de medição de cada ensaio, `max(0.5 mm, 10 % da média)`) uma penalização
  gaussiana em torno dos *priors* (σ: kappa 1.0, p 0.25, L0 0.05, L1 0.02). Com
  poucos ensaios ou sem vento de través, os parâmetros não identificáveis ficam
  nos *priors* em vez de derivarem para valores absurdos. (A secção 7 do PDF
  descreve o SSE simples, que foi o ponto de partida.)
- **Incerteza honesta.** Covariância de Laplace `(JᵀJ)⁻¹` (Jacobiano por
  diferenças centrais, incluindo o prior). Cada parâmetro diz se foi fixado
  **pelos dados**, **em parte**, ou se ficou **no prior** (razão sd/sd_prior), e
  avisa-se de pares com `|ρ| ≥ 0.9` (ex.: L0–L1 quando todos os ensaios têm vento
  parecido).
- **O ± depende do σ assumido.** O σ é constante em cada ensaio, mas o ruído dos
  ensaios de exemplo cresce com a lâmina (6 % + 0.3 mm) e nos picos passa esse σ.
  Em 24 repetições sintéticas, a dispersão real de `theta` foi ~1.6x o sd mostrado;
  só com os 0.3 mm de ruído fixo, ficou abaixo dele. Há ainda um ligeiro viés para
  os *priors* (0.5 a 1 sd). Melhoria natural: σ proporcional à lâmina, ou escalar o
  sd pelo resíduo observado.
- **Sem *inverse crime*.** Os dados sintéticos (testes e "ensaios de exemplo")
  geram-se com o `depositPass` original (Monte-Carlo, 400k partículas) + ruído,
  não com o kernel do ajuste.
- **CSV:** metadados em linhas `# chave: valor` (pressão, marcha em m/h, rumo,
  vento, direção), colunas `posicao_m` + `lamina_mm` **ou** `volume_ml` (com o
  diâmetro do balde). Separador detetado; vírgula decimal aceite.
- **Na app:** a calibração corre num Web Worker; os parâmetros aplicados guardam-se
  em `localStorage` e passam a alimentar o mapa, as janelas e o otimizador. Pode
  sempre repor-se os *priors*.
- **Limite assumido:** os ensaios têm de ser do canhão definido na app (caudal,
  alcance, setor, forma). Se a máquina for outra, o erro de forma é absorvido por
  `theta` e os valores deixam de ter significado físico.

## Interface

- **Vidro só na camada funcional** (barra, lateral, popover). O conteúdo é opaco:
  mapas e números têm de se ler sem cor a passar por trás.
- **Uma cor, um significado:** o acento é ação ou recomendação; verde, âmbar e
  vermelho são só estado, sempre com forma e texto (não depender da cor).
- **Tokens em `styles.css`** para claro/escuro, contraste aumentado e menos
  transparência, seguindo as preferências do sistema.

## Convenções com história

- **Direção do vento:** a meteorologia dá a direção **de onde** sopra; o vetor de
  deriva aponta para onde **vai** (`+180`). Bug clássico — manter num só sítio
  (`model/window.ts::relativeWindVector`).
- **Orientação dos mapas:** o canvas cresce para baixo, o que já deu dois erros (a
  seta do Diagnóstico invertida e o mapa do Campo espelhado). A conversão do eixo do
  Campo está em `ui/mapAxis.ts`, com testes que verificam para onde vai a água.
- **Unidades SI internamente**, conversões só nas bordas; arredondar só no ecrã.
- **Motor em funções puras**, para ser testável e calibrável fora da UI.

## Limitações assumidas (v1) e v2

v1 ignora: distribuição de tamanhos de gota (agregada em `t(r)`), rajadas/turbulência
(usa vento médio), declive do terreno, e assume vento estável durante a passagem.
O campo é retangular e há um só perfil de canhão, de demonstração. A calibração só
foi testada com dados **sintéticos**; falta validá-la com ensaios de campo.

Candidatos a v2: modelo de gotas explícito, perda dependente da direção, fator
evaporativo (ET) nas janelas, perfis de canhões reais, Web Worker para a varredura
das 24 h (a otimização e a calibração já têm), persistência multi-utilizador.
