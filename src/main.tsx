import { render } from 'preact';
import { App } from './app';
import { recomputePowerHistory } from './io/db';
import { setPowerNotice } from './ui/Home';
import './ui/styles.css';

// Passage à la courbe officielle Elite : les anciennes séances sont recalculées une seule fois, avant l'affichage.
recomputePowerHistory()
  .then((r) => { if (r.sessions > 0 || r.draft) setPowerNotice(r.sessions); })
  .catch(() => { /* l'app reste utilisable ; le recalcul sera retenté au prochain lancement */ })
  .finally(() => render(<App />, document.getElementById('app')!));
