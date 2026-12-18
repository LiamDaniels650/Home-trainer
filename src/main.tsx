import { render } from 'preact';
import { App } from './app';
import { recomputePowerHistory } from './io/db';
import { setPowerNotice } from './ui/Home';
import './ui/styles.css';
import { getSensors } from './io/ble';
import { getSettings } from './io/db';
import { startDiag } from './io/diag';
import { registerOffline } from './io/offline';

// mode hors ligne : l'app reste disponible sans réseau après un premier chargement
registerOffline();

// diagnostic Bluetooth : mémorise ce que les capteurs envoient depuis l'ouverture de l'app
getSettings().then((s) => startDiag(getSensors(), s.circumferenceMm)).catch(() => startDiag(getSensors(), 2105));

// Passage à la courbe officielle Elite : les anciennes séances sont recalculées une seule fois, avant l'affichage.
recomputePowerHistory()
  .then((r) => { if (r.sessions > 0 || r.draft) setPowerNotice(r.sessions); })
  .catch(() => { /* l'app reste utilisable ; le recalcul sera retenté au prochain lancement */ })
  .finally(() => render(<App />, document.getElementById('app')!));
