import { Entity, PrimaryGeneratedColumn, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import type { EmailTemplateDateFormat, EmailTemplateType } from '@expense-tracker/shared';
import { User } from './User.entity';
import { VaultGmailWatcher } from './VaultGmailWatcher.entity';
import { Tag } from './Tag.entity';
import { BaseEntity } from './BaseEntity';

/**
 * A user-written pattern for one kind of bank alert email, tried on the emails
 * a Gmail listener (`VaultGmailWatcher`) catches. A matching email becomes a
 * transaction on the device with no AI call. Templates are tried oldest first
 * and the first match wins. A soft-deleted listener's templates are never
 * reached, because they are looked up through live listeners.
 *
 * A tag that is hard-removed drops out of the template when it is read, so the
 * template keeps working.
 */
@Entity('email_templates')
@Index('IDX_email_template_user_watcher', ['userId', 'watcherId'])
export class EmailTemplate extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  userId: string;

  @Column({ type: 'varchar' })
  watcherId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  /** A real email with `{amount}`, `{date}`, `{merchant}`, `{card_last4}` and `{any}` placeholders. */
  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'varchar' })
  dateFormat: EmailTemplateDateFormat;

  /** Logged as an expense or an income when the template matches. */
  @Column({ type: 'varchar', default: 'expense' })
  type: EmailTemplateType;

  /** Ids of the tags the transaction gets. May hold ids of tags removed later; readers drop those. */
  @Column({ type: 'simple-json', default: '[]' })
  tagIds: string[];

  /** Unused since `AddEmailTemplateTagIds` (replaced by `tagIds`). SQLite cannot drop a column that has a foreign key. */
  @Column({ type: 'varchar', nullable: true })
  tagId: string | null;

  /** Optional day of month (1-31) the transaction is booked on, for credit card billing. */
  @Column({ type: 'integer', nullable: true })
  billingDay: number | null;

  @Column({ type: 'text', nullable: true })
  sampleEmail: string | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => VaultGmailWatcher, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'watcherId' })
  watcher: VaultGmailWatcher;

  @ManyToOne(() => Tag, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'tagId' })
  tag: Tag | null;
}
