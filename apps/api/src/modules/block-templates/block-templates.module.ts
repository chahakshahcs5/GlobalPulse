import { Module } from '@nestjs/common';
import { BlockTemplatesController } from './block-templates.controller';

@Module({
  controllers: [BlockTemplatesController],
})
export class BlockTemplatesModule {}
