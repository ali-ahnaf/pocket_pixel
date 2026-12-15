import { Between, DataSource, FindOptionsWhere, In, IsNull, Not, Repository } from 'typeorm';
import { AppDataSource } from '../db/data-source';
import { Expense, TransactionType } from '../entities/Expense.entity';
import { TransactionTag } from '../entities/TransactionTag.entity';

export interface TransactionDateFilter {
  month?: number;
  year?: number;
  allTime?: boolean;
  type?: TransactionType;
  /** Empty or omitted means every vault. */
  vaultIds?: string[];
  /** Return only this many rows, largest amount first. */
  top?: number;
}

/**
 * Data-access layer for transactions (one-off expenses/income) and their tag
 * links. The TypeORM repositories are resolved lazily per call so the class can
 * be constructed before the DataSource is initialized, and so a different
 * DataSource can be injected in tests.
 */
export class TransactionsRepository {
  constructor(private readonly dataSource: DataSource = AppDataSource) {}

  private get repo(): Repository<Expense> {
    return this.dataSource.getRepository(Expense);
  }

  private get tagLinkRepo(): Repository<TransactionTag> {
    return this.dataSource.getRepository(TransactionTag);
  }

  findManyForUser(userId: string, filter: TransactionDateFilter): Promise<Expense[]> {
    const where: FindOptionsWhere<Expense> = { userId, interval: IsNull() };

    if (filter.allTime) {
      where.date = Not(IsNull());
    } else {
      where.date = this.buildMonthRange(filter.month!, filter.year!);
    }

    if (filter.type) where.type = filter.type;
    if (filter.vaultIds?.length) where.vaultId = In(filter.vaultIds);

    return this.repo.find({
      where,
      relations: ['transactionTags', 'transactionTags.tag', 'vault'],
      order: filter.top ? { amount: 'DESC', date: 'DESC' } : { updatedAt: 'DESC' },
      take: filter.top,
    });
  }

  findOneForUser(userId: string, id: string): Promise<Expense | null> {
    return this.repo.findOneBy({ userId, interval: IsNull(), id });
  }

  createEntity(data: Partial<Expense>): Expense {
    return this.repo.create(data);
  }

  save(transaction: Expense): Promise<Expense> {
    return this.repo.save(transaction);
  }

  softDelete(id: string): Promise<unknown> {
    return this.repo.softDelete(id);
  }

  /**
   * Replace the tag links for a transaction. The join rows are hard-deleted
   * (not soft-deleted) so the composite primary key can be reinserted without
   * colliding with tombstoned rows.
   */
  async replaceTags(transactionId: string, tagIds: string[]): Promise<void> {
    await this.tagLinkRepo.delete({ transactionId });
    if (tagIds.length > 0) {
      const links = tagIds.map((tagId) => this.tagLinkRepo.create({ transactionId, tagId }));
      await this.tagLinkRepo.save(links);
    }
  }

  /**
   * Tag ids of the user's latest tagged transaction titled `title` (case-insensitive), [] when there is none.
   * Lets a template match that has no tag of its own reuse what the user tagged that merchant last time.
   */
  async findLatestTagIdsByTitle(userId: string, title: string): Promise<string[]> {
    const latest = await this.repo
      .createQueryBuilder('tx')
      .innerJoinAndSelect('tx.transactionTags', 'link')
      .innerJoin('link.tag', 'tag', 'tag.deletedAt IS NULL')
      .where('tx.userId = :userId AND tx.interval IS NULL AND LOWER(tx.title) = LOWER(:title)', { userId, title: title.trim() })
      .orderBy('tx.date', 'DESC')
      .addOrderBy('tx.createdAt', 'DESC')
      .getOne();
    return latest?.transactionTags.map((link) => link.tagId) ?? [];
  }

  private buildMonthRange(month: number, year: number) {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEnd = new Date(year, month, 0);
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(monthEnd.getDate()).padStart(2, '0')}`;
    return Between(startDate, endDate);
  }
}
