import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../lib/db';
import type { EbayDomain } from '../lib/links';

const DOMAINS: EbayDomain[] = ['ebay.com', 'ebay.es'];

/** Ajuste: en qué eBay se buscan los precios de vendidos. */
export default function EbayDomainSection() {
  const [domain, setDomain] = useState<EbayDomain>();

  useEffect(() => {
    getSetting('ebayDomain').then((saved) => setDomain(saved ?? 'ebay.com'));
  }, []);

  async function choose(next: EbayDomain) {
    setDomain(next);
    await setSetting('ebayDomain', next);
  }

  return (
    <section className="settings-section">
      <h2>Búsquedas en eBay</h2>
      <p className="muted">Dónde se buscan las ventas completadas.</p>
      {domain && (
        <div className="segmented" role="radiogroup" aria-label="Dominio de eBay">
          {DOMAINS.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={d === domain}
              className={d === domain ? 'active' : ''}
              onClick={() => choose(d)}
            >
              {d}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
