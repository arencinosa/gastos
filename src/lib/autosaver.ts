/** Estado del guardado automático de un formulario. */
export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'invalid';

/**
 * Lo que devuelve la función de guardado: true si guardó; false si los datos no son válidos (el formulario
 * muestra el error); null si aún no hay nada que guardar (p. ej. un gasto nuevo sin importe).
 */
export type SaveResult = boolean | null;
type SaveFn = () => SaveResult | Promise<SaveResult>;

/**
 * Guarda solo, sin botón: cuando cambia la «clave» del formulario (sus valores serializados) se espera un
 * momento y se llama a `save`. Los guardados nunca se solapan: si hay uno en curso, el siguiente espera.
 */
export class Autosaver {
  private savedKey: string;
  private key: string;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<AutosaveStatus> | null = null;
  private cancelled = false;
  private lastSaved = false;
  status: AutosaveStatus = 'idle';

  constructor(
    initialKey: string,
    private save: SaveFn,
    private delay = 700,
    private onStatus: (s: AutosaveStatus) => void = () => undefined,
  ) {
    this.savedKey = initialKey;
    this.key = initialKey;
  }

  /** Quién se entera de los cambios de estado. */
  listen(onStatus: (s: AutosaveStatus) => void) {
    this.onStatus = onStatus;
  }

  /** Cambia la función de guardado (la de la última renderización, con los valores actuales). */
  setSave(save: SaveFn) {
    this.save = save;
  }

  get dirty() {
    return this.key !== this.savedKey;
  }

  private set(s: AutosaveStatus) {
    this.status = s;
    this.onStatus(s);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Nuevos valores del formulario: si cambiaron, se guardan tras la espera. `hold` la aplaza (p. ej. escribiendo un comercio). */
  change(key: string, hold = false) {
    if (this.cancelled) return;
    this.key = key;
    this.clearTimer();
    if (!this.dirty) {
      if (this.status === 'pending' || this.status === 'invalid') this.set(this.running ? 'saving' : this.lastSaved ? 'saved' : 'idle');
      return;
    }
    if (this.status !== 'saving') this.set('pending');
    if (!hold) this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  /** Guarda ya lo pendiente (al cerrar el formulario). Devuelve cómo quedó: 'invalid' si no se pudo guardar. */
  flush(): Promise<AutosaveStatus> {
    this.clearTimer();
    if (this.running) {
      // al terminar el guardado en curso se vuelve a mirar si queda algo
      return this.running.then(() => this.flush());
    }
    if (this.cancelled || !this.dirty) return Promise.resolve(this.status);
    const key = this.key;
    this.set('saving');
    const run = (async (): Promise<AutosaveStatus> => {
      let result: SaveResult = false;
      try {
        result = await this.save();
      } catch {
        result = false;
      }
      if (result) {
        this.savedKey = key;
        this.lastSaved = true;
      }
      this.running = null;
      if (result === false) this.set('invalid');
      else if (result === null) this.set('idle');
      else if (this.dirty) {
        // cambió algo mientras se guardaba: se guarda otra vez tras la espera
        this.set('pending');
        if (!this.cancelled) this.timer = setTimeout(() => void this.flush(), this.delay);
      } else this.set('saved');
      return this.status;
    })();
    this.running = run;
    return run;
  }

  /** Los datos ya están guardados tal como `key` (p. ej. al deshacer los cambios a mano): nada pendiente. */
  reset(key: string) {
    this.clearTimer();
    this.key = key;
    this.savedKey = key;
    this.lastSaved = false;
    this.set('idle');
  }

  /** Olvida lo pendiente (p. ej. al borrar el registro). */
  cancel() {
    this.cancelled = true;
    this.clearTimer();
  }
}
