import {z} from 'zod';
import {type AtomicStorage, type ExclusiveLocks, type KeyValueStorage, type StorageMutation} from './storage';
import {userIdSchema} from './schema';

const ITERATIONS = 600_000;
const envelopeSchema = z.object({
  version: z.literal(1), algorithm: z.literal('AES-256-GCM'), kdf: z.literal('PBKDF2-SHA-256'),
  iterations: z.literal(ITERATIONS), salt: z.string().length(24), iv: z.string().length(16),
  ciphertext: z.string().max(2_800_000).regex(/^[A-Za-z0-9+/]+=*$/),
}).strict();
type Envelope = z.infer<typeof envelopeSchema>;
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
const decode = (text: string) => Uint8Array.from(atob(text), character => character.charCodeAt(0));
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const encoder = new TextEncoder();
function envelope(raw: string): Envelope {
  if (raw.length > 2_900_000) throw new Error('Invalid vault');
  const parsed = envelopeSchema.parse(JSON.parse(raw));
  if (decode(parsed.salt).length !== 16 || decode(parsed.iv).length !== 12) throw new Error('Invalid vault');
  return parsed;
}
async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (passphrase.length < 12 || passphrase.length > 1024) throw new Error('Use a passphrase of 12–1024 characters.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS}, material,
    {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
export const vaultKey = (userId: string) => 'aetiva.behavior.v1.' + userIdSchema.parse(userId);

/** Encrypts the SAME atomic snapshot, including consent and bounded decision evidence. No key is persisted. */
export class EncryptedVault implements AtomicStorage {
  private key: CryptoKey | null;
  private destroyed = false;
  private constructor(private storage: KeyValueStorage, private locks: ExclusiveLocks, readonly partition: string,
    key: CryptoKey, private salt: string) {this.key = key;}
  static async unlock(storage: KeyValueStorage, locks: ExclusiveLocks, userId: string, passphrase: string): Promise<EncryptedVault> {
    const partition = vaultKey(userId);
    return locks.run(partition, async () => {
      const raw = storage.getItem(partition);
      const stored = raw === null ? null : envelope(raw); // Never silently migrate plaintext/unknown formats.
      const salt = stored?.salt ?? encode(random(16));
      const key = await derive(passphrase, decode(salt));
      const vault = new EncryptedVault(storage, locks, partition, key, salt);
      if (stored) await vault.decrypt(stored, key); // Wrong passphrase/tampering must not overwrite anything.
      return vault;
    });
  }
  private aad() {return encoder.encode(JSON.stringify(['aetiva-vault-v1', this.partition]));}
  private async decrypt(stored: Envelope, key: CryptoKey): Promise<string> {
    if (stored.salt !== this.salt) throw new Error('Vault changed; unlock again.');
    const bytes = await crypto.subtle.decrypt({name: 'AES-GCM', iv: decode(stored.iv), additionalData: this.aad()}, key, decode(stored.ciphertext));
    return new TextDecoder().decode(bytes);
  }
  private async encrypt(plaintext: string, key: CryptoKey, salt: string): Promise<string> {
    const bytes = encoder.encode(plaintext);
    if (bytes.length > 2_000_000) throw new Error('Vault capacity exceeded');
    const iv = random(12);
    const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: this.aad()}, key, bytes);
    return JSON.stringify({version: 1, algorithm: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: ITERATIONS,
      salt, iv: encode(iv), ciphertext: encode(new Uint8Array(encrypted))});
  }
  async transaction<T>(partition: string, update: (raw: string | null) => StorageMutation<T> | Promise<StorageMutation<T>>): Promise<T> {
    if (partition !== this.partition) throw new Error('Account mismatch');
    return this.locks.run(partition, async () => {
      const key = this.key;
      if (!key || this.destroyed) throw new Error('Vault is locked');
      const raw = this.storage.getItem(partition);
      const plaintext = raw === null ? null : await this.decrypt(envelope(raw), key);
      const result = await update(plaintext);
      const next = result.next === undefined || result.next === null ? result.next : await this.encrypt(result.next, key, this.salt);
      if (this.key !== key || this.destroyed) throw new Error('Vault locked during operation');
      if (next === null) {this.storage.removeItem(partition); this.lock(); this.destroyed = true;}
      else if (next !== undefined) this.storage.setItem(partition, next);
      return result.value;
    });
  }
  async changePassphrase(passphrase: string): Promise<void> {
    return this.locks.run(this.partition, async () => {
      const previous = this.key;
      if (!previous || this.destroyed) throw new Error('Vault is locked');
      const raw = this.storage.getItem(this.partition);
      if (!raw) throw new Error('Vault is missing');
      const plaintext = await this.decrypt(envelope(raw), previous);
      const salt = encode(random(16));
      const key = await derive(passphrase, decode(salt));
      const next = await this.encrypt(plaintext, key, salt);
      if (this.key !== previous) throw new Error('Vault locked during operation');
      this.storage.setItem(this.partition, next);
      this.key = key; this.salt = salt;
    });
  }
  lock() {this.key = null;}
}
