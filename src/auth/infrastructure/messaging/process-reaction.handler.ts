import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import {
  ProcessDomainReactionCommand,
  ProcessDomainReactionResult,
} from './process-reaction.command';
import { ProcessDomainReactionUseCase } from './process-reaction.use-case';

@CommandHandler(ProcessDomainReactionCommand)
export class ProcessDomainReactionNestHandler
  implements ICommandHandler<ProcessDomainReactionCommand, ProcessDomainReactionResult>
{
  constructor(private readonly useCase: ProcessDomainReactionUseCase) {}

  public async execute(
    command: ProcessDomainReactionCommand,
  ): Promise<ProcessDomainReactionResult> {
    return this.useCase.execute(command);
  }
}
