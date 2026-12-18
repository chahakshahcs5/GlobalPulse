import { Controller, Post, Body, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { exportGeoStoryScenes, extensionForFormat } from '@ai-news/block-renderer';
import {
  analyzeGeoJson,
  convexHullFeature,
  createBufferPolygon,
  joinTabularToGeoJson,
  s3Storage,
} from '@ai-news/media';
import { z } from 'zod';
import { GeoAnalyzeRequestSchema, GeoRenderScenesRequestSchema } from '@ai-news/schemas';
import { ValidationError, generateId } from '@ai-news/shared';
import { NestAuthGuard, Principal, RequireScope } from '../../common/auth.guard';

@Controller('api/geo')
@UseGuards(NestAuthGuard)
export class GeoController {
  @Post('analyze')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  analyze(@Body() body: unknown) {
    const parsed = GeoAnalyzeRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid geo analysis request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const { geojson, bufferPoint, bufferKm, includeConvexHull } = parsed.data;
    const summary = analyzeGeoJson(geojson);
    const bufferPolygon =
      bufferPoint && bufferKm ? createBufferPolygon(bufferPoint, bufferKm) : undefined;
    const convexHull = includeConvexHull ? convexHullFeature(geojson) : undefined;

    return {
      ...summary,
      ...(bufferPolygon ? { bufferPolygon } : {}),
      ...(convexHull ? { convexHull } : {}),
    };
  }

  @Post('join')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  joinTabular(@Body() body: unknown) {
    const schema = z
      .object({
        rows: z.array(z.record(z.string(), z.unknown())).optional(),
        csv: z.string().optional(),
        regionKey: z.string().optional(),
        valueKey: z.string().optional(),
        latKey: z.string().optional(),
        lngKey: z.string().optional(),
        propertyName: z.string().optional(),
        pointBufferKm: z.number().min(1).max(2000).optional(),
        colorPalette: z.array(z.string()).min(2).max(12).optional(),
      })
      .refine((v) => (Array.isArray(v.rows) && v.rows.length > 0) || Boolean(v.csv?.trim()), {
        message: 'Provide non-empty rows array or csv text.',
      });

    const parsed = schema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid geo join request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    return joinTabularToGeoJson(parsed.data);
  }

  @Post('render-scenes')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async renderScenes(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const parsed = GeoRenderScenesRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid geo render request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const req = parsed.data;
    if (req.delivery === 'upload') {
      AuthService.requireScope(principal, 'news:media');
    }

    const frames = await exportGeoStoryScenes(req.geoStory, {
      format: req.format,
      theme: req.theme,
      width: req.width,
      height: req.height,
      scale: req.deviceScaleFactor,
      quality: req.quality,
    });

    const ext = extensionForFormat(req.format);
    const prefix =
      (req.filename || req.geoStory.title || 'geo-story')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'geo-story';

    if (req.delivery === 'upload') {
      const batchId = generateId('geo');
      const uploaded = [];
      for (const frame of frames) {
        const key = `renders/${principal.organizationId}/${prefix}-${batchId}-scene-${frame.index + 1}.${ext}`;
        const mime = frame.mimeType.split(';')[0].trim();
        const stored = await s3Storage.upload(key, frame.buffer, mime);
        uploaded.push({
          sceneId: frame.sceneId,
          title: frame.title,
          index: frame.index,
          key: stored.key,
          url: stored.url,
          mimeType: mime,
          width: frame.width,
          height: frame.height,
          bytes: frame.buffer.length,
        });
      }
      return {
        id: batchId,
        title: req.geoStory.title,
        format: req.format,
        count: uploaded.length,
        scenes: uploaded,
      };
    }

    return {
      title: req.geoStory.title,
      format: req.format,
      count: frames.length,
      scenes: frames.map((frame) => ({
        sceneId: frame.sceneId,
        title: frame.title,
        index: frame.index,
        mimeType: frame.mimeType,
        width: frame.width,
        height: frame.height,
        bytes: frame.buffer.length,
        bufferBase64: frame.buffer.toString('base64'),
      })),
    };
  }
}
