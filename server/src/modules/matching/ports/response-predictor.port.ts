import type { PreNotificationFeatureVector } from '../domain/features.builder.js';

export interface PredictorPredictionItem {
  donor_id?: string;
  probability: number;
  calibrated: boolean;
}

export interface PredictorBatchResponse {
  model_version: string;
  feature_schema_version: string;
  predictions: PredictorPredictionItem[];
}

export interface ResponsePredictorPort {
  /**
   * Predict calibrated response probabilities for a batch of candidate donor feature vectors.
   *
   * @param instances Batch of pre-notification feature vectors
   * @param schemaVersion Expected feature schema version (defaults to 'v1')
   * @returns Batch predictions including probabilities and model version
   */
  predict(
    instances: PreNotificationFeatureVector[],
    schemaVersion?: string,
  ): Promise<PredictorBatchResponse>;
}
