import { describe, expect, it } from 'vitest';
import { chooseScan, jobUrl, normalizeHost, parseCapabilities, parseStatus, scanSettingsXml, subnetHosts } from '../escl';
import { inFrame, textBounds } from '../receiptLayout';

// Respuesta recortada de una HP OfficeJet (cristal y alimentador)
const HP = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScannerCapabilities xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.63</pwg:Version>
  <pwg:MakeAndModel>HP OfficeJet Pro 8020 series</pwg:MakeAndModel>
  <scan:Platen>
    <scan:PlatenInputCaps>
      <scan:MinWidth>8</scan:MinWidth>
      <scan:MaxWidth>2550</scan:MaxWidth>
      <scan:MinHeight>8</scan:MinHeight>
      <scan:MaxHeight>3508</scan:MaxHeight>
      <scan:SettingProfiles>
        <scan:SettingProfile>
          <scan:ColorModes>
            <scan:ColorMode>RGB24</scan:ColorMode>
            <scan:ColorMode>Grayscale8</scan:ColorMode>
          </scan:ColorModes>
          <scan:DocumentFormats>
            <pwg:DocumentFormat>application/pdf</pwg:DocumentFormat>
            <pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>
            <scan:DocumentFormatExt>application/pdf</scan:DocumentFormatExt>
            <scan:DocumentFormatExt>image/jpeg</scan:DocumentFormatExt>
          </scan:DocumentFormats>
          <scan:SupportedResolutions>
            <scan:DiscreteResolutions>
              <scan:DiscreteResolution><scan:XResolution>75</scan:XResolution><scan:YResolution>75</scan:YResolution></scan:DiscreteResolution>
              <scan:DiscreteResolution><scan:XResolution>200</scan:XResolution><scan:YResolution>200</scan:YResolution></scan:DiscreteResolution>
              <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
              <scan:DiscreteResolution><scan:XResolution>600</scan:XResolution><scan:YResolution>600</scan:YResolution></scan:DiscreteResolution>
            </scan:DiscreteResolutions>
          </scan:SupportedResolutions>
        </scan:SettingProfile>
      </scan:SettingProfiles>
    </scan:PlatenInputCaps>
  </scan:Platen>
  <scan:Adf>
    <scan:AdfSimplexInputCaps>
      <scan:MaxWidth>2550</scan:MaxWidth>
      <scan:MaxHeight>4200</scan:MaxHeight>
      <scan:SettingProfiles><scan:SettingProfile>
        <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode></scan:ColorModes>
        <scan:DocumentFormats><pwg:DocumentFormat>application/pdf</pwg:DocumentFormat></scan:DocumentFormats>
      </scan:SettingProfile></scan:SettingProfiles>
    </scan:AdfSimplexInputCaps>
  </scan:Adf>
</scan:ScannerCapabilities>`;

describe('eSCL', () => {
  it('lee las capacidades de una HP', () => {
    const caps = parseCapabilities(HP)!;
    expect(caps.model).toBe('HP OfficeJet Pro 8020 series');
    expect(caps.version).toBe('2.63');
    expect(caps.sources.map((s) => s.kind)).toEqual(['Platen', 'Feeder']);
    const platen = caps.sources[0];
    expect(platen).toMatchObject({ maxWidth: 2550, maxHeight: 3508, colorModes: ['RGB24', 'Grayscale8'] });
    expect(platen.formats).toEqual(['application/pdf', 'image/jpeg']);
    expect(platen.resolutions).toEqual([75, 200, 300, 600]);
    expect(caps.sources[1].formats).toEqual(['application/pdf']);
  });

  it('no confunde otras páginas con un escáner', () => {
    expect(parseCapabilities('<html><body>HP Embedded Web Server</body></html>')).toBeNull();
    expect(parseCapabilities('<scan:ScannerCapabilities></scan:ScannerCapabilities>')).toBeNull();
  });

  it('escanea el recibo en el cristal, en gris, a 300 ppp y en JPEG', () => {
    const choice = chooseScan(parseCapabilities(HP)!)!;
    expect(choice.source.kind).toBe('Platen');
    expect(choice).toMatchObject({ colorMode: 'Grayscale8', format: 'image/jpeg', resolution: 300 });
    const xml = scanSettingsXml('2.63', choice);
    expect(xml).toContain('<pwg:Version>2.63</pwg:Version>');
    expect(xml).toContain('<pwg:InputSource>Platen</pwg:InputSource>');
    expect(xml).toContain('<pwg:Width>2550</pwg:Width>');
    expect(xml).toContain('<pwg:Height>3508</pwg:Height>');
    expect(xml).toContain('<scan:XResolution>300</scan:XResolution>');
    expect(xml).toContain('<scan:DocumentFormatExt>image/jpeg</scan:DocumentFormatExt>');
  });

  it('sin cristal ni JPEG: alimentador y PDF; rango de resoluciones', () => {
    const xml = `<scan:ScannerCapabilities><pwg:Version>2.0</pwg:Version><scan:Adf><scan:AdfSimplexInputCaps>
      <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode></scan:ColorModes>
      <pwg:DocumentFormat>application/pdf</pwg:DocumentFormat>
      <scan:XResolutionRange><scan:Min>100</scan:Min><scan:Max>1200</scan:Max></scan:XResolutionRange>
    </scan:AdfSimplexInputCaps></scan:Adf></scan:ScannerCapabilities>`;
    const choice = chooseScan(parseCapabilities(xml)!)!;
    expect(choice).toMatchObject({ colorMode: 'RGB24', format: 'application/pdf', resolution: 100 });
    expect(choice.source.kind).toBe('Feeder');
    expect(scanSettingsXml('2.0', choice)).toContain('<pwg:Width>2550</pwg:Width>'); // carta si no dice el tamaño
  });

  it('estado del escáner', () => {
    expect(parseStatus('<scan:ScannerStatus><pwg:State>Idle</pwg:State><scan:AdfState>ScannerAdfEmpty</scan:AdfState></scan:ScannerStatus>')).toEqual({
      state: 'Idle',
      adfState: 'ScannerAdfEmpty',
    });
  });

  it('dirección del trabajo desde Location', () => {
    const base = 'http://192.168.1.20';
    expect(jobUrl(base, '/eSCL/ScanJobs/abc-1')).toBe('http://192.168.1.20/eSCL/ScanJobs/abc-1');
    expect(jobUrl(base, 'http://HP1234.local:80/eSCL/ScanJobs/abc-1/')).toBe('http://192.168.1.20/eSCL/ScanJobs/abc-1');
  });

  it('entiende la dirección que escribe el usuario', () => {
    expect(normalizeHost(' 192.168.1.20 ')).toBe('http://192.168.1.20');
    expect(normalizeHost('http://192.168.1.20:8080/eSCL/')).toBe('http://192.168.1.20:8080');
    expect(normalizeHost('HPOfficeJet.local')).toBe('http://hpofficejet.local');
    expect(normalizeHost('')).toBeNull();
    expect(normalizeHost('no es una dirección')).toBeNull();
  });

  it('direcciones de la subred del wifi', () => {
    const hosts = subnetHosts('192.168.1.37', '255.255.255.0');
    expect(hosts).toHaveLength(253);
    expect(hosts[0]).toBe('192.168.1.1');
    expect(hosts.at(-1)).toBe('192.168.1.254');
    expect(hosts).not.toContain('192.168.1.37');
    // red grande: solo la /24 del teléfono; red pequeña: la red entera
    expect(subnetHosts('10.0.5.9', '255.255.0.0')).toHaveLength(253);
    expect(subnetHosts('10.0.5.9', '255.255.255.240')).toEqual(['10.0.5.1', '10.0.5.2', '10.0.5.3', '10.0.5.4', '10.0.5.5', '10.0.5.6', '10.0.5.7', '10.0.5.8', '10.0.5.10', '10.0.5.11', '10.0.5.12', '10.0.5.13', '10.0.5.14']);
    expect(subnetHosts(null, null)).toEqual([]);
    expect(subnetHosts('192.168.1.37', null)).toHaveLength(253);
  });
});

describe('recorte del recibo en la página escaneada', () => {
  it('rodea el texto con un margen y pasa las posiciones al recorte', () => {
    const lines = [
      { text: 'CAFE OLIMPICO', box: { x: 0.1, y: 0.05, w: 0.2, h: 0.02 } },
      { text: 'TOTAL 12.50', box: { x: 0.1, y: 0.3, w: 0.25, h: 0.02 } },
      { text: '.', box: { x: 0.9, y: 0.9, w: 0.01, h: 0.01 } }, // mota de polvo
    ];
    const b = textBounds(lines)!;
    expect(b.x).toBeCloseTo(0.07);
    expect(b.y).toBeCloseTo(0.02);
    expect(b.x + b.w).toBeCloseTo(0.38);
    expect(b.y + b.h).toBeCloseTo(0.35);
    const inside = inFrame(lines[1].box, b);
    expect(inside.x).toBeCloseTo(0.03 / 0.31);
    expect(inside.y + inside.h).toBeCloseTo(0.3 / 0.33);
    expect(textBounds([])).toBeNull();
  });
});
