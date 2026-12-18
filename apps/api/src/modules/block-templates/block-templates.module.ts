import { Module } from '@nestjs/common';
import { BlockTemplatesController } from './block-templates.controller';
import { CustomBlocksController } from './custom-blocks.controller';
import { GeoController } from './geo.controller';
import { PublicRenderController } from './public-render.controller';
import { StudioPlatformController } from './studio-platform.controller';

@Module({
  controllers: [
    BlockTemplatesController,
    CustomBlocksController,
    GeoController,
    StudioPlatformController,
    PublicRenderController,
  ],
})
export class BlockTemplatesModule {}
