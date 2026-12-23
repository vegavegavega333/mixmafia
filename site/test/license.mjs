// Licenze di prova con chiavi nuove: stesso formato della funzione "api" (JSON in base64url + firma ECDSA P-256 r||s).
const b64u = (u) => Buffer.from(u).toString('base64url');
export async function newKeys() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', k.publicKey), alg = { name: 'ECDSA', hash: 'SHA-256' };
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', k.privateKey)).toString('base64');
  return {
    jwk: { kty, crv, x, y }, pem: `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`,
    async sign(payload) { const body = b64u(JSON.stringify(payload)); return body + '.' + b64u(new Uint8Array(await crypto.subtle.sign(alg, k.privateKey, new TextEncoder().encode(body)))); },
    async open(tok) { const [body, sig] = tok.split('.'); return await crypto.subtle.verify(alg, k.publicKey, Buffer.from(sig, 'base64url'), new TextEncoder().encode(body)) ? JSON.parse(Buffer.from(body, 'base64url')) : null; },
  };
}
