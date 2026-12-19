import { useEffect } from 'preact/hooks';
import { syncOutdoor } from '../io/outdoorSync';

/** Import automatique des sorties dehors à l'ouverture d'un écran (au plus toutes les 6 h) ; recharge s'il y a du nouveau. */
export function useOutdoorSync(reload: () => void): void {
  useEffect(() => {
    if (!navigator.onLine) return;
    syncOutdoor().then((r) => { if (r.status === 'ok' && r.added > 0) reload(); }).catch(() => {});
  }, []);
}
