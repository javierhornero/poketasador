import { useEffect, useState } from 'react';
import { getSetting } from '../lib/db';
import type { EbayDomain } from '../lib/links';

/** Dominio de eBay elegido en Ajustes (ebay.com mientras se lee o si no se ha elegido). */
export function useEbayDomain(): EbayDomain {
  const [domain, setDomain] = useState<EbayDomain>('ebay.com');
  useEffect(() => {
    getSetting('ebayDomain').then((saved) => {
      if (saved) setDomain(saved);
    });
  }, []);
  return domain;
}
