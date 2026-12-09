import { RefreshSession } from '../../domain/model/refresh-session.entity';
import { AuthTransaction } from './auth-unit-of-work.port';

export interface RefreshSessionRepository {
  findById(id: string, transaction?: AuthTransaction): Promise<RefreshSession | null>;
  save(
    session: RefreshSession,
    expectedVersion: number,
    transaction: AuthTransaction,
  ): Promise<void>;
  revokeAllByUserId(userId: string, transaction: AuthTransaction): Promise<void>;
}
export const REFRESH_SESSION_REPOSITORY_TOKEN = 'RefreshSessionRepository';
