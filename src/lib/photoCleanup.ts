import { useEffect, useState } from 'react';
import { deletePhoto } from './photos';

type PhotoRef = { id: string; owner: string; group: string | null };

const del = (p: PhotoRef) => void deletePhoto(p.id, p.owner, p.group).catch(() => undefined);

/**
 * Fotos de un formulario que se guarda solo. Las que dejan de usarse no se borran hasta cerrarlo, por si se
 * deshacen los cambios y hay que volver a la foto de antes; al deshacer, se borran las subidas mientras tanto.
 */
class PhotoCleanup {
  private dropped: PhotoRef[] = [];
  private added: PhotoRef[] = [];
  private reverted = false;

  /** Foto que ya no se usa: se borra al cerrar el formulario. */
  drop(p: PhotoRef) {
    this.dropped.push(p);
  }

  /** Foto subida desde este formulario. */
  add(p: PhotoRef) {
    this.added.push(p);
  }

  /** Se deshicieron los cambios: se borran las fotos subidas (menos `keep`, la de antes) y se conservan las demás. */
  revert(keep: string | null) {
    this.reverted = true;
    this.added.filter((p) => p.id !== keep).forEach(del);
  }

  /** Se cerró el formulario. */
  close() {
    if (!this.reverted) this.dropped.forEach(del);
  }
}

export function usePhotoCleanup(): PhotoCleanup {
  const [photos] = useState(() => new PhotoCleanup());
  useEffect(() => () => photos.close(), [photos]);
  return photos;
}
