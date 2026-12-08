export const reviewIntervals = [1, 3, 7, 14, 30, 60] as const;
export const dayMs = 86_400_000;
export const firstReturns = [0, 1, 3, 7] as const;
export type FirstReturn = typeof firstReturns[number];
export type ReviewStage = 0 | 1 | 2 | 3 | 4 | 5;
export const ratings = { again: '忘记了', hard: '有点模糊', good: '记住了' } as const;
export type Rating = keyof typeof ratings;

export function isRating(value: unknown): value is Rating {
  return typeof value === 'string' && Object.hasOwn(ratings, value);
}

export function isFirstReturn(value: unknown): value is FirstReturn {
  return firstReturns.some((option) => option === value);
}

export function initialReview(days: FirstReturn, now: number) {
  const stage = days === 7 ? 2 : days === 3 ? 1 : 0;
  return { stage, dueAt: now + days * dayMs };
}

export function nextReview(stage: ReviewStage, rating: Rating, reviewedAt: number) {
  const nextStage = (rating === 'again' ? 0 : rating === 'hard' ? Math.min(1, stage) : Math.min(5, stage + 1)) as ReviewStage;
  return { stage: nextStage, interval: reviewIntervals[nextStage], dueAt: reviewedAt + reviewIntervals[nextStage] * dayMs };
}
