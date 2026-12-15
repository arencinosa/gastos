/**
 * scrypt para la WebView oculta (KdfHost).
 *
 * En el móvil la app corre en Hermes, que no compila JavaScript a código
 * máquina: el scrypt de la cuenta (N = 2^15, r = 8) tarda allí un minuto o más.
 * El motor de la WebView (WKWebView en iOS, Chrome en Android) sí lo compila y
 * hace el mismo cálculo en una fracción de segundo. El resultado es idéntico
 * byte a byte al de @noble/hashes (las pruebas lo comprueban), así que no
 * cambia nada para las cuentas existentes.
 *
 * Está escrito como texto (ES5, sin dependencias) para meterlo en la página.
 */
export const SCRYPT_JS = String.raw`
function scrypt(P, S, N, r, p, dkLen) {
  if (N < 2 || (N & (N - 1)) !== 0) throw new Error('N must be a power of 2');
  if (r < 1 || p < 1 || dkLen < 1) throw new Error('bad params');
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256(m) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = m.length, total = ((len + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(total);
    buf.set(m);
    buf[len] = 0x80;
    var bits = len * 8;
    buf[total - 1] = bits & 255; buf[total - 2] = (bits >>> 8) & 255;
    buf[total - 3] = (bits >>> 16) & 255; buf[total - 4] = (bits >>> 24) & 255;
    buf[total - 5] = Math.floor(bits / 4294967296) & 255;
    var w = new Array(64);
    for (var o = 0; o < total; o += 64) {
      for (var i = 0; i < 16; i++)
        w[i] = (buf[o + 4 * i] << 24) | (buf[o + 4 * i + 1] << 16) | (buf[o + 4 * i + 2] << 8) | buf[o + 4 * i + 3];
      for (i = 16; i < 64; i++) {
        var a15 = w[i - 15], a2 = w[i - 2];
        var s0 = ((a15 >>> 7) | (a15 << 25)) ^ ((a15 >>> 18) | (a15 << 14)) ^ (a15 >>> 3);
        var s1 = ((a2 >>> 17) | (a2 << 15)) ^ ((a2 >>> 19) | (a2 << 13)) ^ (a2 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
        var t1 = (H + S1 + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0;
        var S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
        var t2 = (S0 + ((A & B) ^ (A & C) ^ (B & C))) | 0;
        H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
      }
      h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
      h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 8; i++) {
      out[4 * i] = h[i] >>> 24; out[4 * i + 1] = (h[i] >>> 16) & 255;
      out[4 * i + 2] = (h[i] >>> 8) & 255; out[4 * i + 3] = h[i] & 255;
    }
    return out;
  }
  function concat(a, b) {
    var o = new Uint8Array(a.length + b.length);
    o.set(a); o.set(b, a.length);
    return o;
  }
  // PBKDF2-HMAC-SHA256 con una sola iteración (lo que usa scrypt)
  function pbkdf2(pw, salt, len) {
    var key = pw.length > 64 ? sha256(pw) : pw;
    var ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (var i = 0; i < 64; i++) {
      var k = i < key.length ? key[i] : 0;
      ipad[i] = k ^ 0x36; opad[i] = k ^ 0x5c;
    }
    var out = new Uint8Array(len);
    var ctr = new Uint8Array(4);
    for (var b = 1, pos = 0; pos < len; b++, pos += 32) {
      ctr[0] = b >>> 24; ctr[1] = (b >>> 16) & 255; ctr[2] = (b >>> 8) & 255; ctr[3] = b & 255;
      var u = sha256(concat(opad, sha256(concat(ipad, concat(salt, ctr)))));
      out.set(len - pos < 32 ? u.subarray(0, len - pos) : u, pos);
    }
    return out;
  }
  // Salsa20/8 sobre x (16 palabras), en su sitio
  function salsa8(x) {
    var x0 = x[0], x1 = x[1], x2 = x[2], x3 = x[3], x4 = x[4], x5 = x[5], x6 = x[6], x7 = x[7],
      x8 = x[8], x9 = x[9], x10 = x[10], x11 = x[11], x12 = x[12], x13 = x[13], x14 = x[14], x15 = x[15], t;
    for (var i = 0; i < 8; i += 2) {
      t = x0 + x12; x4 ^= (t << 7) | (t >>> 25); t = x4 + x0; x8 ^= (t << 9) | (t >>> 23);
      t = x8 + x4; x12 ^= (t << 13) | (t >>> 19); t = x12 + x8; x0 ^= (t << 18) | (t >>> 14);
      t = x5 + x1; x9 ^= (t << 7) | (t >>> 25); t = x9 + x5; x13 ^= (t << 9) | (t >>> 23);
      t = x13 + x9; x1 ^= (t << 13) | (t >>> 19); t = x1 + x13; x5 ^= (t << 18) | (t >>> 14);
      t = x10 + x6; x14 ^= (t << 7) | (t >>> 25); t = x14 + x10; x2 ^= (t << 9) | (t >>> 23);
      t = x2 + x14; x6 ^= (t << 13) | (t >>> 19); t = x6 + x2; x10 ^= (t << 18) | (t >>> 14);
      t = x15 + x11; x3 ^= (t << 7) | (t >>> 25); t = x3 + x15; x7 ^= (t << 9) | (t >>> 23);
      t = x7 + x3; x11 ^= (t << 13) | (t >>> 19); t = x11 + x7; x15 ^= (t << 18) | (t >>> 14);
      t = x0 + x3; x1 ^= (t << 7) | (t >>> 25); t = x1 + x0; x2 ^= (t << 9) | (t >>> 23);
      t = x2 + x1; x3 ^= (t << 13) | (t >>> 19); t = x3 + x2; x0 ^= (t << 18) | (t >>> 14);
      t = x5 + x4; x6 ^= (t << 7) | (t >>> 25); t = x6 + x5; x7 ^= (t << 9) | (t >>> 23);
      t = x7 + x6; x4 ^= (t << 13) | (t >>> 19); t = x4 + x7; x5 ^= (t << 18) | (t >>> 14);
      t = x10 + x9; x11 ^= (t << 7) | (t >>> 25); t = x11 + x10; x8 ^= (t << 9) | (t >>> 23);
      t = x8 + x11; x9 ^= (t << 13) | (t >>> 19); t = x9 + x8; x10 ^= (t << 18) | (t >>> 14);
      t = x15 + x14; x12 ^= (t << 7) | (t >>> 25); t = x12 + x15; x13 ^= (t << 9) | (t >>> 23);
      t = x13 + x12; x14 ^= (t << 13) | (t >>> 19); t = x14 + x13; x15 ^= (t << 18) | (t >>> 14);
    }
    x[0] += x0; x[1] += x1; x[2] += x2; x[3] += x3; x[4] += x4; x[5] += x5; x[6] += x6; x[7] += x7;
    x[8] += x8; x[9] += x9; x[10] += x10; x[11] += x11; x[12] += x12; x[13] += x13; x[14] += x14; x[15] += x15;
  }
  var words = 32 * r;
  var x = new Uint32Array(16);
  // BlockMix: el resultado queda en Bk; Y es espacio de trabajo
  function blockMix(Bk, Y) {
    x.set(Bk.subarray(words - 16, words));
    for (var i = 0; i < 2 * r; i++) {
      for (var k = 0; k < 16; k++) x[k] ^= Bk[i * 16 + k];
      salsa8(x);
      Y.set(x, ((i & 1) * r + (i >> 1)) * 16);
    }
    Bk.set(Y);
  }
  var B = pbkdf2(P, S, p * 128 * r);
  var V = new Uint32Array(words * N);
  var X = new Uint32Array(words), Y = new Uint32Array(words);
  for (var i = 0; i < p; i++) {
    var off = i * 128 * r, j, k;
    for (k = 0; k < words; k++)
      X[k] = B[off + 4 * k] | (B[off + 4 * k + 1] << 8) | (B[off + 4 * k + 2] << 16) | (B[off + 4 * k + 3] << 24);
    for (j = 0; j < N; j++) {
      V.set(X, j * words);
      blockMix(X, Y);
    }
    for (j = 0; j < N; j++) {
      var base = (X[words - 16] & (N - 1)) * words;
      for (k = 0; k < words; k++) X[k] ^= V[base + k];
      blockMix(X, Y);
    }
    for (k = 0; k < words; k++) {
      var v = X[k];
      B[off + 4 * k] = v & 255; B[off + 4 * k + 1] = (v >>> 8) & 255;
      B[off + 4 * k + 2] = (v >>> 16) & 255; B[off + 4 * k + 3] = (v >>> 24) & 255;
    }
  }
  return pbkdf2(P, B, dkLen);
}
`;

/**
 * Página de la WebView: sin red (CSP), solo recibe peticiones, calcula y
 * devuelve. Avisa con {ready:true} al cargar.
 */
export const KDF_ENGINE_HTML = `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
</head><body><script>
${SCRYPT_JS}
(function () {
  function send(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  function fromB64(s) { var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  function toB64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  window.__kdf = function (m) {
    setTimeout(function () {
      try {
        var out = scrypt(fromB64(m.pw), fromB64(m.salt), m.N, m.r, m.p, m.dkLen);
        send({ id: m.id, out: toB64(out) });
      } catch (e) {
        send({ id: m.id, error: String((e && e.message) || e) });
      }
    }, 0);
  };
  send({ ready: true });
})();
</script></body></html>`;
