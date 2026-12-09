import { UserAccount } from '../../domain/model/user-account.aggregate';
import { Email } from '../../domain/model/email.value-object';
import { AuthTransaction } from './auth-unit-of-work.port';

export interface UserAccountRepository {
  findById(id: string, transaction?: AuthTransaction): Promise<UserAccount | null>;
  findByEmail(email: Email, transaction?: AuthTransaction): Promise<UserAccount | null>;
  save(user: UserAccount, expectedVersion: number, transaction: AuthTransaction): Promise<void>;
}
export const USER_ACCOUNT_REPOSITORY_TOKEN = 'UserAccountRepository';
