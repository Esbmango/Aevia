/** Caller must obtain the opaque subject from trusted authentication, never email/name. */
export async function pseudonymousUserId(authenticatedSubject:string,installationSalt:string,cryptoApi:Pick<Crypto,'subtle'>=globalThis.crypto):Promise<string>{
 if(!authenticatedSubject||!installationSalt||installationSalt.length<32)throw new Error('Authenticated subject and installation salt are required');
 const bytes=new TextEncoder().encode(JSON.stringify(['aetiva-behavior-v1',installationSalt,authenticatedSubject]));
 const hash=await cryptoApi.subtle.digest('SHA-256',bytes);
 return 'u_'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
