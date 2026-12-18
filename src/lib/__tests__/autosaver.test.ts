import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosaver, type AutosaveStatus, type SaveResult } from '../autosaver';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function make(result: () => SaveResult | Promise<SaveResult> = () => true) {
  const statuses: AutosaveStatus[] = [];
  const save = vi.fn(result);
  const a = new Autosaver('a', save, 500, (s) => statuses.push(s));
  return { a, save, statuses };
}

describe('guardado automático', () => {
  it('no guarda si nada cambió', async () => {
    const { a, save } = make();
    a.change('a');
    await vi.runAllTimersAsync();
    expect(save).not.toHaveBeenCalled();
    expect(a.status).toBe('idle');
  });

  it('guarda una sola vez tras dejar de escribir', async () => {
    const { a, save } = make();
    a.change('b');
    await vi.advanceTimersByTimeAsync(300);
    a.change('bc');
    await vi.advanceTimersByTimeAsync(300);
    expect(save).not.toHaveBeenCalled();
    expect(a.status).toBe('pending');
    await vi.advanceTimersByTimeAsync(300);
    expect(save).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('saved');
  });

  it('volver al valor guardado no guarda otra vez', async () => {
    const { a, save } = make();
    a.change('b');
    await vi.runAllTimersAsync();
    a.change('c');
    a.change('b');
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('saved');
  });

  it('flush guarda al momento y devuelve el estado', async () => {
    const { a, save } = make();
    a.change('b');
    expect(await a.flush()).toBe('saved');
    expect(save).toHaveBeenCalledTimes(1);
    expect(await a.flush()).toBe('saved');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('datos no válidos: queda pendiente y reintenta con el siguiente cambio', async () => {
    let ok = false;
    const { a, save } = make(() => ok);
    a.change('b');
    expect(await a.flush()).toBe('invalid');
    ok = true;
    a.change('bc');
    expect(await a.flush()).toBe('saved');
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('sin nada que guardar aún (null) no es un error', async () => {
    const { a } = make(() => null);
    a.change('b');
    expect(await a.flush()).toBe('idle');
  });

  it('no solapa guardados: lo que cambia durante uno se guarda después', async () => {
    let resolve!: (v: boolean) => void;
    let calls = 0;
    const { a } = make(() => {
      calls++;
      return calls === 1 ? new Promise<boolean>((r) => (resolve = r)) : true;
    });
    a.change('b');
    const first = a.flush();
    a.change('bc');
    const second = a.flush();
    expect(calls).toBe(1);
    resolve(true);
    await first;
    expect(await second).toBe('saved');
    expect(calls).toBe(2);
  });

  it('cancelar descarta lo pendiente', async () => {
    const { a, save } = make();
    a.change('b');
    a.cancel();
    await vi.runAllTimersAsync();
    await a.flush();
    expect(save).not.toHaveBeenCalled();
  });

  it('hold aplaza el guardado hasta que se suelta', async () => {
    const { a, save } = make();
    a.change('b', true);
    await vi.runAllTimersAsync();
    expect(save).not.toHaveBeenCalled();
    a.change('b', false);
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('deshacer', () => {
  it('reset deja todo como guardado y sin pendientes', async () => {
    const { a, save } = make();
    a.change('b');
    await a.flush();
    a.change('c');
    a.reset('a');
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('idle');
    a.change('a');
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
