export class ProcessDomainReactionCommand {
  constructor(
    public readonly eventId: string,
    public readonly reactionId: string,
    public readonly reactionVersion: number,
  ) {}
}

export interface ProcessDomainReactionResult {
  readonly success: boolean;
}
