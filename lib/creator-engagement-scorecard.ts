export type ScoreMetric = { key: string; weight: number }

export function defaultCreatorEngagementScorecardKey(typeKey: string | null | undefined): "UGC_ONLY" | "HYBRID" {
  return typeKey === "UGC_PRODUCTION" ? "UGC_ONLY" : "HYBRID"
}

export function selectCreatorEngagementScorecardTemplate<T extends { engagement_type_id: string | null; template_key: string }>(templates: T[], engagementTypeId: string | null, typeKey: string | null | undefined): T | undefined {
  if (engagementTypeId) {
    const specific = templates.find((template) => template.engagement_type_id === engagementTypeId)
    if (specific) return specific
  }
  const key = defaultCreatorEngagementScorecardKey(typeKey)
  return templates.find((template) => !template.engagement_type_id && template.template_key === key)
}

export function calculateCreatorEngagementScore(metrics: ScoreMetric[], scores: Record<string, number>): { score: number; classification: string } | null {
  if (!metrics.length || metrics.reduce((sum, metric) => sum + metric.weight, 0) !== 100) return null
  if (metrics.some((metric) => !Number.isFinite(scores[metric.key]) || scores[metric.key] < 0 || scores[metric.key] > 100)) return null
  const score = Math.round(metrics.reduce((sum, metric) => sum + scores[metric.key] * metric.weight, 0)) / 100
  const classification = score >= 90 ? "EXCEPTIONAL" : score >= 75 ? "STRONG" : score >= 60 ? "SATISFACTORY" : score >= 40 ? "BELOW_EXPECTATIONS" : "UNSATISFACTORY"
  return { score, classification }
}
