import type { SensorState } from './ble';

/** Ce dont la liaison a besoin d'un appareil Bluetooth (réel ou simulé). */
export interface LinkDevice {
  /** Connecte et active les notifications. */
  open(onData: (dv: DataView) => void): Promise<void>;
  /** Coupe la connexion (sans erreur si déjà coupée). */
  close(): void;
  /** Appelé par l'appareil quand la connexion est perdue. */
  onDisconnected(cb: () => void): void;
}

export interface LinkOptions {
  /** délai maximal d'une tentative de connexion */
  timeoutMs: number;
  /** au-delà de ce délai sans données alors que « connecté », on relance la connexion */
  watchdogMs: number;
  /** attentes successives entre les tentatives ; la dernière sert ensuite de plafond */
  delaysMs: number[];
}

export interface LinkEvents {
  onData(dv: DataView): void;
  onState(s: SensorState): void;
  /** journal : connecte, coupure (cause appareil/silence), echec, reconnecte (apresS), arret */
  onEvent?(type: 'connecte' | 'coupure' | 'echec' | 'reconnecte' | 'arret', detail?: Record<string, unknown>): void;
}

/**
 * Gère une liaison avec un capteur : connexion avec délai maximal, reconnexion sans fin avec attente croissante,
 * une seule chaîne de tentatives à la fois, et chien de garde contre les capteurs « muets ».
 */
export class SensorLink {
  dropouts = 0;
  private state: SensorState = 'deconnecte';
  private wanted = false;
  private attempt = 0;
  private generation = 0;
  private lastDataAt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  /** début de la coupure en cours (pour le journal) */
  private lostAt = 0;
  /** au moins un message reçu depuis la dernière connexion : la surveillance du silence ne démarre qu'après */
  private gotData = false;

  constructor(private dev: LinkDevice, private opts: LinkOptions, private ev: LinkEvents) {
    dev.onDisconnected(() => this.lost('appareil'));
  }

  /** Première connexion (après le choix de l'appareil). Rejette si elle échoue : pas de nouvelle tentative. */
  async start(): Promise<void> {
    this.wanted = true;
    this.dropouts = 0;
    this.set('connexion');
    try {
      await this.open();
      // « Déconnecter » touché pendant la connexion : on referme ce qui vient d'aboutir.
      if (!this.wanted) throw new Error('Connexion annulée.');
    } catch (e) {
      this.wanted = false;
      this.dev.close();
      this.set('deconnecte');
      throw e;
    }
    this.connected();
    this.ev.onEvent?.('connecte');
  }

  stop(): void {
    if (this.wanted) this.ev.onEvent?.('arret');
    this.wanted = false;
    this.generation++;
    clearTimeout(this.retryTimer);
    clearInterval(this.watchdog);
    this.dev.close();
    this.set('deconnecte');
  }

  get currentState(): SensorState { return this.state; }

  private set(s: SensorState) {
    if (s === this.state) return;
    this.state = s;
    this.ev.onState(s);
  }

  private open(): Promise<void> {
    const gen = ++this.generation;
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Le capteur ne répond pas (délai dépassé).')), this.opts.timeoutMs);
      this.dev.open((dv) => {
        if (gen !== this.generation) return; // ancienne connexion
        this.lastDataAt = Date.now();
        this.gotData = true;
        this.ev.onData(dv);
      }).then(
        () => { clearTimeout(timer); resolve(); },
        (e) => { clearTimeout(timer); reject(e); },
      );
    });
  }

  private connected() {
    this.attempt = 0;
    this.gotData = false;
    this.lastDataAt = Date.now();
    this.set('connecte');
    clearInterval(this.watchdog);
    let lastTick = Date.now();
    this.watchdog = setInterval(() => {
      const now = Date.now();
      const asleep = now - lastTick > 3000; // l'app était en arrière-plan : minuteries suspendues
      lastTick = now;
      if (asleep) { this.lastDataAt = now; return; }
      // une ceinture pas encore portée n'envoie rien : on ne la relance pas avant son premier message
      if (this.state === 'connecte' && this.gotData && now - this.lastDataAt > this.opts.watchdogMs) {
        const silenceS = Math.round((now - this.lastDataAt) / 1000);
        // cause notée avant de couper : l'événement de coupure qui suit ne doit pas être attribué à la ceinture
        this.lost('silence', silenceS);
        this.dev.close();
      }
    }, 1000);
  }

  /** Connexion perdue (événement de l'appareil ou chien de garde). */
  private lost(cause: 'appareil' | 'silence', silenceS?: number) {
    if (!this.wanted || this.state !== 'connecte') return;
    this.dropouts++;
    this.lostAt = Date.now();
    this.ev.onEvent?.('coupure', silenceS != null ? { cause, silenceS } : { cause });
    clearInterval(this.watchdog);
    this.set('reconnexion');
    this.schedule();
  }

  private schedule() {
    clearTimeout(this.retryTimer);
    const d = this.opts.delaysMs;
    const delay = d[Math.min(this.attempt, d.length - 1)];
    this.attempt++;
    this.retryTimer = setTimeout(() => void this.retry(), delay);
  }

  private async retry() {
    if (!this.wanted) return;
    try {
      await this.open();
    } catch (e) {
      if (!this.wanted) return;
      this.ev.onEvent?.('echec', { message: (e as Error)?.message ?? String(e) });
      this.dev.close();
      this.schedule();
      return;
    }
    if (!this.wanted) {
      this.dev.close(); // arrêté pendant la tentative : ne pas laisser le capteur connecté
      return;
    }
    this.connected();
    this.ev.onEvent?.('reconnecte', { apresS: Math.round((Date.now() - this.lostAt) / 1000) });
  }
}
