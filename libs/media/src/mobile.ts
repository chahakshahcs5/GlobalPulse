/**
 * Browser / React Native-safe subset of `@ai-news/media`.
 *
 * The root barrel (`src/index.ts`) re-exports S3 storage (`@aws-sdk/client-s3`),
 * which pulls in Node built-ins that Metro/Hermes cannot bundle. Mobile blocks
 * only need the pure calculation helpers below.
 */
export {
  SensitivityRenderer,
  expressionReferencesInput,
  type RenderSensitivityOptions,
  type SensitivitySwing,
} from './charts/sensitivity-renderer';
export {
  PredictionScorer,
  type ForecasterScore,
  type CalibrationBucket,
} from './predictions/prediction-scorer';
export { WhatIfModel, type WhatIfComponent, type WhatIfScenario } from './scenarios/what-if-model';
export {
  CorrelationModel,
  type CorrelationCell,
  type CorrelationVariable,
  type CorrelationMatrix,
} from './analysis/correlation-model';
