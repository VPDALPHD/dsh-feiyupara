// One transport budget per request, shared across all message sources.
export const WAKE_MAX_IMAGES = 10
export const CHAT_MAX_IMAGES = 18
export function imageLimit(kind) {
  return kind === '聊天' ? CHAT_MAX_IMAGES : kind === '预判' ? WAKE_MAX_IMAGES : 3
}
