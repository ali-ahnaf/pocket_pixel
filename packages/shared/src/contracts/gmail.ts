/**
 * Gmail connection status. Never carries the app password back to the client.
 * `configured` is always true: IMAP with an app password needs no client id/secret.
 * `connected` = Gmail accepted the stored address and app password.
 */
export interface GmailStatusDto {
  configured: boolean;
  connected: boolean;
  googleEmail?: string;
  /** True once Gmail rejected the stored app password: the user must reconnect. */
  reconnectRequired: boolean;
}

/** A single Gmail label the user can pick for the bank-alert watch. */
export interface GmailLabelDto {
  id: string;
  name: string;
}
