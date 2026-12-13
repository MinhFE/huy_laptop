export const greeting =
  "Chào bạn, bạn muốn tìm laptop cho công việc gì và ngân sách khoảng bao nhiêu?";
export function visibleResult(session, busy, unprocessedInput = false) {
  return !busy &&
    !unprocessedInput &&
    session?.chatStatus === "confirmed" &&
    !session.pendingNeeds
    ? session.result
    : null;
}
