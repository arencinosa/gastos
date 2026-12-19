import { afterEach, describe, expect, it } from 'vitest';
import {
  addPages,
  addSharedFiles,
  clearShared,
  dropPagesOf,
  hasMoreShared,
  MAX_SHARED,
  nextShared,
  sharedBatch,
  sharedKind,
  sharedProgress,
  type SharedItem,
} from '../sharedReceipts';

afterEach(clearShared);

const file = (path: string, mimeType: string | null, fileName: string | null = null) => ({ path, mimeType, fileName, size: 1000 });
const page = (uri: string, n: number, of: number): Extract<SharedItem, { kind: 'page' }> => ({
  kind: 'page',
  file: { uri, mime: 'application/pdf', name: 'scan.pdf', size: 1 },
  page: n,
  pages: of,
  jpeg: 'x',
  text: null,
});

describe('recibos compartidos desde otras apps', () => {
  it('reconoce imágenes y PDF por el tipo o, si falta, por la extensión', () => {
    expect(sharedKind('image/jpeg', null)).toBe('image');
    expect(sharedKind('application/pdf', 'x')).toBe('pdf');
    expect(sharedKind(null, 'Escaneo 2026-12-19.PDF')).toBe('pdf');
    expect(sharedKind('application/octet-stream', 'recibo.jpg')).toBe('image');
    expect(sharedKind('text/plain', 'nota.txt')).toBeNull();
  });

  it('una tanda deja solo imágenes y PDF, en orden, y cuenta por dónde va', () => {
    const before = sharedBatch();
    expect(addSharedFiles([file('file:///a.jpg', 'image/jpeg'), file('file:///b.txt', 'text/plain'), file('file:///c.pdf', 'application/pdf')])).toBe(2);
    expect(sharedBatch()).toBe(before + 1);
    expect(sharedProgress()).toEqual({ index: 0, total: 2 });
    expect(nextShared()).toMatchObject({ kind: 'file', file: { uri: 'file:///a.jpg', mime: 'image/jpeg' } });
    expect(sharedProgress()).toEqual({ index: 1, total: 2 });
    expect(hasMoreShared()).toBe(true);
    expect(nextShared()).toMatchObject({ file: { uri: 'file:///c.pdf', mime: 'application/pdf' } });
    expect(hasMoreShared()).toBe(false);
    expect(nextShared()).toBeNull();
  });

  it('si no llega nada que leer, no empieza tanda', () => {
    const before = sharedBatch();
    expect(addSharedFiles([file('file:///b.txt', 'text/plain'), { path: null, mimeType: 'image/png', fileName: null, size: null }])).toBe(0);
    expect(sharedBatch()).toBe(before);
  });

  it('las demás páginas de un PDF van justo después, antes que el resto de archivos', () => {
    addSharedFiles([file('file:///scan.pdf', 'application/pdf'), file('file:///foto.jpg', 'image/jpeg')]);
    nextShared(); // el PDF: su página 1 se lee ya
    addPages([page('file:///scan.pdf', 2, 3), page('file:///scan.pdf', 3, 3)]);
    expect(sharedProgress()).toEqual({ index: 1, total: 4 });
    expect(nextShared()).toMatchObject({ kind: 'page', page: 2 });
    expect(nextShared()).toMatchObject({ kind: 'page', page: 3 });
    expect(nextShared()).toMatchObject({ kind: 'file', file: { uri: 'file:///foto.jpg' } });
    expect(sharedProgress()).toEqual({ index: 4, total: 4 });
  });

  it('«es un solo recibo» quita las páginas que faltaban de ese PDF', () => {
    addSharedFiles([file('file:///scan.pdf', 'application/pdf'), file('file:///foto.jpg', 'image/jpeg')]);
    nextShared();
    addPages([page('file:///scan.pdf', 2, 3), page('file:///scan.pdf', 3, 3)]);
    dropPagesOf('file:///scan.pdf');
    expect(sharedProgress()).toEqual({ index: 1, total: 2 });
    expect(nextShared()).toMatchObject({ file: { uri: 'file:///foto.jpg' } });
  });

  it('como mucho MAX_SHARED recibos por tanda, contando las páginas', () => {
    addSharedFiles(Array.from({ length: MAX_SHARED - 2 }, (_, i) => file(`file:///${i}.jpg`, 'image/jpeg')));
    nextShared();
    addPages(Array.from({ length: 9 }, (_, i) => page('file:///p.pdf', i + 2, 10)));
    expect(sharedProgress().total).toBe(MAX_SHARED);
  });
});
