import { SetVaultGmailWatcherInput, VaultGmailWatcherDto, WatcherSource } from '@expense-tracker/shared';
import { AppError } from '../errors/app-error';
import { VaultGmailWatchersRepository } from '../repositories/vault-gmail-watchers.repository';
import { VaultsRepository } from '../repositories/vaults.repository';
import { vaultGmailWatchersRepository, vaultsRepository } from '../repositories';
import { logger } from '.';

/**
 * Business logic for per-vault Gmail watchers. Port of
 * packages/api/src/services/vault-watchers.service.ts without the mailbox
 * watch re-sync: the app has no push watch, `GmailService.sync` reads the
 * watcher rows each time it polls.
 */
export class VaultWatchersService {
  constructor(
    private readonly watchers: VaultGmailWatchersRepository = vaultGmailWatchersRepository,
    private readonly vaults: VaultsRepository = vaultsRepository,
  ) {}

  /** Lists the user's watchers, joined to their vault names for the settings UI. */
  async listForUser(userId: string, source: WatcherSource = 'gmail'): Promise<VaultGmailWatcherDto[]> {
    const [watchers, vaults] = await Promise.all([this.watchers.findManyForUser(userId, source), this.vaults.findManyForUser(userId)]);
    const vaultNameById = new Map(vaults.map((vault) => [vault.id, vault.name]));

    return watchers.map((watcher) => ({
      id: watcher.id,
      vaultId: watcher.vaultId,
      vaultName: vaultNameById.get(watcher.vaultId) ?? '',
      source: watcher.source,
      smsSender: watcher.smsSender,
      gmailLabelId: watcher.gmailLabelId,
      gmailLabelName: watcher.gmailLabelName,
      subjectFilter: watcher.subjectFilter,
      guidanceHint: watcher.guidanceHint,
      transactionDay: watcher.transactionDay,
    }));
  }

  /**
   * Updates the watcher `watcherId` on a vault, or adds a new watcher to the vault when it is omitted.
   * Enforces that the vault (and the watcher) belong to the user.
   */
  async upsert(userId: string, vaultId: string, input: SetVaultGmailWatcherInput, watcherId?: string): Promise<VaultGmailWatcherDto> {
    const vault = await this.vaults.findOneForUser(userId, vaultId);
    if (!vault) throw new AppError('Vault not found', 404);
    if (input.transactionDay !== undefined && !(Number.isInteger(input.transactionDay) && input.transactionDay >= 1 && input.transactionDay <= 31)) {
      throw new AppError('Transaction day must be a whole number from 1 to 31', 400);
    }

    const existing = watcherId ? await this.watchers.findOneForUser(userId, watcherId) : null;
    if (watcherId && existing?.vaultId !== vaultId) throw new AppError('Listener not found', 404);

    // An edit that leaves source or sender out (e.g. the AI node saving only its guidance) keeps the stored ones.
    const source = input.source ?? existing?.source ?? 'gmail';
    const smsSender = source === 'sms' ? (input.smsSender ?? existing?.smsSender ?? '').trim() : undefined;
    if (source === 'sms' && !smsSender) throw new AppError('Enter the SMS sender', 400);

    const watcher = existing ?? this.watchers.createEntity({ userId, vaultId });
    watcher.source = source;
    watcher.smsSender = smsSender ?? null;
    watcher.gmailLabelId = source === 'sms' ? '' : input.gmailLabelId;
    watcher.gmailLabelName = source === 'sms' ? null : (input.gmailLabelName ?? null);
    watcher.subjectFilter = input.subjectFilter?.trim() || null;
    watcher.guidanceHint = input.guidanceHint?.trim() || null;
    watcher.transactionDay = input.transactionDay ?? null;

    await this.watchers.save(watcher);
    logger.info('Saved vault watcher', { userId, vaultId, watcherId: watcher.id, source });

    return {
      id: watcher.id,
      vaultId,
      vaultName: vault.name,
      source: watcher.source,
      smsSender: watcher.smsSender,
      gmailLabelId: watcher.gmailLabelId,
      gmailLabelName: watcher.gmailLabelName,
      subjectFilter: watcher.subjectFilter,
      guidanceHint: watcher.guidanceHint,
      transactionDay: watcher.transactionDay,
    };
  }

  /** Soft-deletes one watcher, scoped to its owning user. */
  async remove(userId: string, watcherId: string): Promise<void> {
    await this.watchers.softDelete(userId, watcherId);
    logger.info('Removed vault Gmail watcher', { userId, watcherId });
  }
}
