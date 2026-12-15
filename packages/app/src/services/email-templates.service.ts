import type { EmailTemplateDto, SaveEmailTemplateInput } from '@expense-tracker/shared';
import { AppError } from '../errors/app-error';
import { validateTemplate } from '../lib/gmail/email-template';
import { EmailTemplatesRepository } from '../repositories/email-templates.repository';
import { TagsRepository } from '../repositories/tags.repository';
import { VaultGmailWatchersRepository } from '../repositories/vault-gmail-watchers.repository';
import { emailTemplatesRepository, tagsRepository, vaultGmailWatchersRepository } from '../repositories';
import { logger } from '.';

const DATE_FORMATS: readonly string[] = ['DMY', 'MDY', 'YMD'];

/**
 * Business logic for Gmail email templates: the patterns a listener tries on an
 * email before AI is asked. Repositories are injected (default to the shared
 * singletons) so the service can be unit-tested against mocks.
 */
export class EmailTemplatesService {
  constructor(
    private readonly templates: EmailTemplatesRepository = emailTemplatesRepository,
    private readonly watchers: VaultGmailWatchersRepository = vaultGmailWatchersRepository,
    private readonly tags: TagsRepository = tagsRepository,
  ) {}

  /** All of a user's templates, oldest first (the order they are tried in). */
  async listForUser(userId: string): Promise<EmailTemplateDto[]> {
    const [templates, tags] = await Promise.all([this.templates.findManyForUser(userId), this.tags.findManyForUser(userId)]);
    const liveTagIds = new Set(tags.map((tag) => tag.id));
    return templates.map((template) => ({
      id: template.id,
      watcherId: template.watcherId,
      name: template.name,
      body: template.body,
      dateFormat: template.dateFormat,
      type: template.type,
      tagIds: template.tagIds.filter((id) => liveTagIds.has(id)),
      billingDay: template.billingDay,
      sampleEmail: template.sampleEmail,
    }));
  }

  /**
   * Updates template `id` on a listener, or adds a new template to the listener when `id` is omitted.
   * Enforces that the listener, the template and the tag belong to the user.
   */
  async save(userId: string, watcherId: string, input: SaveEmailTemplateInput, id?: string): Promise<EmailTemplateDto> {
    const watcher = await this.watchers.findOneForUser(userId, watcherId);
    if (!watcher) throw new AppError('Listener not found', 404);

    const name = input.name?.trim();
    if (!name) throw new AppError('Give the template a name', 400);
    if (name.length > 100) throw new AppError('The template name can be at most 100 characters', 400);
    if (!DATE_FORMATS.includes(input.dateFormat)) throw new AppError('Pick a date format', 400);

    const problem = validateTemplate(input.body ?? '');
    if (problem) throw new AppError(problem, 400);

    const type = input.type ?? 'expense';
    if (type !== 'expense' && type !== 'income') throw new AppError('Pick expense or income', 400);

    const billingDay = input.billingDay ?? null;
    if (billingDay !== null && !(Number.isInteger(billingDay) && billingDay >= 1 && billingDay <= 31)) {
      throw new AppError('Billing day must be a whole number from 1 to 31', 400);
    }

    const tagIds = [...new Set(input.tagIds ?? [])];
    if (tagIds.length > 0 && (await this.tags.countForUser(userId, tagIds)) !== tagIds.length) throw new AppError('Tag not found', 404);

    const existing = id ? await this.templates.findOneForUser(userId, id) : null;
    if (id && existing?.watcherId !== watcherId) throw new AppError('Template not found', 404);

    const template = existing ?? this.templates.createEntity({ userId, watcherId });
    template.name = name;
    template.body = input.body.trim();
    template.dateFormat = input.dateFormat;
    template.type = type;
    template.tagIds = tagIds;
    template.billingDay = billingDay;
    template.sampleEmail = input.sampleEmail?.trim() || null;

    await this.templates.save(template);
    logger.info('Saved email template', { userId, watcherId, templateId: template.id });

    return {
      id: template.id,
      watcherId,
      name: template.name,
      body: template.body,
      dateFormat: template.dateFormat,
      type: template.type,
      tagIds: template.tagIds,
      billingDay: template.billingDay,
      sampleEmail: template.sampleEmail,
    };
  }

  /** Soft-deletes one template, scoped to its owning user. */
  async remove(userId: string, id: string): Promise<void> {
    await this.templates.softDelete(userId, id);
    logger.info('Removed email template', { userId, templateId: id });
  }
}
