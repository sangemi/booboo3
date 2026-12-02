export const MAX_ACTIVE_SECONDS = 180;

export type PostEngagement = ReturnType<typeof postEngagement>;

export function postEngagement(views: number, averageSeconds: number, body: string) {
  const length = body.replace(/https?:\/\/\S+/g, "").replace(/\s/g, "").length;
  const targetSeconds = Math.max(15, Math.min(90, Math.ceil(length / 12)));
  const clickScore = Math.min(5, views / 2);
  const readingScore = Math.round(Math.min(5, 5 * averageSeconds / targetSeconds) * 10) / 10;
  return {
    views,
    averageSeconds: Math.round(averageSeconds),
    targetSeconds,
    clickScore,
    readingScore,
    score: Math.round((clickScore + readingScore) * 10) / 10,
  };
}
