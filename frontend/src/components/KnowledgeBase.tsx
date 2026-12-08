import { useEffect, useState } from 'react';
import { getKnowledgeBase, Horizon, KbEntry } from '../api';
import { tk, useI18n } from '../i18n';

const HORIZON_LABEL: Record<Horizon, string> = {
  now: tk('Teraz'),
  tonight: tk('Na noc'),
  recurring: tk('Jeśli się powtarza'),
};

/**
 * Baza wiedzy planów ochrony przed hałasem (tylko do odczytu): wpisy z pliku knowledge-base.ts w backendzie
 * i oceny 👍/👎 od mieszkańców — widać, które porady pomagają, a które warto poprawić.
 */
export default function KnowledgeBase({ className }: { className: string }) {
  const { t, lang } = useI18n();
  const [entries, setEntries] = useState<KbEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  // tytuły przychodzą w języku interfejsu, więc po zmianie języka pobieramy je ponownie
  useEffect(() => {
    getKnowledgeBase()
      .then((e) => {
        setEntries(e);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [lang]);

  return (
    <section className={className}>
      <h3 className="mb-1 font-medium">{t('Baza wiedzy planów ochrony')}</h3>
      <p className="mb-2 text-xs text-slate-500">
        {t('Porady, z których chatbot układa plan ochrony przed hałasem, i oceny mieszkańców. Treść wpisów jest w pliku backend/src/protection/knowledge-base.ts.')}
      </p>
      {failed && <p className="text-sm text-red-600">{t('Nie udało się pobrać bazy wiedzy.')}</p>}
      {entries && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 pr-2 font-medium">{t('Porada')}</th>
                <th className="py-1 pr-2 font-medium">{t('Kiedy')}</th>
                <th className="py-1 text-right font-medium">👍 / 👎</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="py-1.5 pr-2">
                    <span className="block">{e.title}</span>
                    <span className="block text-xs text-slate-500">{e.source}</span>
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-2 text-xs">{t(HORIZON_LABEL[e.horizon])}</td>
                  <td className="whitespace-nowrap py-1.5 text-right">
                    <span className="text-green-700">{e.helpful}</span> / <span className="text-red-700">{e.notHelpful}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
