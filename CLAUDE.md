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
3. recomenda **quando regar** e **com que setup** (pressão, espaçamento, janela).

**Decisão de âmbito fundamental:** o produto **aconselha, não atua**. Não
controla a máquina em tempo real (ver DECISIONS.md). Tudo é software de decisão.

**Finalidade:** peça de portfólio / currículo (demonstrar modelação física,
métodos numéricos, calibração com dados reais, visualização). Há campos-piloto
de milho disponíveis (região do Mondego) para validação.

## 2. Estado atual

- **Motor (`src/model/`): completo e validado.** 61 testes Vitest verdes, 6 camadas.
- **UI: funcional.** Heatmap do campo + **vista de passagem isolada** (diagnóstico
  da distorção), sliders, CU/DU/aplicação/perda ao vivo.
- **Validação física: feita.** A distorção pelo vento reproduz o comportamento
  real (encurtamento a barlavento, alongamento a sotavento; o crescente roda
  coerentemente com a direção; simétrico a vento 0). Ver DECISIONS.md (Validação).
- **Meteorologia: Open-Meteo integrada** (vento real por localização, com
  override manual).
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
| Campo | `z(y) = soma_k D_ef(y - k*S)` |
| Uniformidade | `CU = 100*(1 - soma|z_i-z_med|/soma z_i)` · `DU = z_med(1/4 seco)/z_med` |

**Implementação = método de partículas** (versão numérica dos integrais):
amostra pontos com `r ~ g(r)`, desloca por `Delta(r)`, acumula numa grelha. O perfil
e o `1/r` emergem da densidade de partículas. **Não tocar no model/ já validado**
a não ser para reutilizar funções.

**Parâmetros calibráveis:** `theta = (kappa, p, L0, L1)`. Forma `(m, n)` fixa-se da
ficha do canhão. *Priors*: `p~0.5`, `kappa~2-3`, `L0~0.10`, `L1~0.03`.

## 4. Lógica das janelas de rega

Uma hora é boa se a rega nela **for uniforme** e **não desperdiçar** água. Dois
níveis (ver DECISIONS.md, secção Janelas):

- **Nível simples (legado):** classificar por velocidade de vento bruta. Cego à
  direção e às perdas.
- **Nível baseado no modelo (alvo):** para cada hora da previsão, correr o modelo
  com o setup do utilizador -> obter **DU e perda% previstos** -> classificar:

  | Classe | Critério |
  |--------|----------|
  | Verde | DU >= 0.85 **e** perda <= 0.15 |
  | Amarelo | DU em [0.70, 0.85) **ou** perda em (0.15, 0.25] |
  | Vermelho | DU < 0.70 **ou** perda > 0.25 |

  Limiares centralizados em `src/model/thresholds.ts` (afináveis com dados de campo).

- **Recomendação = melhor bloco contíguo** de horas aceitáveis com duração >= à
  **duração de uma posição de rega** (não horas verdes soltas).

## 5. Stack e estrutura

- **Frontend:** React + TypeScript (Vite). **Motor:** TypeScript puro em
  `src/model/`, **funções puras e testáveis**, independentes do React.
- **Heatmap:** `<canvas>` 2D. **Meteorologia:** Open-Meteo (sem chave).
- **Backend:** nenhum no MVP (configs em JSON local / `localStorage`).

```
src/
  model/       # motor puro + testes: jet, radial, drift, deposit, field,
               # uniformity, window, thresholds, types
  weather/     # cliente Open-Meteo (conversão de direção fica AQUI, num só sítio)
  ui/          # React: sliders, heatmap, vista de passagem isolada, timeline 24h
  data/        # perfis de canhão (tabelas do fabricante) em JSON
docs/          # modelo_footprint_rega.pdf, DECISIONS.md
```

## 6. Convenções

- **Unidades SI internamente:** metros, m/s, mm; ângulos em **radianos** no motor
  (graus só na UI). Pressão entra em bar -> Pa (`*1e5`). Caudal `Q` em m^3/s.
- **Vento — convenção crítica:** a direção meteorológica é a direção **de onde**
  sopra. O vetor de deriva `w_hat` aponta para onde o vento **vai** = `direção_de + 180`.
  Definir num único sítio (`weather/`), nunca duplicar.
- **Funções puras** no motor (sem estado/efeitos). **TypeScript estrito**, sem `any`.
- **Arredondar só o que vai para o ecrã**, nunca os cálculos intermédios.
- **Testes:** o teste-mestre é a **conservação de água** (depositado = aplicado * (1-perda)).
- **Performance:** na varredura das 24h, usar contagem de partículas reduzida e
  memoizar por hora; não bloquear a UI. Web Worker só se mesmo necessário.

## 7. Inputs do setup

Vento (velocidade/direção, da API ou manual), **rumo das faixas** (graus),
espaçamento `S`, pressão, velocidade de marcha `u`, **duração da posição** (horas).

## 8. Roadmap

- [x] Motor completo + testado (6 camadas, 61 testes)
- [x] Heatmap + sliders + CU/DU ao vivo + vista de passagem isolada
- [x] Validação física da distorção pelo vento
- [x] Integração Open-Meteo
- [ ] Janelas baseadas no modelo + melhor bloco contíguo  <- **a fazer**
- [ ] Camada de recomendação de setup (sugerir pressão/S/janela que maximizam DU)
- [ ] Ferramenta de calibração (importar medições de balde, ajustar `theta` por SSE)
- [ ] Validação de campo com os contactos-piloto

## 9. Glossário

`P` pressão · `v0` veloc. de saída · `R0` raio s/ vento · `Q` caudal · `Phi` setor ·
`g(r)` densidade radial · `m,n` forma · `I(r)` intensidade · `u` veloc. de marcha ·
`D(y)` profundidade transversal · `w,w_hat` vento · `Delta(r)` deriva · `kappa,p` deriva ·
`L0,L1` perda · `S` espaçamento · `z(y)` aplicação no campo · `CU`/`DU` uniformidade ·
`theta` vetor a calibrar.

## 10. Comandos 
 npm run dev (arrancar) 
 pm test (testes) 
 npm run build (produção)
