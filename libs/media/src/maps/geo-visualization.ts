/**
 * Common programmable interface for geospatial rendering backends (MapLibre GL,
 * Three.js 3D Globe, and headless SVG projection fallback).
 *
 * A single scene definition drives interactive explorers, cinematic reports,
 * and automated PNG/PDF/HTML frame exports through the same camera and layer
 * contract.
 */

export type GeoProjectionMode =
  'mercator' | 'natural_earth' | 'equal_earth' | 'equirectangular' | 'globe';

export interface GeoCameraOptions {
  longitude: number;
  latitude: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  altitude?: number;
  durationMs?: number;
  transition?: 'fly' | 'ease' | 'jump';
  projection?: GeoProjectionMode;
}

export type GeoLayerKind =
  'fill' | 'line' | 'circle' | 'heatmap' | 'fill-extrusion' | 'arc' | 'weather' | 'labels';

export interface GeoLayer {
  id: string;
  name?: string;
  legendLabel?: string;
  unit?: string;
  type: GeoLayerKind;
  visible?: boolean;
  geojson?: Record<string, unknown>;
  property?: string;
  colorScale?: string[];
  color?: string;
  opacity?: number;
  extrusionHeight?: number;
  /** Optional great-circle arcs (used when type === 'arc'). */
  arcs?: Array<{
    from: [number, number];
    to: [number, number];
    label?: string;
    value?: number;
    color?: string;
  }>;
}

export interface GeoAnnotation {
  id: string;
  coordinates: [number, number];
  /** Optional target `[lng, lat]` so an editorial pointer arrow connects the callout to a feature. */
  arrowTo?: [number, number];
  label: string;
  description?: string;
  value?: string;
  color?: string;
  badge?: string;
}

export interface GeoStatOverlay {
  label: string;
  value: string;
  delta?: string;
}

export interface GeoSceneDefinition {
  id: string;
  title: string;
  narration?: string;
  timestamp?: string;
  comparisonSceneId?: string;
  durationMs: number;
  transition?: 'fly' | 'ease' | 'jump';
  camera: {
    longitude: number;
    latitude: number;
    zoom: number;
    pitch?: number;
    bearing?: number;
  };
  projection?: GeoProjectionMode;
  activeLayerIds?: string[];
  highlightRegion?: {
    name: string;
    geojson: Record<string, unknown>;
    fillColor?: string;
    strokeColor?: string;
  };
  annotations?: GeoAnnotation[];
  statsOverlay?: GeoStatOverlay[];
  timeIndex?: number;
}

export interface GeoVisualization {
  loadData(data: unknown): Promise<void>;
  setCamera(options: GeoCameraOptions): void;
  flyTo(options: GeoCameraOptions): void;
  addLayer(layer: GeoLayer): void;
  removeLayer(id: string): void;
  setTime(time: Date | number): void;
  exportImage(): Promise<Blob>;
  destroy(): void;
}

/**
 * Deterministic controller for stepping through cinematic geospatial scene
 * sequences, computing active layers, camera targets, and annotations per
 * keyframe. Shared by interactive React players and headless frame exporters.
 */
export class GeoSceneDirector {
  private currentIndex = 0;

  constructor(private readonly scenes: GeoSceneDefinition[]) {}

  get count(): number {
    return this.scenes.length;
  }

  get index(): number {
    return this.currentIndex;
  }

  current(): GeoSceneDefinition | null {
    return this.scenes[this.currentIndex] ?? null;
  }

  goTo(index: number): GeoSceneDefinition | null {
    if (this.scenes.length === 0) return null;
    this.currentIndex = Math.max(0, Math.min(this.scenes.length - 1, index));
    return this.current();
  }

  next(): GeoSceneDefinition | null {
    if (this.scenes.length === 0) return null;
    this.currentIndex = (this.currentIndex + 1) % this.scenes.length;
    return this.current();
  }

  prev(): GeoSceneDefinition | null {
    if (this.scenes.length === 0) return null;
    this.currentIndex = (this.currentIndex - 1 + this.scenes.length) % this.scenes.length;
    return this.current();
  }
}
