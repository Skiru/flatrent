import { HandoverProtocol } from '../../domain/model/handover-protocol.aggregate';
import { TenancyTransaction } from './tenancy-unit-of-work.port';

export interface HandoverProtocolRepository {
  findById(id: string, transaction?: TenancyTransaction): Promise<HandoverProtocol | null>;
  save(
    handover: HandoverProtocol,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void>;
}
export const HANDOVER_PROTOCOL_REPOSITORY_TOKEN = 'HandoverProtocolRepository';
