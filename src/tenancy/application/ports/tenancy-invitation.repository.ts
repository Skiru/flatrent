import { TenancyInvitation } from '../../domain/model/tenancy-invitation.aggregate';
import { TenancyTransaction } from './tenancy-unit-of-work.port';

export interface TenancyInvitationRepository {
  findById(id: string, transaction?: TenancyTransaction): Promise<TenancyInvitation | null>;
  save(
    invitation: TenancyInvitation,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void>;
}
export const TENANCY_INVITATION_REPOSITORY_TOKEN = 'TenancyInvitationRepository';
