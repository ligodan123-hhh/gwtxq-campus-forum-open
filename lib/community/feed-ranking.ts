import {
  DEFAULT_RECOMMENDATION_WEIGHTS,
  type RecommendationWeights,
} from "@/lib/recommendation-config";

export type FeedRankingSignals = {
  freshness: number;
  relationshipAndInterest?: number;
  socialAffinity?: number;
  circleAffinity?: number;
  interestAffinity?: number;
  campusUtility: number;
  quality: number;
  exploration: number;
  negativeFeedback?: number;
  riskPenalty?: number;
  repetitionPenalty?: number;
};

function clamp(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

/**
 * A shared, explainable score used by mock and API feeds.
 * Authentication badges deliberately do not affect distribution.
 */
export function explainFeedRankingSignals(
  signals: FeedRankingSignals,
  weights: RecommendationWeights = DEFAULT_RECOMMENDATION_WEIGHTS,
) {
  const legacyAffinity = clamp(signals.relationshipAndInterest ?? 0);
  const contributions = {
    freshness: clamp(signals.freshness) * weights.freshness,
    socialAffinity:
      clamp(signals.socialAffinity ?? legacyAffinity * 0.55) *
      weights.socialAffinity,
    circleAffinity:
      clamp(signals.circleAffinity ?? legacyAffinity * 0.25) *
      weights.circleAffinity,
    interestAffinity:
      clamp(signals.interestAffinity ?? legacyAffinity * 0.2) *
      weights.interestAffinity,
    campusUtility: clamp(signals.campusUtility) * weights.campusUtility,
    quality: clamp(signals.quality) * weights.quality,
    exploration: clamp(signals.exploration) * weights.exploration,
    negativeFeedback:
      -clamp(signals.negativeFeedback ?? 0) * weights.negativeFeedback,
    riskPenalty: -clamp(signals.riskPenalty ?? 0) * weights.riskPenalty,
    repetitionPenalty:
      -clamp(signals.repetitionPenalty ?? 0) * weights.repetitionPenalty,
  };
  const total = Object.values(contributions).reduce(
    (sum, contribution) => sum + contribution,
    0,
  );
  return { total, contributions };
}

export function scoreFeedRankingSignals(
  signals: FeedRankingSignals,
  weights: RecommendationWeights = DEFAULT_RECOMMENDATION_WEIGHTS,
) {
  return explainFeedRankingSignals(signals, weights).total;
}

export function stableExplorationValue(key: string) {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return (hash % 1000) / 1000;
}
