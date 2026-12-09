import { useEffect, useState } from 'react';

/** Aviso breve «Añadida: …» al volver a la cámara tras añadir una carta al lote. */
export default function AddedToast({ text }: { text: string }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 2500);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <p className="added-toast" role="status">
      ✓ Añadida: {text}
    </p>
  );
}
