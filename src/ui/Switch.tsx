interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Interruptor (checkbox nativo com `role="switch"`): estado ligado/desligado
 * distinto pela posição do botão, não só pela cor.
 */
export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <label className="switch">
      <span className="switch-label">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </label>
  );
}
