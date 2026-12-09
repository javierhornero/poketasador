import { useState } from 'react';
import { imageUrl } from '../lib/tcgdex';

interface Props {
  image?: string;
  quality: 'low' | 'high';
  name: string;
  number: string;
  className?: string;
}

// Imagen oficial de la carta. Muchas japonesas no tienen imagen en TCGdex:
// en ese caso (o si falla la descarga) se dibuja un recuadro con nombre y número.
// Quien la use debe darle key={image} para que el estado «failed» no pase de una carta a otra.
export default function CardImage({ image, quality, name, number, className = '' }: Props) {
  const [failed, setFailed] = useState(false);

  if (!image || failed) {
    return (
      <div className={`card-image card-placeholder ${className}`} role="img" aria-label={`${name} (sin imagen)`}>
        <span className="card-placeholder-name">{name}</span>
        <span className="card-placeholder-number">{number}</span>
      </div>
    );
  }

  return (
    <img
      className={`card-image ${className}`}
      src={imageUrl(image, quality)}
      alt={name}
      // crossOrigin: pide la imagen con CORS para que el service worker pueda
      // guardarla en caché como respuesta normal (ver vite.config.ts).
      crossOrigin="anonymous"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
