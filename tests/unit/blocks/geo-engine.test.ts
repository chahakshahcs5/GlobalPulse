import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BLOCK_REGISTRY,
  CustomBlockSchema,
  GeoStoryBlockSchema,
  type CustomBlockDefinition,
  type MapBlock,
  type StoryBlock,
} from '@ai-news/schemas';
import {
  GeoSceneDirector,
  GeoSvgRenderer,
  MapRenderer,
  analyzeGeoJson,
  bearingDegrees,
  buildGreatCircleArc,
  computeGeoBbox,
  computeGeoCentroid,
  convexHullFeature,
  createBufferPolygon,
  distanceKm,
  polygonAreaSqKm,
  routeLengthKm,
} from '@ai-news/media';
import {
  BLOCK_SAMPLES,
  buildCustomBlockSampleData,
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
  hydrateCustomBlockInstance,
  hydrateTemplate,
  renderCustomHtmlTemplate,
  sanitizeScopedCss,
} from '@ai-news/block-studio';
import { BlockItem, ThreeGlobeGeoAdapter, lngLatToCartesian } from '@ai-news/blocks-ui';
import { exportCustomBlock, exportTemplate } from '@ai-news/block-renderer';

describe('Geospatial Visualization & Storytelling Engine (Unit Suite)', () => {
  it('computes geodesic distances, bearings, great-circle arcs, buffers, hulls, and polygon areas accurately', () => {
    // Mumbai [72.8777, 19.0760] to Delhi [77.2090, 28.6139] ~ 1150 km
    const dist = distanceKm([72.8777, 19.076], [77.209, 28.6139]);
    expect(dist).toBeGreaterThan(1100);
    expect(dist).toBeLessThan(1200);

    const routeLen = routeLengthKm([
      [72.8777, 19.076],
      [72.5714, 23.0225],
      [77.209, 28.6139],
    ]);
    expect(routeLen).toBeGreaterThanOrEqual(dist);

    const brg = bearingDegrees([72.8777, 19.076], [77.209, 28.6139]);
    expect(brg).toBeGreaterThan(10);
    expect(brg).toBeLessThan(35);

    const arc = buildGreatCircleArc([72.5714, 23.0225], [103.8198, 1.3521], 24);
    expect(arc.length).toBe(25);
    expect(arc[0][0]).toBeCloseTo(72.5714, 3);
    expect(arc[arc.length - 1][1]).toBeCloseTo(1.3521, 3);

    const buffer = createBufferPolygon([72.5714, 23.0225], 50, 16);
    expect(buffer.geometry.type).toBe('Polygon');
    const area = polygonAreaSqKm(buffer);
    // Circle of radius 50km -> pi * r^2 ~ 7854 sq km
    expect(area).toBeGreaterThan(7000);
    expect(area).toBeLessThan(8300);

    const hull = convexHullFeature({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [70, 21] } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [74, 21] } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [74, 24] } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [70, 24] } },
      ],
    });
    expect(hull?.geometry.type).toBe('Polygon');

    const analysis = analyzeGeoJson(buffer);
    expect(analysis.featureCount).toBe(1);
    expect(analysis.polygonCount).toBe(1);
    expect(analysis.totalAreaSqKm).toBeGreaterThan(7000);
    expect(computeGeoBbox(buffer)).not.toBeNull();
    expect(computeGeoCentroid(buffer)).not.toBeNull();
  });

  it('controls multi-scene navigation through GeoSceneDirector with clamping and wrap-around', () => {
    const sample = BLOCK_SAMPLES.geo_story[0].data as {
      scenes: Array<Record<string, unknown>>;
    };
    const director = new GeoSceneDirector(sample.scenes as never);

    expect(director.count).toBe(3);
    expect(director.index).toBe(0);
    expect(director.current()?.id).toBe('scene_earth');

    director.next();
    expect(director.index).toBe(1);
    expect(director.current()?.id).toBe('scene_india');

    director.goTo(99);
    expect(director.index).toBe(2);

    director.next();
    expect(director.index).toBe(0);

    director.prev();
    expect(director.index).toBe(2);
  });

  it('projects spherical coordinates evenly onto Three.js globe radius', () => {
    const r = 2.0;
    const eq = lngLatToCartesian(0, 0, r);
    const pole = lngLatToCartesian(0, 90, r);
    const gujarat = lngLatToCartesian(72.5714, 23.0225, r);

    const len = (p: [number, number, number]) => Math.hypot(p[0], p[1], p[2]);
    expect(len(eq)).toBeCloseTo(r, 5);
    expect(len(pole)).toBeCloseTo(r, 5);
    expect(len(gujarat)).toBeCloseTo(r, 5);
    expect(pole[1]).toBeCloseTo(r, 5);
  });

  it('renders orthographic 3D globes and choropleth/arc/HUD SVGs cleanly via GeoSvgRenderer and MapRenderer', () => {
    const globeSvg = GeoSvgRenderer.render(
      {
        title: 'Orbital Trade Routes',
        projection: 'globe',
        camera: { longitude: 68, latitude: 20, zoom: 2.1 },
        layers: [
          {
            id: 'arcs',
            type: 'arc',
            arcs: [
              { from: [72.57, 23.02], to: [55.27, 25.2], label: 'Corridor', color: '#38bdf8' },
            ],
          },
        ],
        statsOverlay: [{ label: 'Freight', value: '84 Mt', delta: '+14%' }],
        sceneTitle: 'Global Projection',
        sceneIndex: 0,
        sceneCount: 2,
      },
      { width: 860, height: 480, theme: 'dark' }
    );
    expect(globeSvg).toContain('<svg');
    expect(globeSvg).toContain('globeSphere');
    expect(globeSvg).toContain('Global Projection');
    expect(globeSvg).toContain('Freight: 84 Mt (+14%)');
    expect(globeSvg).toContain('Scene 1 / 2');

    const mapGlobeFallback = MapRenderer.renderSvgFallback(
      {
        title: 'Global Coverage',
        mapType: 'route',
        center: [65, 22],
        zoom: 2,
        style: 'dark',
        projection: 'globe',
        routes: [
          {
            id: 'r1',
            name: 'Sea Lane',
            coordinates: [
              [72.57, 23.02],
              [55.27, 25.2],
            ],
          },
        ],
      } as MapBlock['data'],
      800,
      450,
      'dark'
    );
    expect(mapGlobeFallback).toContain('globeSphere');
    expect(mapGlobeFallback).toContain('Global Coverage');
  });

  it('validates geo_story schema, registry entry, canonical geo templates, and SSR variants without gray loading boxes', () => {
    expect(BLOCK_REGISTRY.geo_story).toBeDefined();
    expect(BLOCK_REGISTRY.geo_story.category).toBe('map');

    for (const variant of BLOCK_SAMPLES.geo_story) {
      const parsed = GeoStoryBlockSchema.safeParse({
        id: `test_${variant.id}`,
        blockType: 'geo_story',
        sortOrder: 0,
        data: variant.data,
      });
      expect(parsed.success, `Failed schema for geo_story variant ${variant.id}`).toBe(true);

      const ssr = renderToStaticMarkup(
        React.createElement(BlockItem, {
          block: {
            id: `ssr_${variant.id}`,
            blockType: 'geo_story',
            sortOrder: 0,
            data: variant.data,
          } as unknown as StoryBlock,
          theme: 'dark',
        })
      );
      expect(ssr).toContain('<svg');
      expect(ssr).not.toContain('Loading map');
    }

    // Verify map, map_3d, animated_map, and scene_3d also emit vector SVGs on SSR (zero gray boxes)
    const mapSsr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: {
          id: 'ssr_map',
          blockType: 'map',
          sortOrder: 0,
          data: BLOCK_SAMPLES.map[0].data,
        } as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(mapSsr).toContain('<svg');
    expect(mapSsr).not.toContain('Loading map');

    const map3dSsr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: {
          id: 'ssr_map3d',
          blockType: 'map_3d',
          sortOrder: 0,
          data: BLOCK_SAMPLES.map_3d[0].data,
        } as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(map3dSsr).toContain('<svg');
    expect(map3dSsr).not.toContain('Loading map');

    const cinematicTpl = getCanonicalBlockTemplate('geo_cinematic_report')!;
    const regionalTpl = getCanonicalBlockTemplate('geo_regional_analysis')!;
    expect(cinematicTpl).toBeDefined();
    expect(regionalTpl).toBeDefined();

    const sampleData = buildSampleDataForTemplate(cinematicTpl);
    const hydrated = hydrateTemplate(cinematicTpl, sampleData);
    expect(hydrated.ok).toBe(true);
    expect(hydrated.blocks.some((b) => b.blockType === 'geo_story')).toBe(true);
  });

  it('exports geo_cinematic_report to scriptless static HTML and offline interactive HTML', async () => {
    const template = getCanonicalBlockTemplate('geo_cinematic_report')!;
    const data = buildSampleDataForTemplate(template);

    const staticHtml = await exportTemplate(template, data, {
      format: 'html',
      flattenClientBlocks: false,
    });
    const staticText = staticHtml.buffer.toString('utf8');
    expect(staticText).toContain('<svg');
    expect(staticText).not.toContain('<script');
    expect(staticText).not.toContain('Loading map');

    const interactiveHtml = await exportTemplate(template, data, {
      format: 'html',
      flattenClientBlocks: false,
      interactive: true,
    });
    const interactiveText = interactiveHtml.buffer.toString('utf8');
    expect(interactiveText).toContain('geo-story-scenes-payload');
    expect(interactiveText).toContain('Global Projection');
    expect(interactiveText).toContain('Target Hub Zoom');
  });

  it('emits Hipparchus layered SVG groups, arrows, legend colorbar, scale bar, north arrow, compare SSR, terrain diorama & GLB support', () => {
    const layeredSvg = GeoSvgRenderer.render(
      {
        title: 'Groundwater Deficit',
        timestamp: '2024',
        projection: 'mercator',
        camera: { longitude: 75.5, latitude: 23.0, zoom: 4.1 },
        legend: {
          title: 'Aquifer Depletion',
          unit: '% deficit',
          showScaleBar: true,
          showNorthArrow: true,
        },
        layers: [
          {
            id: 'aquifer',
            type: 'fill',
            property: 'deficit',
            colorScale: ['#0ea5e9', '#f59e0b', '#dc2626'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Kachchh', deficit: 71 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [68.8, 21.2],
                        [73.4, 21.2],
                        [73.4, 24.4],
                        [68.8, 24.4],
                        [68.8, 21.2],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        annotations: [
          {
            id: 'pin',
            coordinates: [71.2, 31.8],
            arrowTo: [75.8, 30.3],
            label: 'Punjab',
            value: '84%',
          },
        ],
      },
      { width: 860, height: 480, theme: 'dark' }
    );

    expect(layeredSvg).toContain('<g id="layer-backdrop">');
    expect(layeredSvg).toContain('<g id="layer-landmass">');
    expect(layeredSvg).toContain('<g id="layer-boundaries">');
    expect(layeredSvg).toContain('<g id="layer-data">');
    expect(layeredSvg).toContain('<g id="layer-routes-and-arrows">');
    expect(layeredSvg).toContain('<g id="layer-markers-and-annotations">');
    expect(layeredSvg).toContain('<g id="layer-legend-and-scale">');
    expect(layeredSvg).toContain('<g id="layer-hud">');
    expect(layeredSvg).toContain('<marker id="geoArrow"');
    expect(layeredSvg).toContain('marker-end="url(#geoArrow)"');
    expect(layeredSvg).toContain('id="geoLegendGrad"');
    expect(layeredSvg).toContain('Aquifer Depletion');
    expect(layeredSvg).toContain('% deficit');
    expect(layeredSvg).toContain(' km</text>');
    expect(layeredSvg).toContain('>N</text>');
    expect(layeredSvg).toContain('[2024] Groundwater Deficit');

    const compareVariant = BLOCK_SAMPLES.geo_story.find((v) => v.id === 'water-crisis-compare');
    expect(compareVariant).toBeDefined();

    const compareSsr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: {
          id: 'ssr_compare',
          blockType: 'geo_story',
          sortOrder: 0,
          data: compareVariant!.data,
        } as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(compareSsr).toContain('data-geo-compare');
    expect((compareSsr.match(/<svg/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(compareSsr).toContain('2014');
    expect(compareSsr).toContain('2024');
    expect(compareSsr).toContain('Layered SVG');
    expect(compareSsr).toContain('GLB 3D');
    expect(compareSsr).toContain('3D Terrain Block');

    const dioramaParsed = GeoStoryBlockSchema.safeParse({
      id: 'diorama_test',
      blockType: 'geo_story',
      sortOrder: 0,
      data: {
        layout: 'editorial',
        renderer: 'terrain_diorama',
        title: 'Himalayan Relief Block',
        terrainExaggeration: 2.2,
        scenes: [
          {
            id: 's1',
            title: 'Upper Indus Basin',
            timestamp: '2025',
            durationMs: 3000,
            camera: { longitude: 76.5, latitude: 33.0, zoom: 5.2, pitch: 54, bearing: -30 },
          },
        ],
      },
    });
    expect(dioramaParsed.success).toBe(true);
    expect(typeof ThreeGlobeGeoAdapter.prototype.exportGlb).toBe('function');
    expect(typeof ThreeGlobeGeoAdapter.prototype.setMode).toBe('function');
  });

  it('supports first-class 2D map projections, flat map_2d stories, zoomed point fallback, and geo_2d_atlas template', async () => {
    for (const proj of ['natural_earth', 'equal_earth', 'equirectangular'] as const) {
      const svg = GeoSvgRenderer.render(
        {
          title: `2D Atlas (${proj})`,
          projection: proj,
          camera: { longitude: 20, latitude: 15, zoom: 1.5 },
          layers: [
            {
              id: 'hub-density',
              type: 'fill',
              property: 'pop',
              colorScale: ['#0ea5e9', '#f59e0b'],
              geojson: {
                type: 'FeatureCollection',
                features: [
                  {
                    type: 'Feature',
                    properties: { name: 'Maharashtra', pop: 112 },
                    geometry: {
                      type: 'Polygon',
                      coordinates: [
                        [
                          [72.0, 16.0],
                          [80.0, 16.0],
                          [80.0, 22.0],
                          [72.0, 22.0],
                          [72.0, 16.0],
                        ],
                      ],
                    },
                  },
                ],
              },
            },
          ],
          annotations: [{ id: 'pt1', coordinates: [72.88, 19.08], label: 'Mumbai', value: '21M' }],
          legend: { title: 'Urban Hubs', unit: 'pop', showScaleBar: true, showNorthArrow: true },
        },
        { width: 800, height: 420, theme: 'dark' }
      );
      expect(svg).toContain(`data-projection="${proj}"`);
      expect(svg).toContain('data-geo-name="Mumbai"');
      expect(svg).toContain('data-geo-value="21M"');
      expect(svg).toContain('Urban Hubs');
    }

    // Zoomed 2D point-only map should frame locally via GeoSvgRenderer & preserve Coordinates HUD
    const zoomedPointSvg = MapRenderer.renderSvgFallback(
      {
        title: 'Mumbai Rail Cluster',
        center: [72.8777, 19.076],
        zoom: 8,
        projection: 'equirectangular',
        markers: [{ coordinates: [72.8777, 19.076], title: 'CSMT Hub' }],
      } as unknown as MapBlock['data'],
      800,
      450,
      'dark'
    );
    expect(zoomedPointSvg).toContain('Coordinates: 19.08°N, 72.88°E | Zoom: 8x');
    expect(zoomedPointSvg).toContain('CSMT Hub');

    const atlas2dVariant = BLOCK_SAMPLES.map.find((v) => v.id === '2d-world-atlas');
    expect(atlas2dVariant).toBeDefined();
    const flatCorridorVariant = BLOCK_SAMPLES.geo_story.find((v) => v.id === '2d-flat-corridor');
    expect(flatCorridorVariant).toBeDefined();

    const atlasSsr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: {
          id: 'ssr_2d_atlas',
          blockType: 'map',
          sortOrder: 0,
          data: atlas2dVariant!.data,
        } as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(atlasSsr).toContain('data-atlas-2d');
    expect(atlasSsr).toContain('Zoom in 2D map');
    expect(atlasSsr).toContain('data-projection="natural_earth"');

    const flatSsr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: {
          id: 'ssr_2d_flat',
          blockType: 'geo_story',
          sortOrder: 0,
          data: flatCorridorVariant!.data,
        } as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(flatSsr).toContain('<svg');
    expect(flatSsr).toContain('2D');

    const tpl2d = getCanonicalBlockTemplate('geo_2d_atlas')!;
    expect(tpl2d).toBeDefined();
    expect(tpl2d.builtIn).toBe(true);
    const html2d = await exportTemplate(tpl2d, buildSampleDataForTemplate(tpl2d), {
      format: 'html',
      flattenClientBlocks: false,
      interactive: true,
    });
    const htmlText = html2d.buffer.toString('utf8');
    expect(htmlText).toContain('data-projection="natural_earth"');
    expect(htmlText).toContain('data-atlas-2d');
    expect(htmlText).toContain('Zoom in 2D map');
  });

  it('hydrates custom_block HTML templates with XSS sanitization, scoped CSS, composite slots, and SSR', async () => {
    expect(BLOCK_REGISTRY.custom_block).toBeDefined();

    const rendered = renderCustomHtmlTemplate(
      `<div class="card" onclick="evil()"><script>alert(9)</script><h4>{{title | Untitled}}</h4>{{#if badge}}<span>{{badge}}</span>{{else}}<span>None</span>{{/if}}<ul>{{#each rows}}<li>{{label}}: {{val}}</li>{{/each}}</ul></div>`,
      {
        title: '<script>xss()</script>Grid Output',
        badge: 'LIVE',
        rows: [
          { label: 'North', val: 42 },
          { label: 'South', val: 58 },
        ],
      }
    );
    expect(rendered).not.toContain('<script>');
    expect(rendered).not.toContain('onclick=');
    expect(rendered).toContain('&lt;script&gt;xss()&lt;/script&gt;Grid Output');
    expect(rendered).toContain('<span>LIVE</span>');
    expect(rendered).toContain('<li>North: 42</li>');
    expect(rendered).toContain('<li>South: 58</li>');

    const scoped = sanitizeScopedCss('.card { color: red; } h4 { margin: 0; }', 'gp-cblk-demo');
    expect(scoped).toContain('.gp-cblk-demo .card');
    expect(scoped).toContain('.gp-cblk-demo h4');

    const def: CustomBlockDefinition = {
      id: 'cblk_unit_1',
      blockType: 'grid_summary_card',
      name: 'Grid Summary Card',
      description: 'Reusable KPI summary card',
      category: 'data',
      visibility: 'private',
      createdBy: 'usr_unit',
      version: 1,
      fields: [
        { key: 'title', label: 'Title', type: 'string', required: true, example: 'Peak Load' },
        { key: 'mw', label: 'Megawatts', type: 'number', required: false, defaultValue: 512 },
      ],
      defaultData: { mw: 512 },
      renderSpec: {
        mode: 'html_template',
        htmlTemplate: '<div class="kpi"><strong>{{title}}</strong><span>{{mw}} MW</span></div>',
        css: '.kpi { padding: 12px; border: 1px solid #38bdf8; }',
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sample = buildCustomBlockSampleData(def);
    expect(sample.title).toBe('Peak Load');
    expect(sample.mw).toBe(512);

    const hydrated = hydrateCustomBlockInstance(def, 'slot_kpi', 0, {
      data: { title: 'Gujarat Grid', mw: 940 },
    });
    expect(hydrated.issues.length).toBe(0);
    expect(CustomBlockSchema.safeParse(hydrated.block).success).toBe(true);

    const ssr = renderToStaticMarkup(
      React.createElement(BlockItem, {
        block: hydrated.block as unknown as StoryBlock,
        theme: 'dark',
      })
    );
    expect(ssr).toContain('Gujarat Grid');
    expect(ssr).toContain('940 MW');
    expect(ssr).toContain('gp-cblk-slot_kpi');

    const htmlAsset = await exportCustomBlock(
      def,
      { title: 'Standalone Export', mw: 777 },
      {},
      { format: 'html', flattenClientBlocks: false }
    );
    expect(htmlAsset.buffer.toString('utf8')).toContain('Standalone Export');
    expect(htmlAsset.buffer.toString('utf8')).toContain('777 MW');
  });
});
