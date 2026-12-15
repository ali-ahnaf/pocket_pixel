/**
 * Status-only response. Never carries the decrypted client id/secret or tokens
 * back to the client — this resource is write-only from the UI's perspective.
 * `configured` = a client id/secret is stored; `connected` = the user has
 * completed the Gmail consent flow and a refresh token is held.
 */
export interface OAuthCredentialsStatusDto {
  configured: boolean;
  connected: boolean;
  googleEmail?: string;
  /**
   * True once a stored refresh token was rejected as expired/revoked: the client
   * id and secret are still valid, but the user must re-run the consent flow.
   */
  reconnectRequired: boolean;
}

/** A single Gmail label the user can pick for the bank-alert watch. */
export interface GmailLabelDto {
  id: string;
  name: string;
}
