import { z } from "zod";

export const RECOMMENDATION_ALGORITHM_VERSION = "public_beta_rc_v1";

export const recommendationWeightsSchema = z.object({
  freshness: z.number().min(0).max(50),
  socialAffinity: z.number().min(0).max(40),
  circleAffinity: z.number().min(0).max(30),
  interestAffinity: z.number().min(0).max(30),
  campusUtility: z.number().min(0).max(30),
  quality: z.number().min(0).max(30),
  exploration: z.number().min(0).max(20),
  negativeFeedback: z.number().min(20).max(100),
  riskPenalty: z.number().min(20).max(100),
  repetitionPenalty: z.number().min(0).max(50),
});

export const recommendationParametersSchema = z.object({
  candidateLimit: z.number().int().min(100).max(500),
  explorationQuota: z.number().min(0.05).max(0.25),
  maxAuthorPerSession: z.number().int().min(1).max(4),
  maxTypeShare: z.number().min(0.25).max(0.6),
  newCreatorDays: z.number().int().min(7).max(90),
  freshContentHours: z.number().int().min(3).max(48),
  underexposedImpressionThreshold: z.number().int().min(3).max(100),
  sessionMinutes: z.number().int().min(10).max(120),
});

export type RecommendationWeights = z.infer<
  typeof recommendationWeightsSchema
>;
export type RecommendationParameters = z.infer<
  typeof recommendationParametersSchema
>;

export const DEFAULT_RECOMMENDATION_WEIGHTS: RecommendationWeights = {
  freshness: 28,
  socialAffinity: 17,
  circleAffinity: 10,
  interestAffinity: 9,
  campusUtility: 14,
  quality: 14,
  exploration: 8,
  negativeFeedback: 52,
  riskPenalty: 72,
  repetitionPenalty: 18,
};

export const DEFAULT_RECOMMENDATION_PARAMETERS: RecommendationParameters = {
  candidateLimit: 300,
  explorationQuota: 0.15,
  maxAuthorPerSession: 2,
  maxTypeShare: 0.4,
  newCreatorDays: 30,
  freshContentHours: 12,
  underexposedImpressionThreshold: 12,
  sessionMinutes: 30,
};

export function parseRecommendationConfiguration(input: {
  weights?: Record<string, number> | null;
  parameters?: Record<string, number> | null;
}) {
  return {
    weights: recommendationWeightsSchema.parse({
      ...DEFAULT_RECOMMENDATION_WEIGHTS,
      ...(input.weights ?? {}),
    }),
    parameters: recommendationParametersSchema.parse({
      ...DEFAULT_RECOMMENDATION_PARAMETERS,
      ...(input.parameters ?? {}),
    }),
  };
}
