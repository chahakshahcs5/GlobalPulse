/**
 * Sample payloads for the maps & process blocks.
 *
 * Each entry is a named, ready-made treatment of one block type. They are
 * deliberately realistic: a chart that says "cases" and "year" tells an
 * editor far more about how the block reads in a story than
 * "Category 1 / 42" does.
 *
 * Every variant is validated against its block's schema by
 * `tests/unit/blocks/block-studio-samples.test.ts`, so a sample can never
 * drift away from the block it demonstrates.
 */
import type { StudioVariant } from '../types';

export const MAP_SAMPLES: Record<string, StudioVariant[]> = {
  map: [
    {
      id: 'points',
      label: 'Points',
      description: 'Markers on a map.',
      data: {
        title: 'The four reporting sites',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 6,
        style: 'dark',
        markers: [
          {
            coordinates: [34.1, 41.4],
            title: 'Northfield',
            description: 'Largest site by filing volume.',
            severity: 'low',
            sourceIds: ['src_review_report'],
          },
          {
            coordinates: [35.2, 40.8],
            title: 'Harbour East',
            description: 'Highest overstatement.',
            severity: 'high',
          },
          {
            coordinates: [33.4, 39.6],
            title: 'Ridgeway',
            description: 'Cleanest verification record.',
            severity: 'low',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'choropleth',
      label: 'Choropleth',
      description: 'Regions shaded by a value.',
      data: {
        title: 'Overstatement by region',
        mapType: 'choropleth',
        center: [34.5, 41.2],
        zoom: 5,
        style: 'light',
        layers: [
          {
            id: 'regions',
            type: 'fill',
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'North', overstatement: 4.2 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [30, 38],
                        [33, 38],
                        [33, 42],
                        [30, 42],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'South', overstatement: 7.1 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [33, 38],
                        [37, 38],
                        [37, 41],
                        [33, 41],
                      ],
                    ],
                  },
                },
              ],
            },
            property: 'overstatement',
            colorScale: ['#dbeafe', '#1d4ed8'],
          },
        ],
        methodology: 'Overstatement computed from independently verified filings.',
      },
    },
    {
      id: 'route',
      label: 'Route',
      description: 'A path across the map.',
      data: {
        title: 'The eastern spur',
        mapType: 'route',
        center: [34.8, 40.9],
        zoom: 8,
        style: 'dark',
        routes: [
          {
            id: 'r1',
            name: 'Eastern spur',
            description: 'The corridor walked by the line crews.',
            coordinates: [
              [34.2, 40.4],
              [34.6, 40.7],
              [35.1, 41.0],
              [35.6, 41.4],
            ],
          },
        ],
      },
    },
    {
      id: 'heatmap',
      label: 'Heatmap',
      description: 'Intensity laid over the map, rather than a value per region.',
      data: {
        title: 'Where the overstatement is concentrated',
        mapType: 'heatmap',
        center: [34.5, 41.2],
        zoom: 5,
        style: 'light',
        layers: [
          {
            id: 'overstatement-heat',
            type: 'heatmap',
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'North', intensity: 4.2 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [30, 38],
                        [33, 38],
                        [33, 42],
                        [30, 42],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'South', intensity: 7.1 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [33, 38],
                        [37, 38],
                        [37, 41],
                        [33, 41],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'East', intensity: 2.4 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [37, 38],
                        [40, 38],
                        [40, 41],
                        [37, 41],
                      ],
                    ],
                  },
                },
              ],
            },
            property: 'intensity',
            colorScale: ['#fef3c7', '#b45309'],
          },
        ],
        methodology: 'Intensity is the median overstatement in each region.',
      },
    },
    {
      id: 'comparison',
      label: 'Comparison',
      description: 'Two regions set against each other on the same map.',
      data: {
        title: 'Northfield against Harbour East',
        mapType: 'comparison',
        center: [34.5, 41.2],
        zoom: 6,
        style: 'dark',
        markers: [
          {
            coordinates: [34.1, 41.4],
            title: 'Northfield',
            description: 'Median overstatement 9.4 per cent. A second sign-off throughout.',
            severity: 'low',
            entityIds: ['ent_northfield'],
          },
          {
            coordinates: [35.2, 40.8],
            title: 'Harbour East',
            description: 'Median overstatement 14.2 per cent. No second sign-off.',
            severity: 'high',
            entityIds: ['ent_harbour_east'],
          },
        ],
        comparisonRegionIds: ['Northfield', 'Harbour East'],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'streets',
      label: 'A street map',
      description: 'The same markers, drawn on a street-style map.',
      data: {
        title: 'The four reporting sites',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 9,
        style: 'streets',
        markers: [
          {
            coordinates: [34.1, 41.4],
            title: 'Northfield',
            description: 'Largest site by filing volume.',
            icon: 'building',
            severity: 'low',
          },
          {
            coordinates: [35.2, 40.8],
            title: 'Harbour East',
            description: 'Highest overstatement.',
            icon: 'alert',
            severity: 'high',
          },
          {
            coordinates: [33.4, 39.6],
            title: 'Ridgeway',
            description: 'Cleanest verification record.',
            icon: 'check',
            severity: 'low',
          },
          {
            coordinates: [32.4, 38.7],
            title: 'Coastal',
            description: 'No verification step at all.',
            icon: 'alert',
            severity: 'high',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'satellite',
      label: 'A satellite map',
      description: 'The same markers, drawn on imagery rather than on streets.',
      data: {
        title: 'The four reporting sites',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 10,
        style: 'satellite',
        markers: [
          {
            coordinates: [34.1, 41.4],
            title: 'Northfield',
            description: 'Largest site by filing volume.',
            severity: 'low',
          },
          {
            coordinates: [35.2, 40.8],
            title: 'Harbour East',
            description: 'Highest overstatement.',
            severity: 'critical',
          },
          {
            coordinates: [33.4, 39.6],
            title: 'Ridgeway',
            description: 'Cleanest verification record.',
            severity: 'low',
          },
          {
            coordinates: [32.4, 38.7],
            title: 'Coastal',
            description: 'No verification step at all.',
            severity: 'high',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'dark',
      label: 'A dark map',
      description: 'The same markers on a dark basemap, for a dark page.',
      data: {
        title: 'The four reporting sites',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 8,
        style: 'dark',
        markers: [
          { coordinates: [34.1, 41.4], title: 'Northfield', severity: 'low' },
          { coordinates: [35.2, 40.8], title: 'Harbour East', severity: 'critical' },
          { coordinates: [33.4, 39.6], title: 'Ridgeway', severity: 'low' },
          { coordinates: [32.4, 38.7], title: 'Coastal', severity: 'high' },
        ],
        showControls: true,
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'tilted',
      label: 'A tilted map',
      description: 'The camera is tilted, so the buildings stand up off the map.',
      data: {
        title: 'The four reporting sites, from above',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 12,
        style: 'streets',
        pitch: 60,
        bearing: -20,
        markers: [
          { coordinates: [34.1, 41.4], title: 'Northfield', severity: 'low' },
          { coordinates: [35.2, 40.8], title: 'Harbour East', severity: 'critical' },
          { coordinates: [33.4, 39.6], title: 'Ridgeway', severity: 'low' },
          { coordinates: [32.4, 38.7], title: 'Coastal', severity: 'high' },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'globe',
      label: 'A globe',
      description: 'The round earth, which is the right shape for a story about distance.',
      data: {
        title: 'Where the sites are, in the world',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 2,
        style: 'streets',
        projection: 'globe',
        markers: [
          { coordinates: [34.1, 41.4], title: 'Northfield', severity: 'low' },
          { coordinates: [35.2, 40.8], title: 'Harbour East', severity: 'critical' },
          { coordinates: [33.4, 39.6], title: 'Ridgeway', severity: 'low' },
          { coordinates: [32.4, 38.7], title: 'Coastal', severity: 'high' },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'framed',
      label: 'Framed on its markers',
      description: 'The map frames itself around what it shows, rather than a stated centre.',
      data: {
        title: 'Every site in the review',
        mapType: 'points',
        center: [34.5, 41.2],
        zoom: 6,
        style: 'light',
        fitToMarkers: true,
        markers: [
          { coordinates: [34.1, 41.4], title: 'Northfield', severity: 'low' },
          { coordinates: [35.2, 40.8], title: 'Harbour East', severity: 'critical' },
          { coordinates: [33.4, 39.6], title: 'Ridgeway', severity: 'low' },
          { coordinates: [32.4, 38.7], title: 'Coastal', severity: 'high' },
          { coordinates: [33.9, 40.5], title: 'Westmarsh', severity: 'medium' },
          { coordinates: [34.8, 40.1], title: 'Kestrel', severity: 'medium' },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: '2d-world-atlas',
      label: '2D World Atlas (Natural Earth)',
      description:
        'Flat 2D vector world choropleth using Natural Earth projection with color ramp legend and interactive pan/zoom.',
      data: {
        title: 'Global Renewable Capacity by Region (2D Atlas)',
        mapType: 'choropleth',
        center: [25, 22],
        zoom: 1.8,
        style: 'dark',
        projection: 'natural_earth',
        legend: {
          title: 'Clean Grid Share',
          unit: '%',
          showScaleBar: true,
          showNorthArrow: true,
        },
        layers: [
          {
            id: 'regional-share',
            type: 'fill',
            property: 'share',
            colorScale: ['#0ea5e9', '#10b981', '#f59e0b'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'South Asia Corridor', share: 64 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [68, 8],
                        [88, 8],
                        [88, 32],
                        [68, 32],
                        [68, 8],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Western Europe Grid', share: 78 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [-5, 42],
                        [18, 42],
                        [18, 56],
                        [-5, 56],
                        [-5, 42],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        markers: [
          { coordinates: [72.57, 23.02], title: 'Gujarat Solar Hub', severity: 'low' },
          { coordinates: [10.45, 51.16], title: 'Central Europe Interconnect', severity: 'low' },
        ],
        sourceAttribution: 'Global Energy Atlas 2D',
      },
    },
  ],

  animated_map: [
    {
      id: 'scrubber',
      label: 'Scrubber',
      description: 'The frames with a scrubber the reader drags.',
      data: {
        layout: 'scrubber',
        title: 'How the outbreak spread',
        description: 'Confirmed cases by reporting date.',
        valueLabel: 'Confirmed cases',
        unit: 'cases',
        frames: [
          {
            at: '2026-03-01',
            label: '1 March',
            points: [{ id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 12 }],
          },
          {
            at: '2026-03-08',
            label: '8 March',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 180 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 64 },
            ],
          },
          {
            at: '2026-03-15',
            label: '15 March',
            points: [
              {
                id: 'p1',
                label: 'Northern coast',
                lng: 34.5,
                lat: 41.2,
                value: 410,
                highlight: true,
              },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 220 },
              { id: 'p3', label: 'Southern valley', lng: 32.4, lat: 38.7, value: 95 },
            ],
          },
        ],
        autoplay: false,
        methodology: 'Case counts by the date each report was published.',
      },
    },
    {
      id: 'slideshow',
      label: 'Slideshow',
      description: 'The frames playing on their own.',
      data: {
        layout: 'slideshow',
        title: 'How the outbreak spread',
        description: 'Confirmed cases by reporting date.',
        valueLabel: 'Confirmed cases',
        unit: 'cases',
        frames: [
          {
            at: '2026-03-01',
            label: '1 March',
            points: [{ id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 12 }],
          },
          {
            at: '2026-03-08',
            label: '8 March',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 180 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 64 },
            ],
          },
          {
            at: '2026-03-15',
            label: '15 March',
            points: [
              {
                id: 'p1',
                label: 'Northern coast',
                lng: 34.5,
                lat: 41.2,
                value: 410,
                highlight: true,
              },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 220 },
              { id: 'p3', label: 'Southern valley', lng: 32.4, lat: 38.7, value: 95 },
            ],
          },
        ],
        autoplay: false,
        methodology: 'Case counts by the date each report was published.',
      },
    },
    {
      id: 'static',
      label: 'Static',
      description: 'One frame, with no scrubber.',
      data: {
        layout: 'static',
        title: 'How the outbreak spread',
        description: 'Confirmed cases by reporting date.',
        valueLabel: 'Confirmed cases',
        unit: 'cases',
        frames: [
          {
            at: '2026-03-01',
            label: '1 March',
            points: [{ id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 12 }],
          },
          {
            at: '2026-03-08',
            label: '8 March',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 180 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 64 },
            ],
          },
          {
            at: '2026-03-15',
            label: '15 March',
            points: [
              {
                id: 'p1',
                label: 'Northern coast',
                lng: 34.5,
                lat: 41.2,
                value: 410,
                highlight: true,
              },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 220 },
              { id: 'p3', label: 'Southern valley', lng: 32.4, lat: 38.7, value: 95 },
            ],
          },
        ],
        autoplay: false,
        methodology: 'Case counts by the date each report was published.',
      },
    },
    {
      id: 'on-a-globe',
      label: 'On a globe',
      description: 'The same spread, drawn on the round earth.',
      data: {
        title: 'How the overstatement spread',
        description: 'Scrub through the frames to see the gap widen.',
        style: 'dark',
        projection: 'globe',
        frames: [
          {
            at: '2024-01-01',
            label: '2024',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 12 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 4 },
            ],
          },
          {
            at: '2025-01-01',
            label: '2025',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 96 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 48 },
              { id: 'p3', label: 'Southern valley', lng: 32.4, lat: 38.7, value: 22 },
            ],
          },
          {
            at: '2026-01-01',
            label: '2026',
            points: [
              { id: 'p1', label: 'Northern coast', lng: 34.5, lat: 41.2, value: 180 },
              { id: 'p2', label: 'Inland', lng: 33.2, lat: 39.9, value: 64 },
              { id: 'p3', label: 'Southern valley', lng: 32.4, lat: 38.7, value: 95 },
            ],
          },
        ],
        valueLabel: 'Overstatement',
        unit: 'GWh',
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'camera-follows',
      label: 'The camera follows',
      description: 'The map moves to wherever the situation has spread to.',
      data: {
        title: 'How the overstatement spread',
        description: 'The camera moves with the spread, so the story is followed.',
        style: 'streets',
        flyToFrame: true,
        frameDurationMs: 1600,
        frames: [
          {
            at: '2024-01-01',
            label: '2024',
            points: [
              { id: 'p1', label: 'Northfield', lng: 34.1, lat: 41.4, value: 4 },
              { id: 'p2', label: 'Harbour East', lng: 35.2, lat: 40.8, value: 6 },
            ],
          },
          {
            at: '2025-01-01',
            label: '2025',
            points: [
              { id: 'p1', label: 'Northfield', lng: 34.1, lat: 41.4, value: 9 },
              { id: 'p2', label: 'Harbour East', lng: 35.2, lat: 40.8, value: 14 },
              { id: 'p3', label: 'Ridgeway', lng: 33.4, lat: 39.6, value: 7 },
            ],
          },
          {
            at: '2026-01-01',
            label: '2026',
            points: [
              { id: 'p1', label: 'Northfield', lng: 34.1, lat: 41.4, value: 18 },
              { id: 'p2', label: 'Harbour East', lng: 35.2, lat: 40.8, value: 41 },
              { id: 'p3', label: 'Ridgeway', lng: 33.4, lat: 39.6, value: 11 },
              { id: 'p4', label: 'Coastal', lng: 32.4, lat: 38.7, value: 26 },
            ],
          },
        ],
        valueLabel: 'Overstatement',
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
  ],

  geo_story: [
    {
      id: 'cinematic-globe',
      label: 'Cinematic 3D Globe',
      description:
        'Automated 3D Earth-to-region camera flight with extruded terrain, great-circle corridors, and stat HUDs.',
      data: {
        layout: 'cinematic',
        renderer: 'auto',
        title: 'Western Corridor Infrastructure & Population Study',
        subtitle:
          'Automated flight from planetary overview across trade corridors to Gujarat industrial districts.',
        style: 'dark',
        projection: 'globe',
        autoplay: false,
        loop: true,
        showControls: true,
        showTimeline: true,
        terrainExaggeration: 1.8,
        buildings3d: true,
        layers: [
          {
            id: 'corridor-arcs',
            name: 'Maritime & Logistics Arcs',
            type: 'arc',
            arcs: [
              {
                from: [72.5714, 23.0225],
                to: [55.2708, 25.2048],
                label: 'Arabian Sea Corridor',
                value: 84,
                color: '#38bdf8',
              },
              {
                from: [72.5714, 23.0225],
                to: [103.8198, 1.3521],
                label: 'Malacca Freight Link',
                value: 67,
                color: '#f59e0b',
              },
            ],
          },
          {
            id: 'district-choropleth',
            name: 'Population Density (3D Extrusion)',
            type: 'fill-extrusion',
            property: 'density',
            colorScale: ['#1e3a8a', '#3b82f6', '#38bdf8'],
            extrusionHeight: 32000,
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Ahmedabad–Gandhinagar', density: 920 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [72.2, 22.7],
                        [73.0, 22.7],
                        [73.0, 23.4],
                        [72.2, 23.4],
                        [72.2, 22.7],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Surat Industrial Belt', density: 760 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [72.6, 20.9],
                        [73.3, 20.9],
                        [73.3, 21.5],
                        [72.6, 21.5],
                        [72.6, 20.9],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        scenes: [
          {
            id: 'scene_earth',
            title: 'Global Orbital Overview',
            narration: 'Camera starts in 3D globe projection showing maritime corridor links.',
            durationMs: 3200,
            transition: 'fly',
            projection: 'globe',
            camera: { longitude: 65, latitude: 20, zoom: 1.9, pitch: 15, bearing: -12 },
            activeLayerIds: ['corridor-arcs'],
            statsOverlay: [
              { label: 'Active Corridors', value: '2 major lanes' },
              { label: 'Peak Throughput', value: '84 Mt/yr', delta: '+14.2%' },
            ],
          },
          {
            id: 'scene_india',
            title: 'Approach Western Coast',
            narration: 'Smooth flyTo descent toward western India and Gulf of Khambhat.',
            durationMs: 3800,
            transition: 'fly',
            projection: 'mercator',
            camera: { longitude: 72.5, latitude: 22.3, zoom: 5.8, pitch: 48, bearing: 22 },
            activeLayerIds: ['corridor-arcs', 'district-choropleth'],
            statsOverlay: [
              { label: 'Urban Growth', value: '3.9% YoY' },
              { label: 'Freight Share', value: '38.4%' },
            ],
          },
          {
            id: 'scene_gujarat_3d',
            title: 'District Extrusions & Clusters',
            narration: 'Pitched 3D camera highlighting district-level population density columns.',
            durationMs: 4200,
            transition: 'ease',
            projection: 'mercator',
            camera: { longitude: 72.6, latitude: 22.4, zoom: 7.4, pitch: 58, bearing: 36 },
            activeLayerIds: ['district-choropleth'],
            annotations: [
              {
                id: 'ann_ahm',
                coordinates: [72.5714, 23.0225],
                label: 'Ahmedabad Hub',
                value: '920 / km²',
                color: '#38bdf8',
                badge: 'Tier 1',
              },
              {
                id: 'ann_srt',
                coordinates: [72.8311, 21.1702],
                label: 'Surat Cluster',
                value: '760 / km²',
                color: '#f59e0b',
              },
            ],
          },
        ],
        markers: [
          {
            coordinates: [72.5714, 23.0225],
            title: 'Ahmedabad',
            description: 'Primary metropolitan anchor.',
            severity: 'low',
          },
          {
            coordinates: [72.8311, 21.1702],
            title: 'Surat',
            description: 'Port and manufacturing corridor.',
            severity: 'medium',
          },
        ],
        sourceAttribution: 'GlobalPulse Geospatial Telemetry',
      },
    },
    {
      id: 'regional-choropleth',
      label: 'Regional Choropleth & Weather',
      description:
        'Multi-layer regional analytics with storm tracks, heatmaps, and district overlays.',
      data: {
        layout: 'editorial',
        renderer: 'maplibre',
        title: 'Monsoon Intensity & Reservoir Catchment Balance',
        subtitle: 'Comparing district rainfall anomalies against basin storage indices.',
        style: 'light',
        projection: 'mercator',
        autoplay: false,
        loop: true,
        showControls: true,
        layers: [
          {
            id: 'catchment-fill',
            name: 'Reservoir Index',
            type: 'fill',
            property: 'storagePct',
            colorScale: ['#fee2e2', '#f59e0b', '#10b981'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Central Basin', storagePct: 86 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [76.5, 21.0],
                        [78.5, 21.0],
                        [78.5, 23.0],
                        [76.5, 23.0],
                        [76.5, 21.0],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Upper Plateau', storagePct: 54 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [74.5, 21.0],
                        [76.5, 21.0],
                        [76.5, 23.0],
                        [74.5, 23.0],
                        [74.5, 21.0],
                      ],
                    ],
                  },
                },
              ],
            },
          },
          {
            id: 'storm-heat',
            name: 'Rainfall Intensity',
            type: 'weather',
            property: 'mm',
            color: '#0ea5e9',
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { mm: 145 },
                  geometry: { type: 'Point', coordinates: [77.4, 22.1] },
                },
                {
                  type: 'Feature',
                  properties: { mm: 92 },
                  geometry: { type: 'Point', coordinates: [75.8, 21.9] },
                },
              ],
            },
          },
        ],
        scenes: [
          {
            id: 'monsoon_overview',
            title: 'Basin Catchment Overview',
            narration:
              'Eastern catchments sit at 86% capacity while western plateaus trail at 54%.',
            durationMs: 3600,
            transition: 'ease',
            camera: { longitude: 76.5, latitude: 22.0, zoom: 5.5, pitch: 25, bearing: 0 },
            activeLayerIds: ['catchment-fill', 'storm-heat'],
            statsOverlay: [
              { label: 'Central Basin', value: '86%', delta: '+11%' },
              { label: 'Deficit Belt', value: '54%', delta: '-9%' },
            ],
          },
          {
            id: 'monsoon_focus',
            title: 'Central Rainfall Corridor',
            narration: 'Zooming into peak 145mm precipitation cell along central watershed.',
            durationMs: 3600,
            transition: 'fly',
            camera: { longitude: 77.4, latitude: 22.1, zoom: 7.2, pitch: 45, bearing: -15 },
            activeLayerIds: ['storm-heat', 'catchment-fill'],
          },
        ],
        sourceAttribution: 'National Hydrological Survey',
      },
    },
    {
      id: 'interactive-editor',
      label: 'Interactive Feature Explorer',
      description:
        'Editable geospatial canvas with polygon buffer tools, metrics, and GeoJSON export.',
      data: {
        layout: 'interactive',
        renderer: 'auto',
        title: 'Custom Corridor & Boundary Planner',
        subtitle:
          'Toggle layers, drop custom markers, measure distances/areas, and export GeoJSON.',
        style: 'streets',
        projection: 'mercator',
        autoplay: false,
        loop: false,
        editableFeatures: true,
        showControls: true,
        buildings3d: true,
        layers: [
          {
            id: 'study-zones',
            name: 'Editable Study Polygons',
            type: 'fill',
            property: 'priority',
            colorScale: ['#bfdbfe', '#2563eb'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Zone Alpha', priority: 90 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [-0.18, 51.48],
                        [-0.08, 51.48],
                        [-0.08, 51.54],
                        [-0.18, 51.54],
                        [-0.18, 51.48],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        routes: [
          {
            id: 'transit-line',
            name: 'Thames Transit Alignment',
            coordinates: [
              [-0.175, 51.495],
              [-0.125, 51.508],
              [-0.085, 51.515],
            ],
            color: '#f59e0b',
          },
        ],
        scenes: [
          {
            id: 'thames_corridor',
            title: 'London Central Alignment',
            narration:
              'Click the map in edit mode to add annotations and compute geodesic metrics.',
            durationMs: 3000,
            transition: 'fly',
            camera: { longitude: -0.1276, latitude: 51.5072, zoom: 12.2, pitch: 45, bearing: 12 },
            activeLayerIds: ['study-zones'],
          },
        ],
        annotations: [
          {
            id: 'westminster',
            coordinates: [-0.1276, 51.5007],
            label: 'Westminster Node',
            value: 'Station A',
            color: '#3b82f6',
          },
        ],
        sourceAttribution: 'Urban Mobility Mapping Studio',
      },
    },
    {
      id: 'water-crisis-compare',
      label: 'Historical Water Comparison',
      description:
        'Side-by-side multi-decade groundwater depletion map comparing 2014 vs 2024 with pointer arrows and color ramp legend.',
      data: {
        layout: 'compare',
        renderer: 'auto',
        title: 'India Groundwater & Reservoir Deficit (2014 vs 2024)',
        subtitle:
          'Side-by-side decade shift showing acute aquifer drawdown across northwest and peninsular basins.',
        style: 'dark',
        projection: 'mercator',
        autoplay: false,
        loop: false,
        showControls: true,
        legend: {
          title: 'Aquifer Depletion',
          unit: '% deficit',
          showScaleBar: true,
          showNorthArrow: true,
        },
        layers: [
          {
            id: 'aquifer-2014',
            name: '2014 Baseline Stress',
            legendLabel: '2014 Deficit Index',
            unit: '%',
            type: 'fill',
            property: 'deficit',
            colorScale: ['#0ea5e9', '#f59e0b', '#dc2626'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Punjab & Haryana', deficit: 42 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [74.2, 28.5],
                        [77.6, 28.5],
                        [77.6, 32.1],
                        [74.2, 32.1],
                        [74.2, 28.5],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Gujarat Kachchh', deficit: 34 },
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
                {
                  type: 'Feature',
                  properties: { name: 'Marathwada Basin', deficit: 29 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [74.8, 17.5],
                        [77.8, 17.5],
                        [77.8, 20.4],
                        [74.8, 20.4],
                        [74.8, 17.5],
                      ],
                    ],
                  },
                },
              ],
            },
          },
          {
            id: 'aquifer-2024',
            name: '2024 Severe Overdraft',
            legendLabel: '2024 Deficit Index',
            unit: '%',
            type: 'fill',
            property: 'deficit',
            colorScale: ['#0ea5e9', '#f59e0b', '#dc2626'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Punjab & Haryana', deficit: 84 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [74.2, 28.5],
                        [77.6, 28.5],
                        [77.6, 32.1],
                        [74.2, 32.1],
                        [74.2, 28.5],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Gujarat Kachchh', deficit: 71 },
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
                {
                  type: 'Feature',
                  properties: { name: 'Marathwada Basin', deficit: 68 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [74.8, 17.5],
                        [77.8, 17.5],
                        [77.8, 20.4],
                        [74.8, 20.4],
                        [74.8, 17.5],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        scenes: [
          {
            id: 'baseline_2014',
            title: '2014 Aquifer Baseline',
            timestamp: '2014',
            comparisonSceneId: 'crisis_2024',
            narration:
              'Seasonal recharge still buffered central Maharashtra and northern Saurashtra aquifers.',
            durationMs: 3200,
            transition: 'ease',
            camera: { longitude: 75.5, latitude: 23.0, zoom: 4.1, pitch: 15, bearing: 0 },
            projection: 'mercator',
            activeLayerIds: ['aquifer-2014'],
            annotations: [
              {
                id: 'punjab_2014',
                coordinates: [71.2, 31.8],
                arrowTo: [75.8, 30.3],
                label: 'Punjab Extraction',
                value: '42% deficit',
                color: '#f59e0b',
              },
            ],
            statsOverlay: [{ label: 'Critical Districts', value: '118', delta: 'Baseline' }],
          },
          {
            id: 'crisis_2024',
            title: '2024 Severe Depletion',
            timestamp: '2024',
            comparisonSceneId: 'baseline_2014',
            narration:
              'Deep tube-well drawdown doubled critical blocks across northwest and peninsular India.',
            durationMs: 3600,
            transition: 'fly',
            camera: { longitude: 75.5, latitude: 23.0, zoom: 4.1, pitch: 35, bearing: -12 },
            projection: 'mercator',
            activeLayerIds: ['aquifer-2024'],
            highlightRegion: {
              name: 'Kachchh & Saurashtra Critical Zone',
              geojson: {
                type: 'FeatureCollection',
                features: [
                  {
                    type: 'Feature',
                    properties: { name: 'Kachchh & Saurashtra' },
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
              fillColor: 'rgba(239, 68, 68, 0.34)',
              strokeColor: '#ef4444',
            },
            annotations: [
              {
                id: 'punjab_2024',
                coordinates: [71.2, 31.8],
                arrowTo: [75.8, 30.3],
                label: 'Punjab Extraction',
                value: '84% deficit',
                color: '#ef4444',
              },
              {
                id: 'marathwada_2024',
                coordinates: [81.0, 18.8],
                arrowTo: [76.3, 19.0],
                label: 'Marathwada Stress',
                value: '68% deficit',
                color: '#ef4444',
              },
            ],
            statsOverlay: [{ label: 'Critical Districts', value: '246', delta: '+108%' }],
          },
        ],
        sourceAttribution: 'Central Ground Water Board · Hydrology Atlas',
      },
    },
    {
      id: '2d-flat-corridor',
      label: '2D Flat Map (Equal Earth / Mercator)',
      description:
        'Dedicated flat 2D regional map with locked pitch=0, Equal Earth projection, scale bar, and interactive feature pan/zoom.',
      data: {
        layout: 'interactive',
        renderer: 'map_2d',
        title: 'Western Rail & Port Freight 2D Schematic',
        subtitle:
          'Top-down 2D cartographic view with route corridors, regional shading, and distance scale bar.',
        style: 'light',
        projection: 'equal_earth',
        autoplay: false,
        loop: false,
        showControls: true,
        legend: {
          title: 'Daily Freight Volume',
          unit: 'k TEU',
          showScaleBar: true,
          showNorthArrow: true,
        },
        layers: [
          {
            id: 'corridor-states',
            name: 'Western Industrial States',
            legendLabel: 'Throughput',
            unit: 'k TEU',
            type: 'fill',
            property: 'throughput',
            colorScale: ['#bfdbfe', '#3b82f6', '#1e3a8a'],
            geojson: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Gujarat Coastal Belt', throughput: 420 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [68.8, 20.5],
                        [73.8, 20.5],
                        [73.8, 24.4],
                        [68.8, 24.4],
                        [68.8, 20.5],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { name: 'Konkan Metro Belt', throughput: 380 },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [72.6, 17.5],
                        [75.8, 17.5],
                        [75.8, 20.4],
                        [72.6, 20.4],
                        [72.6, 17.5],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        ],
        routes: [
          {
            id: 'wdfc',
            name: 'Western Dedicated Freight Corridor',
            coordinates: [
              [72.8777, 19.076],
              [72.5714, 23.0225],
              [75.8577, 26.9124],
              [77.209, 28.6139],
            ],
            color: '#2563eb',
          },
        ],
        scenes: [
          {
            id: 'flat_overview',
            title: '2D Freight Corridor Overview',
            timestamp: '2026',
            narration:
              'Equal-area 2D corridor view from Mumbai (JNPT) through Gujarat ports to Delhi.',
            durationMs: 3000,
            transition: 'ease',
            camera: { longitude: 74.5, latitude: 23.5, zoom: 4.8, pitch: 0, bearing: 0 },
            projection: 'equal_earth',
            activeLayerIds: ['corridor-states'],
          },
        ],
        annotations: [
          {
            id: 'jnpt_pin',
            coordinates: [72.8777, 19.076],
            label: 'JNPT Mumbai',
            value: 'Origin',
            color: '#2563eb',
          },
          {
            id: 'mundra_pin',
            coordinates: [69.7, 22.84],
            label: 'Mundra Port',
            value: '420k TEU',
            color: '#0ea5e9',
          },
        ],
        sourceAttribution: '2D Cartography Atlas',
      },
    },
  ],

  timeline: [
    {
      id: 'vertical',
      label: 'Vertical',
      description: 'The events down the page.',
      data: {
        layout: 'vertical',
        title: 'How the review unfolded',
        description: 'From the first complaint to the published findings.',
        items: [
          {
            date: '12 Mar 2026',
            headline: 'A site challenges its own figure',
            body: 'An analyst at Harbour East asks for a verification step and is told none exists.',
            eventType: 'Origin',
            sourceIds: ['src_review_report'],
          },
          {
            date: '04 Apr 2026',
            headline: 'The newsroom opens an inquiry',
            body: 'Two analysts and a data editor begin re-checking a full year of filings.',
            eventType: 'Investigation',
          },
          {
            date: '22 Jun 2026',
            headline: '1,240 filings re-checked',
            body: 'The sample is complete. The median overstatement is 9.4 per cent.',
            eventType: 'Finding',
            sourceIds: ['src_review_report'],
          },
          {
            date: '01 Oct 2026',
            headline: 'Findings published',
            body: 'The authority publishes a mandatory second sign-off and quarterly public reporting.',
            eventType: 'Outcome',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'horizontal',
      label: 'Horizontal',
      description: 'The events across the page.',
      data: {
        layout: 'horizontal',
        title: 'How the review unfolded',
        description: 'From the first complaint to the published findings.',
        items: [
          {
            date: '12 Mar 2026',
            headline: 'A site challenges its own figure',
            body: 'An analyst at Harbour East asks for a verification step and is told none exists.',
            eventType: 'Origin',
            sourceIds: ['src_review_report'],
          },
          {
            date: '04 Apr 2026',
            headline: 'The newsroom opens an inquiry',
            body: 'Two analysts and a data editor begin re-checking a full year of filings.',
            eventType: 'Investigation',
          },
          {
            date: '22 Jun 2026',
            headline: '1,240 filings re-checked',
            body: 'The sample is complete. The median overstatement is 9.4 per cent.',
            eventType: 'Finding',
            sourceIds: ['src_review_report'],
          },
          {
            date: '01 Oct 2026',
            headline: 'Findings published',
            body: 'The authority publishes a mandatory second sign-off and quarterly public reporting.',
            eventType: 'Outcome',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
    {
      id: 'compact',
      label: 'Compact',
      description: 'The events as a compact list.',
      data: {
        layout: 'compact',
        title: 'How the review unfolded',
        description: 'From the first complaint to the published findings.',
        items: [
          {
            date: '12 Mar 2026',
            headline: 'A site challenges its own figure',
            body: 'An analyst at Harbour East asks for a verification step and is told none exists.',
            eventType: 'Origin',
            sourceIds: ['src_review_report'],
          },
          {
            date: '04 Apr 2026',
            headline: 'The newsroom opens an inquiry',
            body: 'Two analysts and a data editor begin re-checking a full year of filings.',
            eventType: 'Investigation',
          },
          {
            date: '22 Jun 2026',
            headline: '1,240 filings re-checked',
            body: 'The sample is complete. The median overstatement is 9.4 per cent.',
            eventType: 'Finding',
            sourceIds: ['src_review_report'],
          },
          {
            date: '01 Oct 2026',
            headline: 'Findings published',
            body: 'The authority publishes a mandatory second sign-off and quarterly public reporting.',
            eventType: 'Outcome',
          },
        ],
        sourceAttribution: 'GlobalPulse investigations',
      },
    },
  ],

  diagram: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      description: 'A flow diagram drawn from Mermaid.',
      data: {
        title: 'The verification chain',
        format: 'mermaid',
        definition:
          'flowchart TD\n  A[Site reports value] --> B{Second sign-off?}\n  B -->|Yes| C[Value published]\n  B -->|No| D[Value flagged for review]\n  D --> E[Third-party check]\n  E --> C',
        caption: 'Only two of four sites had a second sign-off in place.',
      },
    },
    {
      id: 'sequence',
      label: 'Sequence diagram',
      description: 'A sequence diagram, showing who says what to whom.',
      data: {
        title: 'How a value is checked',
        format: 'sequence',
        definition:
          'sequenceDiagram\n  participant S as Reporting site\n  participant A as Second analyst\n  participant P as The authority\n  S->>A: Value submitted for publication\n  A->>S: Second signature requested\n  S-->>A: Value signed\n  A->>P: Signed value filed\n  P-->>S: Published with methodology',
        caption:
          'The step that was missing at three of the four sites is the second request, between the site and the second analyst.',
      },
    },
    {
      id: 'class',
      label: 'Class diagram',
      description: 'A class diagram, showing the shape of the records.',
      data: {
        title: 'The records behind a filing',
        format: 'mermaid',
        definition:
          'classDiagram\n  class Filing {\n    +string filingId\n    +number reported\n    +number verified\n    +boolean secondSignoff\n  }\n  class Site {\n    +string name\n    +string guidanceStatus\n  }\n  class Analyst {\n    +string name\n    +bool sign(Filing)\n  }\n  Filing --> Site : filed by\n  Analyst --> Filing : signs',
        caption:
          'A filing belongs to a site, and is signed by an analyst who is not the one who produced it.',
      },
    },
    {
      id: 'state',
      label: 'State diagram',
      description: 'A state diagram, showing the states a value moves through.',
      data: {
        title: 'The life of a reported value',
        format: 'mermaid',
        definition:
          'stateDiagram-v2\n  [*] --> Measured\n  Measured --> Submitted\n  Submitted --> Signed : second sign-off\n  Submitted --> Flagged : no sign-off\n  Flagged --> Checked : third-party check\n  Checked --> Signed\n  Signed --> Published\n  Published --> [*]',
        caption:
          'The three sites without a second sign-off never left the Flagged state in the review period.',
      },
    },
    {
      id: 'gantt',
      label: 'Gantt chart',
      description: 'A Gantt chart, showing the work over time.',
      data: {
        title: 'How the review was carried out',
        format: 'mermaid',
        definition:
          'gantt\n  title The review, by phase\n  dateFormat YYYY-MM-DD\n  section Preparation\n  Sample selection      :done, p1, 2026-04-04, 2026-04-25\n  Guidance obtained     :done, p2, 2026-04-20, 2026-05-19\n  section Re-checking\n  Northfield filings    :done, r1, 2026-05-01, 2026-06-12\n  Harbour East filings  :done, r2, 2026-05-08, 2026-06-19\n  Ridgeway filings      :done, r3, 2026-05-08, 2026-06-19\n  section Writing\n  Findings drafted       :done, w1, 2026-06-22, 2026-09-18\n  Publication           :milestone, w2, 2026-10-01, 0d',
        caption: 'Eleven weeks of re-checking, and three months of writing.',
      },
    },
    {
      id: 'captions',
      label: 'With a caption',
      description: 'A flowchart with a caption underneath it.',
      data: {
        title: 'The verification chain',
        format: 'flowchart',
        definition:
          'flowchart TD\n  A[Site reports value] --> B{Second sign-off?}\n  B -->|Yes| C[Value published]\n  B -->|No| D[Value flagged for review]\n  D --> E[Third-party check]\n  E --> C',
        caption:
          'Only two of four sites had a second sign-off in place. The other two reached publication by way of a third-party check, which is slower and more expensive.',
      },
    },
  ],

  flow: [
    {
      id: 'steps',
      label: 'Steps',
      description: 'The steps as numbered steps.',
      data: {
        layout: 'steps',
        title: 'How a value gets published',
        description: 'The path from a site measurement to a published figure.',
        steps: [
          {
            stepNumber: 1,
            title: 'Site measures',
            description: 'The value is captured at the site and submitted.',
            status: 'completed',
            sourceIds: ['src_review_report'],
          },
          {
            stepNumber: 2,
            title: 'Second sign-off',
            description:
              'A second analyst signs off. This step was missing at three of four sites.',
            status: 'active',
            branches: [
              { label: 'Missing', description: 'The value is flagged for review.', nextStep: 3 },
            ],
          },
          {
            stepNumber: 3,
            title: 'Third-party check',
            description: 'A meter check confirms or corrects the value.',
            status: 'pending',
          },
          {
            stepNumber: 4,
            title: 'Publication',
            description: 'The confirmed value is published with its methodology.',
            status: 'pending',
          },
        ],
      },
    },
    {
      id: 'timeline',
      label: 'Timeline',
      description: 'The steps as a timeline.',
      data: {
        layout: 'timeline',
        title: 'How a value gets published',
        description: 'The path from a site measurement to a published figure.',
        steps: [
          {
            stepNumber: 1,
            title: 'Site measures',
            description: 'The value is captured at the site and submitted.',
            status: 'completed',
            sourceIds: ['src_review_report'],
          },
          {
            stepNumber: 2,
            title: 'Second sign-off',
            description:
              'A second analyst signs off. This step was missing at three of four sites.',
            status: 'active',
            branches: [
              { label: 'Missing', description: 'The value is flagged for review.', nextStep: 3 },
            ],
          },
          {
            stepNumber: 3,
            title: 'Third-party check',
            description: 'A meter check confirms or corrects the value.',
            status: 'pending',
          },
          {
            stepNumber: 4,
            title: 'Publication',
            description: 'The confirmed value is published with its methodology.',
            status: 'pending',
          },
        ],
      },
    },
    {
      id: 'cards',
      label: 'Cards',
      description: 'The steps as a card each.',
      data: {
        layout: 'cards',
        title: 'How a value gets published',
        description: 'The path from a site measurement to a published figure.',
        steps: [
          {
            stepNumber: 1,
            title: 'Site measures',
            description: 'The value is captured at the site and submitted.',
            status: 'completed',
            sourceIds: ['src_review_report'],
          },
          {
            stepNumber: 2,
            title: 'Second sign-off',
            description:
              'A second analyst signs off. This step was missing at three of four sites.',
            status: 'active',
            branches: [
              { label: 'Missing', description: 'The value is flagged for review.', nextStep: 3 },
            ],
          },
          {
            stepNumber: 3,
            title: 'Third-party check',
            description: 'A meter check confirms or corrects the value.',
            status: 'pending',
          },
          {
            stepNumber: 4,
            title: 'Publication',
            description: 'The confirmed value is published with its methodology.',
            status: 'pending',
          },
        ],
      },
    },
  ],
};
