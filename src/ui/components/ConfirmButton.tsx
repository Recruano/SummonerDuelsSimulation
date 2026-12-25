/** Botón que pide un segundo clic antes de borrar algo. */
import { useState } from 'preact/hooks';

interface Props {
  readonly label: string;
  /** Lo que dice al pedir el segundo clic. */
  readonly question: string;
  readonly onConfirm: () => void;
}

export function ConfirmButton({ label, question, onConfirm }: Props) {
  const [asking, setAsking] = useState(false);
  const click = () => {
    setAsking(!asking);
    if (asking) onConfirm();
  };
  return (
    <button type="button" class="secondary" onClick={click} onBlur={() => setAsking(false)}>
      {asking ? question : label}
    </button>
  );
}
