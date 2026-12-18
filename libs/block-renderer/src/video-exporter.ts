import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { HydratedTemplateResult } from '@ai-news/block-studio';
import {
  GeoSvgRenderer,
  type GeoAnnotation,
  type GeoCameraOptions,
  type GeoLayer,
} from '@ai-news/media';

function interpolateGeoCamera(
  from: GeoCameraOptions,
  to: GeoCameraOptions,
  rawT: number
): GeoCameraOptions {
  const t = Math.max(0, Math.min(1, rawT));
  // Cubic ease-in-out for cinematic pan/zoom transitions
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const lerp = (a: number, b: number) => a + (b - a) * eased;
  return {
    longitude: lerp(from.longitude, to.longitude),
    latitude: lerp(from.latitude, to.latitude),
    zoom: lerp(from.zoom ?? 2, to.zoom ?? 2),
    pitch: lerp(from.pitch ?? 0, to.pitch ?? 0),
    bearing: lerp(from.bearing ?? 0, to.bearing ?? 0),
    altitude:
      from.altitude !== undefined || to.altitude !== undefined
        ? lerp(from.altitude ?? 0, to.altitude ?? 0)
        : undefined,
  };
}
import type { BarChartRaceBlock, GeoStoryBlock } from '@ai-news/schemas';
import { ValidationError } from '@ai-news/shared';
import { renderDocumentWithBrowser, withPreparedRenderPage } from './browser-renderer';
import { renderHydratedTemplateToHtml } from './html-renderer';

export interface VideoExportOptions {
  format: 'mp4' | 'webm' | 'gif';
  title?: string;
  fps?: number;
  durationMs?: number;
  quality?: number;
  timeoutMs?: number;
}

export interface VideoExportResult {
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  slideCount: number;
  frameCount: number;
}

export function isFfmpegAvailable(): boolean {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return probe.status === 0;
}

function encodeFramesWithFfmpeg(
  frameDir: string,
  format: 'mp4' | 'webm' | 'gif',
  fps: number,
  outputFile: string
): void {
  const pattern = path.join(frameDir, 'frame_%04d.png');
  const scaleFilter = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  let args: string[];

  if (format === 'gif') {
    args = [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      pattern,
      '-vf',
      `${scaleFilter},split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
      outputFile,
    ];
  } else if (format === 'webm') {
    args = [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      pattern,
      '-vf',
      scaleFilter,
      '-c:v',
      'libvpx-vp9',
      '-pix_fmt',
      'yuva420p',
      '-b:v',
      '0',
      '-crf',
      '32',
      outputFile,
    ];
  } else {
    args = [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      pattern,
      '-vf',
      scaleFilter,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-preset',
      'veryfast',
      outputFile,
    ];
  }

  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', timeout: 60_000 });
  if (res.status !== 0) {
    throw new ValidationError(
      `FFmpeg failed to encode ${format.toUpperCase()}: ${(res.stderr || res.stdout || '').slice(0, 400)}`
    );
  }
}

function mimeForVideo(format: 'mp4' | 'webm' | 'gif'): string {
  switch (format) {
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'gif':
      return 'image/gif';
  }
}

/**
 * Exports multi-slide templates or multi-scene `geo_story` blocks into animated
 * MP4, WebM, or GIF videos by rendering smooth interpolated frames in headless Chromium
 * and encoding them with FFmpeg.
 */
export async function exportHydratedToVideo(
  hydrated: HydratedTemplateResult,
  options: VideoExportOptions
): Promise<VideoExportResult> {
  if (!isFfmpegAvailable()) {
    throw new ValidationError(
      `Video export (${options.format.toUpperCase()}) requires FFmpeg installed on PATH.`
    );
  }

  const fps = Math.min(30, Math.max(6, options.fps ?? 12));
  const geoBlock = hydrated.blocks.find((b) => b.blockType === 'geo_story') as
    GeoStoryBlock | undefined;
  const raceBlock = hydrated.blocks.find((b) => b.blockType === 'bar_chart_race') as
    BarChartRaceBlock | undefined;
  const theme = hydrated.canvas.theme;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-video-'));
  try {
    let frameIndex = 1;
    let outWidth = hydrated.canvas.width;
    let outHeight = hydrated.canvas.height ?? 675;

    const writePngFrame = (buf: Buffer) => {
      const filename = `frame_${String(frameIndex).padStart(4, '0')}.png`;
      fs.writeFileSync(path.join(tmpDir, filename), buf);
      frameIndex += 1;
    };

    if (geoBlock && geoBlock.data.scenes.length >= 2) {
      // Interpolate smooth camera frames between GeoStory scenes inside a single browser page
      const baseDoc = await renderHydratedTemplateToHtml(hydrated, {
        title: options.title,
        includeClientHydration: false,
      });

      const scenes = geoBlock.data.scenes;
      const maxFrames = Math.min(
        48,
        Math.max(12, Math.round(((options.durationMs ?? 4000) / 1000) * fps))
      );
      const transitions = scenes.length - 1;
      const framesPerTransition = Math.max(4, Math.floor(maxFrames / transitions));

      await withPreparedRenderPage(
        baseDoc,
        {
          canvas: { ...hydrated.canvas, deviceScaleFactor: 1 },
          scale: 1,
          timeoutMs: options.timeoutMs ?? 30_000,
        },
        async ({ page }) => {
          const root = page.locator('#render-root').first();
          const box = await root.boundingBox();
          if (box) {
            outWidth = Math.round(box.width);
            outHeight = Math.round(box.height);
          }

          for (let sIdx = 0; sIdx < transitions; sIdx += 1) {
            const fromScene = scenes[sIdx];
            const toScene = scenes[sIdx + 1];
            const steps = sIdx === transitions - 1 ? framesPerTransition + 1 : framesPerTransition;

            for (let step = 0; step < steps; step += 1) {
              const t = step / Math.max(1, framesPerTransition);
              const fromCam: GeoCameraOptions = {
                longitude: fromScene.camera.longitude,
                latitude: fromScene.camera.latitude,
                zoom: fromScene.camera.zoom,
                pitch: fromScene.camera.pitch,
                bearing: fromScene.camera.bearing,
              };
              const toCam: GeoCameraOptions = {
                longitude: toScene.camera.longitude,
                latitude: toScene.camera.latitude,
                zoom: toScene.camera.zoom,
                pitch: toScene.camera.pitch,
                bearing: toScene.camera.bearing,
              };
              const cam = interpolateGeoCamera(fromCam, toCam, t);
              const activeScene = t < 0.5 ? fromScene : toScene;
              const allLayers = (geoBlock.data.layers ?? []) as GeoLayer[];
              const visibleLayers = activeScene.activeLayerIds?.length
                ? allLayers.filter((l) => activeScene.activeLayerIds!.includes(l.id))
                : allLayers;
              const nextSvg = GeoSvgRenderer.render(
                {
                  title: geoBlock.data.title,
                  sceneTitle: activeScene.title,
                  sceneNarration: activeScene.narration,
                  timestamp: activeScene.timestamp,
                  projection:
                    geoBlock.data.renderer === 'three_globe'
                      ? 'globe'
                      : (activeScene.projection ?? geoBlock.data.projection),
                  style: geoBlock.data.style ?? 'dark',
                  camera: cam,
                  layers: visibleLayers,
                  markers: geoBlock.data.markers,
                  routes: geoBlock.data.routes,
                  annotations: (activeScene.annotations ??
                    geoBlock.data.annotations) as GeoAnnotation[],
                  highlightRegion: activeScene.highlightRegion,
                  statsOverlay: activeScene.statsOverlay,
                  legend: geoBlock.data.legend,
                },
                {
                  width: Math.max(520, hydrated.canvas.width - (hydrated.canvas.padding ?? 40) * 2),
                  height: 460,
                  theme,
                }
              );

              // Swap SVG directly in live DOM and capture PNG
              const htmlWithUpdatedSvg = baseDoc.html.replace(
                /<div[^>]*data-block-type="geo_story"[\s\S]*?<svg[\s\S]*?<\/svg>/,
                (segment) => segment.replace(/<svg[\s\S]*?<\/svg>/, nextSvg)
              );
              await page.setContent(htmlWithUpdatedSvg, { waitUntil: 'domcontentloaded' });
              const png = await page.locator('#render-root').first().screenshot({
                type: 'png',
                animations: 'disabled',
                timeout: 10_000,
              });
              writePngFrame(png);
            }
          }
        }
      );
    } else if (raceBlock && raceBlock.data.frames.length >= 2) {
      // Animate Bar Chart Race progressively across every chronological period frame
      const totalPeriods = raceBlock.data.frames.length;
      const framesPerPeriod = Math.max(
        3,
        Math.round((((options.durationMs ?? 3200) / 1000) * fps) / totalPeriods)
      );
      for (let pIdx = 0; pIdx < totalPeriods; pIdx += 1) {
        const clonedHydrated = structuredClone(hydrated);
        for (const blk of clonedHydrated.blocks) {
          if (blk.id === raceBlock.id && blk.blockType === 'bar_chart_race') {
            blk.data.frames = raceBlock.data.frames.slice(0, pIdx + 1);
          }
        }
        for (const sl of clonedHydrated.slides) {
          for (const slot of sl.slots) {
            if (slot.block.id === raceBlock.id && slot.block.blockType === 'bar_chart_race') {
              slot.block.data.frames = raceBlock.data.frames.slice(0, pIdx + 1);
            }
          }
        }
        const doc = await renderHydratedTemplateToHtml(clonedHydrated, {
          title: options.title,
          includeClientHydration: false,
        });
        const captured = await renderDocumentWithBrowser(doc, {
          format: 'png',
          canvas: { ...clonedHydrated.canvas, deviceScaleFactor: 1 },
          splitSlides: false,
          timeoutMs: options.timeoutMs,
        });
        outWidth = captured.width;
        outHeight = captured.height;
        for (let k = 0; k < framesPerPeriod; k += 1) {
          writePngFrame(captured.buffer);
        }
      }
    } else {
      // Multi-slide presentation or still banner video: capture slides & duplicate to hold duration
      const doc = await renderHydratedTemplateToHtml(hydrated, {
        title: options.title,
        includeClientHydration: true,
      });
      const captured = await renderDocumentWithBrowser(doc, {
        format: 'png',
        canvas: { ...hydrated.canvas, deviceScaleFactor: 1 },
        splitSlides: hydrated.slides.length > 1,
        timeoutMs: options.timeoutMs,
      });
      outWidth = captured.width;
      outHeight = captured.height;

      const slideBuffers =
        captured.slides && captured.slides.length > 0
          ? captured.slides.map((s) => s.buffer)
          : [captured.buffer];
      const framesPerSlide = Math.max(
        fps,
        Math.round((((options.durationMs ?? 3000) / 1000) * fps) / slideBuffers.length)
      );

      for (const slideBuf of slideBuffers) {
        for (let k = 0; k < framesPerSlide; k += 1) {
          writePngFrame(slideBuf);
        }
      }
    }

    const totalFrames = frameIndex - 1;
    const outputFile = path.join(tmpDir, `output.${options.format}`);
    encodeFramesWithFfmpeg(tmpDir, options.format, fps, outputFile);
    const buffer = fs.readFileSync(outputFile);

    return {
      buffer,
      mimeType: mimeForVideo(options.format),
      width: outWidth,
      height: outHeight,
      slideCount: hydrated.slides.length,
      frameCount: totalFrames,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
