import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AgentAdapterRegistry } from './adapters/registry';
import { AgentGateway } from './gateway/agent-gateway';
import { AcpAuthService } from './acp-auth.service';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';

@Module({
  imports: [AuthModule],
  controllers: [AgentsController],
  providers: [AgentsService, AcpAuthService, AgentAdapterRegistry, AgentGateway],
  exports: [AgentsService, AcpAuthService, AgentAdapterRegistry, AgentGateway],
})
export class AgentsModule {}
