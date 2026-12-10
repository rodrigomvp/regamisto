# CLAUDE.md — regamisto

> Contexto do projeto, lido automaticamente no início de cada sessão.
> O **porquê** das decisões está em `docs/DECISIONS.md` (referência; lê quando
> precisares do racional). A dedução matemática completa está em
> `docs/modelo_footprint_rega.pdf`.

---

## 1. O que é

**regamisto** — ferramenta de **apoio à decisão de rega** para máquinas de
canhão / carretel (*hard-hose travelers* / *big guns*). Dado o vento e as
características da máquina e do campo, o software:

1. prevê como o vento **distorce o footprint** (zona molhada) do canhão;
2. estima a **uniformidade** (CU e DU) e mostra as faixas secas/encharcadas;
3. recomenda **quando regar** e **com que layout** (orientação, espaçamento,
   offset, janela).

**Decisão de âmbito fundamental:** o produto **aconselha, não atua**. Não
controla a máquina em tempo real (ver DECISIONS.md). Tudo é software de decisão.

**Finalidade:** peça de portfólio / currículo (demonstrar modelação física,
métodos numéricos, calibração com dados reais, visualização). Há campos-piloto
de milho disponíveis (região do Mondego) para validação.

## 2. Estado atual

- **Motor (`src/model/`): completo e validado.** **125 testes Vitest verdes**,
  TypeScript estrito. Reúne, por camadas:
  - **Física validada** (não tocar): `jet`, `radial`, `drift`, `deposit`.
  - **Faixas infinitas + uniformidade**: `field`, `uniformity`.
  - **Janelas baseadas no modelo**: `window`, `thresholds`.
  - **Campo finito**: `field2d` (recorte ao contorno, cobertura, desperdício).
  - **Otimização de layout (Fase B)**: `score`, `designWind`, `optimize`.
  - **Calibração de `theta`**: `nelderMead`, `calibrate` (kernel determinístico,
    projeção variável, MAP com *priors*, incerteza de Laplace). Leitor de CSV de
    ensaios de baldes em `src/data/catchcanCsv`.
- **UI: completa.** Três vistas com toggle — **Campo** (finito, recortado ao
  contorno, margem/desperdício a cinzento), **Diagnóstico** (passagem isolada +
  faixas infinitas) e **Calibração**. Sliders de setup + campo; CU/DU/cobertura/desperdício ao
  vivo; **timeline 24h** colorida pela classificação do modelo com **melhor
  bloco** destacado; **painel de otimização** (Web Worker, cartão de recomendação,
  curva score-vs-orientação, comparação atual vs recomendado, "Aplicar");
  **vista Calibração** (importar CSV ou ensaios de exemplo, ajuste em Web Worker,
  tabela θ ± sd com origem, perfis medido/prior/calibrado, "Usar parâmetros
  calibrados" → persiste em `localStorage` e alimenta mapa, janelas e otimizador).
- **Meteorologia: Open-Meteo integrada** (vento real por localização, override
  manual, e vento predominante da previsão como *vento de projeto*).
- **Validação física: feita.** A distorção pelo vento reproduz o comportamento
  real (encurtamento a barlavento, alongamento a sotavento; o crescente roda
  coerentemente com a direção; simétrico a vento 0). Ver DECISIONS.md (Validação).
- **Por validar no campo:** a calibração só foi testada com ensaios **sintéticos**.
- **Repo:** conta GitHub pessoal.

## 3. Modelo (resumo — detalhe no PDF)

| Camada | Expressão central |
|--------|-------------------|
| Velocidade do jato | `v0 = Cv*sqrt(2P/rho) ~ 14.1*sqrt(P_bar)` m/s |
| Raio em ar parado | `R0 ~ c*sqrt(P)` — **da tabela do fabricante**, não da balística |
| Deriva pelo vento | `Delta(r) = kappa*(r/R0)^p * w*w_hat` |
| Densidade radial | `g(r) ~ (r/R0)^m*(1-r/R0)^n`, integral=1, pico em `m/(m+n)` |
| Intensidade | `I(r) = Q*g(r)/(Phi*r)`  <- o fator `1/r` é físico |
| Perfil de passagem | `D(y) = (1/u)*integral I(sqrt(x^2+y^2)) dx` |
| Perdas (WDEL) | `perda(w) = clamp(L0 + L1*w, 0, 0.4)` |
| Campo (infinito) | `z(y) = soma_k D_ef(y - k*S)` |
| Uniformidade | `CU = 100*(1 - soma|z_i-z_med|/soma z_i)` · `DU = z_med(1/4 seco)/z_med` |

**Implementação = método de partículas** (versão numérica dos integrais):
amostra pontos com `r ~ g(r)`, desloca por `Delta(r)`, acumula numa grelha. O perfil
e o `1/r` emergem da densidade de partículas.

**Campo finito (`field2d`):** passagens de **comprimento finito** (com início e
fim) num retângulo; a grelha 2D cobre o campo **+ margem** (o canhão molha para
fora). Recorta-se ao contorno para as métricas. Efeitos de bordo **reais**: topos
sub-aplicados (passagem finita) e faixas de fronteira incompletas (S não divide a
largura, ou faixa de fora sem vizinha). Métricas: `CU`, `DU`, **cobertura** (% da
área ≥ limiar, default = metade da dose alvo), **desperdício** (água fora do
contorno / aplicada). Teste-mestre: `depositado_dentro + desperdício_fora =
aplicado*(1-perda)`.

**Score (Fase B, `score`):** `score = w_du·DU + w_cov·cobertura +
w_waste·(1-desperdício)`, normalizado em [0,1]. **DU dominante** de propósito
(`0.6 / 0.25 / 0.15`) — encharcar para maximizar cobertura é mau. Pesos afináveis.

**Otimização (`optimize`):** varre **orientação × S × offset** para um **vento de
projeto** e maximiza o score. Busca **coarse-to-fine** (grosseiro 15° com poucas
partículas → refina o S → curva limpa de orientação com S/offset fixos → só o
vencedor a alta fidelidade). Devolve melhor combo, ranking top-N e a **curva
score-vs-orientação**. Corre em **Web Worker** com progresso.

**Não tocar na física já validada** (`jet/radial/drift/deposit`, e por extensão
`field/uniformity`) a não ser para **reutilizar** funções — as camadas novas
(`window`, `field2d`, `optimize`, `calibrate`) reutilizam-nas sem as alterar.

**Parâmetros calibráveis:** `theta = (kappa, p, L0, L1)`. Forma `(m, n)` fixa-se da
ficha do canhão. *Priors*: `p~0.5`, `kappa~2-3`, `L0~0.10`, `L1~0.03` (na app:
`kappa = 2.5`). A app usa os *priors* ou o `theta` calibrado que o utilizador aplicar;
tudo o que simula (ou guarda em cache) tem de receber esse `theta`.

## 4. Lógica das janelas de rega (implementada)

Uma hora é boa se a rega nela **for uniforme** e **não desperdiçar** água. A
classificação é **baseada no modelo** (a antiga por velocidade bruta foi
substituída): para cada hora da previsão corre-se o **mesmo pipeline** que
alimenta o CU/DU ao vivo (`deposit → D(y) → field → uniformity + perda`), com o
vento dessa hora **relativo ao rumo das faixas**, e classifica-se:

| Classe | Critério |
|--------|----------|
| Verde | DU >= 0.85 **e** perda <= 0.15 |
| Amarelo | DU em [0.70, 0.85) **ou** perda em (0.15, 0.25] |
| Vermelho | DU < 0.70 **ou** perda > 0.25 |

Limiares centralizados em `src/model/thresholds.ts` (afináveis com dados de campo).

- **Recomendação = melhor bloco contíguo** (`bestBlock`) de horas aceitáveis com
  duração >= à **duração de uma posição de rega** (não horas verdes soltas): menos
  amarelas primeiro (verde conta sempre, amarelo só se necessário), depois mais
  longo, depois melhor DU médio.

**Nota honesta:** um vento de través **estável** sobretudo *translada* o campo
periódico (cancela-se na sobreposição), por isso a direção entra no DU de forma
**gradual**; a velocidades moderadas quem manda no vermelho é a **perda (WDEL)**,
que no v1 depende só do módulo. Melhoria futura: perda dependente da direção.

## 5. Stack e estrutura

- **Frontend:** React + TypeScript (Vite). **Motor:** TypeScript puro em
  `src/model/`, **funções puras e testáveis**, independentes do React.
- **Heatmap:** `<canvas>` 2D. **Meteorologia:** Open-Meteo (sem chave).
  **Otimizador e calibração:** Web Workers. **Backend:** nenhum no MVP.

```
src/
  model/     # motor puro + testes:
             #   física: jet, radial, drift, deposit
             #   faixas infinitas: field, uniformity
             #   janelas: window (+ relativeWindVector, evaluateUniformity), thresholds
             #   campo finito: field2d
             #   otimização: score, designWind, optimize
             #   calibração: nelderMead, calibrate
             #   types, index
  data/      # catchcanCsv (leitor/modelo CSV de ensaios de baldes)
  weather/   # cliente Open-Meteo (openMeteo) + compassLabel (wind)
  ui/        # React: App, Controls/Slider, Heatmap, Legend, Metrics/FieldMetrics,
             #   LocationSearch, WindPanel, WindTimeline, OptimizerPanel/ScoreChart,
             #   pipeline (compõe o motor), forecastScan, useOptimizer,
             #   optimizer.worker, status, colormap, mapAxis, styles.css,
             #   CalibrationPanel/ProfileChart, useCalibration,
             #   calibration.worker, activeParams (θ em uso + localStorage)
             #   design (HIG + Liquid Glass): Segmented, Switch, MetricCard,
             #   StatusGlyph, WindArrow, Backdrop. Vidro SÓ na camada funcional
             #   (barra, lateral, popover); conteúdo opaco. Tokens em styles.css
             #   (claro/escuro, contraste aumentado, menos transparência).
             #   Acento = ação/recomendação; verde/âmbar/vermelho = só estado,
             #   sempre com forma + texto.
docs/        # modelo_footprint_rega.pdf, DECISIONS.md, img/ (capturas do README)
README.md    # apresentação pública (GitHub); rever quando a UI ou o âmbito mudarem
```

## 6. Convenções

- **Unidades SI internamente:** metros, m/s, mm; ângulos em **radianos** no motor
  (graus só na UI). Pressão entra em bar -> Pa (`*1e5`). Caudal `Q` em m^3/s.
- **Vento — convenção crítica:** a direção meteorológica é a direção **de onde**
  sopra; o vetor de deriva aponta para onde o vento **vai** = `direção_de + 180`.
  A conversão (agora **relativa ao rumo das faixas**) vive num único sítio,
  `model/window.ts::relativeWindVector`, e é usada por todo o motor e pela UI.
  `weather/wind.ts` só tem `compassLabel` (apresentação). **Nunca duplicar.**
- **Posição transversal:** `y > 0` = à **direita** do sentido de marcha (rumos
  medidos no sentido horário). Vale para `D(y)` e para os ensaios de baldes.
- **Orientação dos mapas:** terreno visto de cima, rodado mas **nunca espelhado**.
  Campo: marcha para cima, direita da marcha à direita (`yUp`; rumo 0° = norte em
  cima). Diagnóstico: marcha para a direita, direita da marcha para baixo.
- **Funções puras** no motor (sem estado/efeitos). **TypeScript estrito**, sem `any`.
- **Arredondar só o que vai para o ecrã**, nunca os cálculos intermédios.
- **Teste-mestre:** **conservação de água** — nas faixas infinitas
  (`depositado = aplicado*(1-perda)`) e no campo finito
  (`dentro + fora = aplicado*(1-perda)`).
- **Performance:** grelha 2D é pesada. Varredura das 24h e otimização usam
  **partículas reduzidas** e refinam depois; o campo finito usa poucas partículas
  no arraste e refina ao soltar; a otimização e a calibração correm em **Web Worker**. **Não
  bloquear a UI**; mostrar progresso.
- **Ruído Monte-Carlo:** métricas 2D precisam de mais partículas que o perfil 1D
  colapsado (o 1D soma colunas → muito menos ruído por célula). Ter isto em conta
  ao comparar CU/DU do campo finito com os das faixas infinitas.

## 7. Inputs

- **Vento:** velocidade/direção (Open-Meteo ou manual) + **vento de projeto**
  (atual ou predominante das próximas 24h) para a otimização.
- **Setup:** pressão, velocidade de marcha `u`, espaçamento `S`, **rumo das
  faixas** (graus), **duração da posição** (horas).
- **Campo:** largura (transversal), comprimento (ao longo), **offset da 1.ª
  faixa**, **dose alvo** (mm).
- **Ensaios de baldes (calibração):** um CSV por ensaio, com metadados `# chave:
  valor` e colunas `posicao_m` + `lamina_mm` (ou `volume_ml`). Formato completo no
  topo de `src/data/catchcanCsv.ts`.

## 8. Roadmap

- [x] Motor completo + testado (125 testes)
- [x] Heatmap + sliders + CU/DU ao vivo + vistas Campo/Diagnóstico (toggle)
- [x] Validação física da distorção pelo vento
- [x] Integração Open-Meteo (real + override + vento de projeto)
- [x] Janelas baseadas no modelo + melhor bloco contíguo
- [x] Campo finito + métricas recortadas (CU/DU/cobertura/desperdício)
- [x] Otimizador de layout (Fase B): orientação/S/offset, coarse-to-fine, Web Worker
- [x] Ferramenta de calibração (importar medições de balde, ajustar `theta` por MAP/SSE)
- [ ] Validação de campo com os contactos-piloto
- [ ] (opcional) Perda WDEL dependente da direção (o través penaliza mais)

## 9. Glossário

`P` pressão · `v0` veloc. de saída · `R0` raio s/ vento · `Q` caudal · `Phi` setor ·
`g(r)` densidade radial · `m,n` forma · `I(r)` intensidade · `u` veloc. de marcha ·
`D(y)` profundidade transversal · `w,w_hat` vento · `Delta(r)` deriva · `kappa,p` deriva ·
`L0,L1` perda · `S` espaçamento · `offset` deslocamento da 1.ª faixa ·
`z(y)` aplicação no campo · `CU`/`DU` uniformidade · `cobertura` (% ≥ limiar) ·
`desperdício` (fora/aplicado) · `score` (objetivo da otimização, DU dominante) ·
`vento de projeto` (vento usado para otimizar) · `theta` vetor a calibrar.

## 10. Comandos

- `npm run dev` (arrancar)
- `npm test` (testes)
- `npm run typecheck` (só tipos)
- `npm run build` (tipos + produção)
