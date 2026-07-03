import { Slider } from "./Slider.js";

/** Setup da máquina/campo (sem o vento — esse vem do painel de meteorologia). */
export interface Setup {
  /** Espaçamento entre faixas `S`, m. */
  spacing: number;
  /** Pressão de operação `P`, bar. */
  pressureBar: number;
  /** Velocidade de marcha `u`, m/s. */
  marchSpeed: number;
  /** Rumo das faixas (direção de marcha), graus de bússola. */
  faixaBearingDeg: number;
  /** Duração de uma posição de rega, horas. */
  positionHours: number;
}

interface ControlsProps {
  setup: Setup;
  onChange: (patch: Partial<Setup>) => void;
}

/** Painel de sliders do setup. Graus só na UI; tudo o resto em SI. */
export function Controls({ setup, onChange }: ControlsProps) {
  return (
    <div className="controls">
      <h2>Setup</h2>
      <Slider
        label="Espaçamento de faixa S"
        value={setup.spacing}
        min={6}
        max={70}
        step={1}
        unit="m"
        onChange={(spacing) => onChange({ spacing })}
      />
      <Slider
        label="Pressão"
        value={setup.pressureBar}
        min={2}
        max={10}
        step={0.1}
        unit="bar"
        decimals={1}
        onChange={(pressureBar) => onChange({ pressureBar })}
      />
      <Slider
        label="Velocidade de marcha u"
        value={setup.marchSpeed}
        min={10 / 3600}
        max={200 / 3600}
        step={5 / 3600}
        unit="m/h"
        displayScale={3600}
        onChange={(marchSpeed) => onChange({ marchSpeed })}
      />
      <Slider
        label="Rumo das faixas"
        value={setup.faixaBearingDeg}
        min={0}
        max={359}
        step={1}
        unit="°"
        onChange={(faixaBearingDeg) => onChange({ faixaBearingDeg })}
      />
      <Slider
        label="Duração da posição"
        value={setup.positionHours}
        min={1}
        max={12}
        step={1}
        unit="h"
        onChange={(positionHours) => onChange({ positionHours })}
      />
    </div>
  );
}
