import { DataSource, Repository } from 'typeorm';
import { AppDataSource } from '../db/data-source';
import { EmailTemplate } from '../entities/EmailTemplate.entity';

/**
 * Data-access layer for Gmail email templates. Follows the soft-delete pattern
 * scoped to `userId`: `softDelete` never hard-removes a row, and lookups exclude
 * soft-deleted rows by default. Lists come back oldest first, which is the order
 * templates are tried in. The TypeORM repository is resolved lazily per call so
 * the class can be built before the DataSource initializes and a different
 * DataSource can be injected in tests.
 */
export class EmailTemplatesRepository {
  constructor(private readonly dataSource: DataSource = AppDataSource) {}

  private get repo(): Repository<EmailTemplate> {
    return this.dataSource.getRepository(EmailTemplate);
  }

  findManyForUser(userId: string): Promise<EmailTemplate[]> {
    return this.repo.find({ where: { userId }, order: { createdAt: 'ASC' } });
  }

  findManyForWatcher(userId: string, watcherId: string): Promise<EmailTemplate[]> {
    return this.repo.find({ where: { userId, watcherId }, order: { createdAt: 'ASC' } });
  }

  findOneForUser(userId: string, id: string): Promise<EmailTemplate | null> {
    return this.repo.findOne({ where: { userId, id } });
  }

  createEntity(data: Partial<EmailTemplate>): EmailTemplate {
    return this.repo.create(data);
  }

  save(template: EmailTemplate): Promise<EmailTemplate> {
    return this.repo.save(template);
  }

  /** Soft-deletes one template, scoped to its owning user. */
  softDelete(userId: string, id: string): Promise<unknown> {
    return this.repo.softDelete({ userId, id });
  }
}
