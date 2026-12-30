/**
 * Dhihnius Encrypted Vault (.dns) — AES-256-GCM + Integrity Verification
 * Exports & imports single student profiles or full classroom backups safely.
 */
(function (global) {
  'use strict';

  const MAGIC_HEADER = 'DNS1::';
  const APP_PEPPER = 'Dhihnius-GeniusAcademy-DZ-Vault-2026-v1';

  function hasWebCrypto() {
    return !!(global.crypto && global.crypto.subtle && global.TextEncoder && global.TextDecoder);
  }

  function randomBytes(len) {
    const arr = new Uint8Array(len);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  }

  function toBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function fromBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function toHex(bytes) {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic lightweight hash fallback (used only if crypto.subtle is unavailable on file://)
  function fnv1aHash(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0xdeadbeef;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
  }

  function xorStream(dataBytes, keyStr) {
    const out = new Uint8Array(dataBytes.length);
    let state = 0x9e3779b9;
    for (let i = 0; i < keyStr.length; i++) {
      state = Math.imul(state ^ keyStr.charCodeAt(i), 0x85ebca6b);
    }
    for (let i = 0; i < dataBytes.length; i++) {
      state = Math.imul(state ^ (i + 0x27d4eb2d), 0x165667b1);
      const mask = (state >>> 16) & 0xff;
      out[i] = dataBytes[i] ^ mask;
    }
    return out;
  }

  async function sha256Hex(text) {
    if (hasWebCrypto()) {
      const encoded = new TextEncoder().encode(text);
      const buf = await global.crypto.subtle.digest('SHA-256', encoded);
      return toHex(new Uint8Array(buf));
    }
    return 'fb_' + fnv1aHash(text + APP_PEPPER);
  }

  async function deriveAesKey(passphrase, saltBytes) {
    const keyMaterial = await global.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(APP_PEPPER + '::' + (passphrase || '')),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return global.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Hash a local account password with a unique salt.
   */
  async function hashPassword(password, existingSalt) {
    const salt = existingSalt || toHex(randomBytes(12));
    const hash = await sha256Hex(`${salt}::${APP_PEPPER}::${password}`);
    return { salt, hash };
  }

  async function verifyPassword(password, salt, expectedHash) {
    if (!salt || !expectedHash) return false;
    const { hash } = await hashPassword(password, salt);
    return hash === expectedHash;
  }

  /**
   * Encrypt payload (single profile or full classroom bundle) into a .dns file string.
   * @param {Object} data - The export payload
   * @param {Object} options - { type: 'profile'|'bundle', passphrase?: string, summary?: Object }
   */
  async function encryptToDns(data, options = {}) {
    const type = options.type || 'profile';
    const passphrase = (options.passphrase || '').trim();
    const isPasswordProtected = passphrase.length > 0;
    const exportedAt = new Date().toISOString();

    const plainObj = {
      app: 'Dhihnius',
      version: 1,
      type,
      exportedAt,
      data,
    };

    const jsonStr = JSON.stringify(plainObj);
    const checksum = await sha256Hex(jsonStr);
    const saltBytes = randomBytes(16);
    const ivBytes = randomBytes(12);

    let alg = 'AES-256-GCM';
    let cipherB64 = '';

    if (hasWebCrypto()) {
      const key = await deriveAesKey(passphrase, saltBytes);
      const encrypted = await global.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: ivBytes },
        key,
        new TextEncoder().encode(jsonStr)
      );
      cipherB64 = toBase64(new Uint8Array(encrypted));
    } else {
      alg = 'DNS-STREAM-V1';
      const plainBytes = new TextEncoder().encode(jsonStr);
      const cipherBytes = xorStream(plainBytes, `${APP_PEPPER}::${toHex(saltBytes)}::${passphrase}`);
      cipherB64 = toBase64(cipherBytes);
    }

    const envelope = {
      v: 1,
      app: 'Dhihnius',
      type,
      alg,
      locked: isPasswordProtected,
      exportedAt,
      summary: options.summary || null,
      salt: toBase64(saltBytes),
      iv: toBase64(ivBytes),
      chk: checksum.slice(0, 24),
      ct: cipherB64,
    };

    const encodedEnvelope = toBase64(new TextEncoder().encode(JSON.stringify(envelope)));
    return MAGIC_HEADER + encodedEnvelope;
  }

  /**
   * Peek metadata of a .dns file without decrypting (checks validity & whether a passphrase is needed).
   */
  function inspectDnsFile(rawContent) {
    if (typeof rawContent !== 'string' || !rawContent.trim().startsWith(MAGIC_HEADER)) {
      throw new Error('INVALID_DNS_FORMAT');
    }
    try {
      const b64 = rawContent.trim().slice(MAGIC_HEADER.length);
      const json = new TextDecoder().decode(fromBase64(b64));
      const envelope = JSON.parse(json);
      if (!envelope || envelope.app !== 'Dhihnius' || !envelope.ct || !envelope.salt) {
        throw new Error('INVALID_DNS_FORMAT');
      }
      return {
        version: envelope.v,
        type: envelope.type,
        alg: envelope.alg,
        locked: !!envelope.locked,
        exportedAt: envelope.exportedAt,
        summary: envelope.summary || null,
      };
    } catch (err) {
      throw new Error('INVALID_DNS_FORMAT');
    }
  }

  /**
   * Decrypt and verify integrity of a .dns file string.
   */
  async function decryptFromDns(rawContent, passphrase = '') {
    if (typeof rawContent !== 'string' || !rawContent.trim().startsWith(MAGIC_HEADER)) {
      throw new Error('INVALID_DNS_FORMAT');
    }

    let envelope;
    try {
      const b64 = rawContent.trim().slice(MAGIC_HEADER.length);
      envelope = JSON.parse(new TextDecoder().decode(fromBase64(b64)));
    } catch (e) {
      throw new Error('INVALID_DNS_FORMAT');
    }

    const saltBytes = fromBase64(envelope.salt);
    const ivBytes = fromBase64(envelope.iv);
    const cipherBytes = fromBase64(envelope.ct);
    const cleanPass = (passphrase || '').trim();

    let jsonStr = '';
    try {
      if (envelope.alg === 'AES-256-GCM') {
        if (!hasWebCrypto()) throw new Error('WEBCRYPTO_REQUIRED');
        const key = await deriveAesKey(cleanPass, saltBytes);
        const decrypted = await global.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes },
          key,
          cipherBytes
        );
        jsonStr = new TextDecoder().decode(decrypted);
      } else {
        const plainBytes = xorStream(cipherBytes, `${APP_PEPPER}::${toHex(saltBytes)}::${cleanPass}`);
        jsonStr = new TextDecoder().decode(plainBytes);
      }
    } catch (err) {
      if (err && err.message === 'WEBCRYPTO_REQUIRED') throw err;
      throw new Error(envelope.locked ? 'WRONG_PASSPHRASE' : 'CORRUPTED_OR_TAMPERED');
    }

    // Verify SHA-256 integrity checksum
    const expectedChk = (await sha256Hex(jsonStr)).slice(0, 24);
    if (envelope.chk && expectedChk !== envelope.chk) {
      throw new Error(envelope.locked ? 'WRONG_PASSPHRASE' : 'CORRUPTED_OR_TAMPERED');
    }

    const parsed = JSON.parse(jsonStr);
    if (!parsed || parsed.app !== 'Dhihnius' || !parsed.data) {
      throw new Error('CORRUPTED_OR_TAMPERED');
    }
    return parsed;
  }

  /**
   * Trigger browser file download with .dns extension.
   */
  function downloadDnsFile(dnsString, filenameBase) {
    const safeBase = (filenameBase || 'Dhihnius_Backup')
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 40);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `${safeBase}_${dateStamp}.dns`;

    const blob = new Blob([dnsString], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
  }

  global.DnsVault = {
    hashPassword,
    verifyPassword,
    encryptToDns,
    inspectDnsFile,
    decryptFromDns,
    downloadDnsFile,
  };
})(window);
