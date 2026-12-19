import { describe, expect, it } from 'vitest';
import { OCR_ENGINE_HTML } from '../ocrEngine';

describe('página del OCR', () => {
  it('su script es JavaScript válido (va dentro de una plantilla y no lo revisa tsc)', () => {
    const js = OCR_ENGINE_HTML.split('<body><script>')[1].split('</script>')[0];
    expect(() => new Function(js)).not.toThrow();
  });
});
