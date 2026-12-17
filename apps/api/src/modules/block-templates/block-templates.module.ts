import { Module } from '@nestjs/common';
import { BlockTemplatesController } from './block-templates.controller';
import { CustomBlocksController } from './custom-blocks.controller';
import { GeoController } from './geo.controller';

@Module({
  controllers: [BlockTemplatesController, CustomBlocksController, GeoController],
})
export class BlockTemplatesModule {}
