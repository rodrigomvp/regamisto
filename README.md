# regamisto

**Quando regar, e com que disposição de faixas, quando há vento.**

O regamisto é uma aplicação web de apoio à decisão para rega com canhão e carretel
(*hard-hose traveler*). O vento deforma a zona molhada do canhão e deixa faixas
secas ao lado de faixas encharcadas. A aplicação simula essa deformação com um
modelo físico, mede a uniformidade da rega e recomenda a melhor janela das próximas
24 horas e o melhor layout para o campo.

Aconselha, mas não controla a máquina. Corre toda no browser, sem backend.

![Vista Campo: recomendação para as próximas 24 horas, métricas e mapa da água aplicada](docs/img/campo.png)

## O que faz

- **Janelas de rega.** Vai buscar a previsão de vento ao
  [Open-Meteo](https://open-meteo.com/), simula a rega em cada hora e indica o melhor
  bloco contínuo com duração suficiente para uma posição.
- **Mapa do campo.** Mostra onde a água cai num campo retangular, incluindo os topos
  mal regados e a água que cai fora do contorno.
- **Otimização do layout.** Procura o rumo, o espaçamento e o offset das faixas com
  melhor pontuação para um dado vento.
- **Calibração.** Ajusta o modelo a ensaios de baldes importados em CSV e diz que
  parâmetros os dados fixaram e quais ficaram perto do valor de partida.

## O vento em ação

![Vista Diagnóstico: uma passagem isolada e as faixas sobrepostas com vento de través](docs/img/diagnostico.png)

Vento de través de 7 m/s, com faixas a 50 m. À esquerda, uma passagem isolada: o lado
de onde vem o vento encurta e o lado oposto alonga-se. O recorte à esquerda do padrão
é o setor que o canhão não rega. À direita, as faixas sobrepostas, com zonas secas
entre elas: o quarto mais seco do campo recebe só 59 % da média (DU = 0.59).

![Painel de otimização: pontuação por rumo e comparação entre o layout atual e o recomendado](docs/img/otimizador.png)

Com o mesmo vento, o otimizador sobe o DU do campo de 0.45 para 0.59. Neste caso o
ganho vem sobretudo de aproximar as faixas, de 50 para 40 m; a curva mostra que o rumo
pesa pouco. O resultado continua fraco, e com este vento o melhor conselho é esperar.

## Como funciona

O modelo segue a água por etapas:

1. **Ar parado.** O alcance vem da tabela do fabricante, $R_0 = c\sqrt{P}$, e a água
   distribui-se ao longo do raio segundo uma forma Beta.
2. **Deriva.** Cada elemento de água desloca-se com o vento $\vec{w}$, mais na
   periferia do que no centro: $\vec{\Delta}(r) = \kappa\,(r/R_0)^p\,\vec{w}$.
3. **Perdas.** Parte da água evapora ou é arrastada: $L_0 + L_1 w$, até 40 %.
4. **Sobreposição.** Somam-se as passagens e calculam-se as métricas de uniformidade
   CU (Christiansen) e DU (quarto mais seco).

Na prática, o motor lança milhares de partículas e acumula-as numa grelha. O teste
principal é a **conservação de água**: o que cai no campo, mais o que cai fora, tem de
ser igual ao que se aplicou menos as perdas.

### Calibração

Os quatro parâmetros $(\kappa, p, L_0, L_1)$ ajustam-se a medições de campo:

- um perfil determinístico substitui as partículas aleatórias, para o otimizador não
  perseguir ruído;
- as perdas resolvem-se em forma fechada, e o Nelder-Mead só procura em duas dimensões;
- os valores de partida entram como *priors*, para que poucos ensaios não levem a
  resultados absurdos;
- cada parâmetro traz uma estimativa de incerteza.

![Perfis de três ensaios sintéticos: pontos, modelo a priori e modelo calibrado](docs/img/calibracao.png)

Estes três ensaios são **sintéticos**, gerados com parâmetros conhecidos e ruído. O
erro médio desce de 1.9 para 0.8 mm.

## Experimentar

Precisa do [Node.js](https://nodejs.org/) 20 ou superior.

```bash
git clone https://github.com/rodrigomvp/regamisto.git
cd regamisto
npm install
npm run dev
```

Abra o endereço que aparece no terminal. Para ver o efeito do vento, ligue **Definir
vento manualmente** e abra a vista **Diagnóstico**. Na vista **Calibração**, o botão
**Usar ensaios de exemplo** permite testar o ajuste sem dados próprios.

| Comando | O que faz |
|---|---|
| `npm test` | Corre os testes |
| `npm run typecheck` | Verifica os tipos |
| `npm run build` | Verifica os tipos e gera a versão de produção |

### Usar ensaios próprios

Cada ensaio é um ficheiro CSV com uma linha de baldes perpendicular à faixa:

```text
# sessao: Ensaio 1
# pressao_bar: 8
# velocidade_marcha_m_h: 60
# rumo_faixa_graus: 0
# vento_m_s: 3,2
# vento_de_graus: 290
posicao_m;lamina_mm
-30;15,0
0;9,8
30;17,2
```

As posições positivas ficam à **direita** do sentido de marcha, e a direção do vento é
aquela **de onde** ele sopra. Também se pode indicar `volume_ml` em vez de `lamina_mm`,
com o diâmetro do balde em `# diametro_balde_mm`. A aplicação tem um modelo para
descarregar.

## Código

React e TypeScript estrito, com Vite e Vitest. As únicas dependências de execução são
o React e o React DOM: o motor, os gráficos e os mapas foram feitos de raiz.

```text
src/model/     motor físico, otimização e calibração (funções puras, sem React)
src/data/      leitura dos ensaios em CSV
src/weather/   previsão do Open-Meteo
src/ui/        interface; a otimização e a calibração correm em Web Workers
```

## Estado e limitações

O motor e a interface estão completos. **Falta a validação com medições de campo**: até
lá, os números servem para comparar opções, não como previsão exata.

A versão atual usa um único perfil de canhão, de demonstração, e campos retangulares e
planos. Assume vento constante durante a passagem, sem rajadas, e perdas que dependem
da velocidade do vento, mas não da direção, da temperatura ou da humidade.

## Documentação

- [Dedução do modelo matemático](docs/modelo_footprint_rega.pdf) (PDF)
- [Decisões de projeto e respetivas razões](docs/DECISIONS.md)
