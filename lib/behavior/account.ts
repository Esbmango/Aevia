import {digest} from './audit';

/** Called only with an identity resolved by the existing server authentication helper. */
export async function behavioralIdentityResponse(authenticatedSubject: string | null): Promise<Response> {
  const headers = {'Cache-Control': 'private, no-store, max-age=0', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'};
  if (!authenticatedSubject) return Response.json({error: 'Authentication required'}, {status: 401, headers});
  const userId = 'u_' + await digest(['aetiva.behavior.account.v1', authenticatedSubject]);
  return Response.json({userId}, {headers});
}
