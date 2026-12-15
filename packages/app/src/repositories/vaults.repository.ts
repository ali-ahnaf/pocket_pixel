import { DataSource, Repository } from 'typeorm';
import { AppDataSource } from '../db/data-source';
import { Expense } from '../entities/Expense.entity';
import { Vault } from '../entities/Vault.entity';

/**
 * Data-access layer for vaults. The TypeORM repository is resolved lazily per
 * call so a different DataSource can be injected in tests.
 */
export class VaultsRepository {
  constructor(private readonly dataSource: DataSource = AppDataSource) {}

  private get repo(): Repository<Vault> {
    return this.dataSource.getRepository(Vault);
  }

  findManyForUser(userId: string): Promise<Vault[]> {
    return this.repo.find({ where: { userId }, order: { name: 'ASC' } });
  }

  /** All-time net balance (income minus expense) per vault, ignoring recurring templates and deleted rows. Vaults with no transactions are absent. */
  async netBalanceByVault(userId: string): Promise<{ vaultId: string; balance: number }[]> {
    const rows = await this.dataSource
      .getRepository(Expense)
      .createQueryBuilder('e')
      .select('e.vaultId', 'vaultId')
      .addSelect("ROUND(SUM(CASE WHEN e.type = 'income' THEN e.amount ELSE -e.amount END), 2)", 'balance')
      .where('e.userId = :userId', { userId })
      .andWhere('e.interval IS NULL')
      .andWhere('e.deletedAt IS NULL')
      .groupBy('e.vaultId')
      .getRawMany<{ vaultId: string; balance: string | number }>();
    return rows.map((r) => ({ vaultId: r.vaultId, balance: Number(r.balance) }));
  }

  findOneForUser(userId: string, id: string): Promise<Vault | null> {
    return this.repo.findOneBy({ userId, id });
  }

  createEntity(data: Partial<Vault>): Vault {
    return this.repo.create(data);
  }

  save(vault: Vault): Promise<Vault> {
    return this.repo.save(vault);
  }

  remove(vault: Vault): Promise<Vault> {
    return this.repo.remove(vault);
  }

  /**
   * Make a single vault the user's default in one transaction: clear the flag
   * across all the user's vaults, then set it on the chosen one.
   */
  async setDefault(userId: string, id: string): Promise<void> {
    await this.dataSource.manager.transaction(async (em) => {
      await em.update(Vault, { userId }, { isDefault: false });
      await em.update(Vault, { id, userId }, { isDefault: true });
    });
  }
}
