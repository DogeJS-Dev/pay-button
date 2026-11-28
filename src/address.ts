import { sha256 } from '@noble/hashes/sha256';

export type Network = 'mainnet' | 'testnet';
export type AddressKind = 'p2pkh' | 'p2sh';

export interface ValidAddress {
  ok: true;
  network: Network;
  kind: AddressKind;
  hash160: Uint8Array;
}

export interface InvalidAddress {
  ok: false;
  reason: string;
}

export type AddressResult = ValidAddress | InvalidAddress;

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const VERSIONS: Record<number, { network: Network; kind: AddressKind }> = {
  0x1e: { network: 'mainnet', kind: 'p2pkh' },
  0x16: { network: 'mainnet', kind: 'p2sh' },
  0x71: { network: 'testnet', kind: 'p2pkh' },
  0xc4: { network: 'testnet', kind: 'p2sh' },
};

/** Decodes a Base58 string to bytes, or returns null on an invalid character. */
export function base58Decode(input: string): Uint8Array | null {
  const bytes: number[] = [];
  for (const ch of input) {
    let carry = ALPHABET.indexOf(ch);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += (bytes[i] as number) * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  while (leadingZeros < input.length && input[leadingZeros] === '1') leadingZeros++;
  const out = new Uint8Array(leadingZeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[out.length - 1 - i] = bytes[i] as number;
  return out;
}

/** Encodes bytes as Base58 (used for building test fixtures and the demo address). */
export function base58Encode(bytes: Uint8Array): string {
  const digits: number[] = [];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += (digits[i] as number) << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = '';
  for (const byte of bytes) {
    if (byte !== 0) break;
    out += '1';
  }
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABET[digits[i] as number];
  return out;
}

function checksum(payload: Uint8Array): Uint8Array {
  return sha256(sha256(payload)).subarray(0, 4);
}

/** Base58Check-encodes a version byte plus a 20-byte hash160. */
export function encodeAddress(version: number, hash160: Uint8Array): string {
  const payload = new Uint8Array(21);
  payload[0] = version;
  payload.set(hash160, 1);
  const full = new Uint8Array(25);
  full.set(payload);
  full.set(checksum(payload), 21);
  return base58Encode(full);
}

/** Validates a Dogecoin address (Base58Check, known version bytes). */
export function validateAddress(address: string, network?: Network): AddressResult {
  if (address.length === 0) return { ok: false, reason: 'Address is empty.' };
  const decoded = base58Decode(address);
  if (!decoded) return { ok: false, reason: 'Address contains invalid characters.' };
  if (decoded.length !== 25) return { ok: false, reason: 'Address has the wrong length.' };
  const payload = decoded.subarray(0, 21);
  const expected = checksum(payload);
  const actual = decoded.subarray(21);
  if (!expected.every((b, i) => b === actual[i])) {
    return { ok: false, reason: 'Address checksum does not match.' };
  }
  const info = VERSIONS[payload[0] as number];
  if (!info) return { ok: false, reason: 'Address has an unknown version byte.' };
  if (network && info.network !== network) {
    return { ok: false, reason: `Address is not a ${network} address.` };
  }
  return { ok: true, network: info.network, kind: info.kind, hash160: payload.slice(1) };
}
