import { SetVaultGmailWatcherInput, VaultGmailWatcherDto } from '@expense-tracker/shared';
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
  async listForUser(userId: string): Promise<VaultGmailWatcherDto[]> {
    const [watchers, vaults] = await Promise.all([this.watchers.findManyForUser(userId), this.vaults.findManyForUser(userId)]);
    const vaultNameById = new Map(vaults.map((vault) => [vault.id, vault.name]));

    return watchers.map((watcher) => ({
      id: watcher.id,
      vaultId: watcher.vaultId,
      vaultName: vaultNameById.get(watcher.vaultId) ?? '',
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
    const watcher = existing ?? this.watchers.createEntity({ userId, vaultId });
    watcher.gmailLabelId = input.gmailLabelId;
    watcher.gmailLabelName = input.gmailLabelName ?? null;
    watcher.subjectFilter = input.subjectFilter?.trim() || null;
    watcher.guidanceHint = input.guidanceHint?.trim() || null;
    watcher.transactionDay = input.transactionDay ?? null;

    await this.watchers.save(watcher);
    logger.info('Saved vault Gmail watcher', { userId, vaultId, watcherId: watcher.id, gmailLabelId: input.gmailLabelId });

    return {
      id: watcher.id,
      vaultId,
      vaultName: vault.name,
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
