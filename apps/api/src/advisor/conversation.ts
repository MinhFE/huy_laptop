import { needsSchema } from "../ranking/validation";

export const greeting =
  "Chào bạn, bạn muốn tìm laptop cho công việc gì và ngân sách khoảng bao nhiêu?";
export const outage =
  "Mình đang gặp sự cố kết nối. Cuộc trò chuyện của bạn vẫn được lưu. Bạn thử lại sau ít phút nhé.";
const purposes: Record<string, string> = {
  office_study: "học tập, làm việc văn phòng",
  programming: "học tập và làm việc lập trình",
  gaming: "chơi game",
};
const amount = (n: number) =>
  new Intl.NumberFormat("vi-VN").format(n) + " đồng";
export function confirmedNeeds(
  pending: Record<string, unknown> | null | undefined,
) {
  if (!pending) return null;
  const parsed = needsSchema.safeParse({ ...pending, confirmed: true });
  return parsed.success ? parsed.data : null;
}
export function isConfirmation(text: string) {
  const normalized = text
    .toLowerCase()
    .trim()
    .replace(/[,.!;?…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(?:(?:đúng rồi|đúng nhu cầu|đúng|đồng ý|xác nhận)(?: (?:gợi ý(?: máy)?|tìm máy)(?: đi| nhé)?)?|(?:ok|oke|không cần thêm)(?: hãy)? (?:gợi ý(?: máy)?|tìm máy)(?: đi| nhé)?)$/.test(
    normalized,
  );
}
export function summarizeNeeds(needs: Record<string, any>) {
  const parts: string[] = [];
  if (purposes[needs.purpose]) parts.push("dùng để " + purposes[needs.purpose]);
  if (needs.budgetVnd) parts.push("giá không vượt " + amount(needs.budgetVnd));
  if (needs.minPriceVnd) parts.push("giá từ " + amount(needs.minPriceVnd));
  if (needs.brands?.length) parts.push("hãng " + needs.brands.join(" hoặc "));
  if (needs.minRamGb) parts.push("RAM từ " + needs.minRamGb + " GB");
  if (needs.minSsdGb)
    parts.push(
      "ổ SSD từ " +
        (needs.minSsdGb >= 1000
          ? needs.minSsdGb / 1000 + " TB"
          : needs.minSsdGb + " GB"),
    );
  if (needs.weight)
    parts.push(
      "nặng " +
        (needs.weight.operator === "lt" ? "dưới " : "không quá ") +
        String(needs.weight.kg).replace(".", ",") +
        " kg",
    );
  const summary = parts.length
    ? "Mình hiểu bạn cần laptop " + parts.join(", ") + ". "
    : "";
  const questions = [];
  if (!needs.budgetVnd)
    questions.push("Bạn dự định chi khoảng bao nhiêu tiền cho laptop?");
  if (!needs.purpose)
    questions.push(
      "Bạn dùng máy chủ yếu để học tập, làm việc văn phòng, lập trình hay chơi game?",
    );
  const unresolved = (needs.unresolved ?? []) as string[];
  if (unresolved.length) {
    const issues = unresolved.join(" · ");
    if (/đơn vị tiền tệ/i.test(issues))
      questions.push(
        "Ngân sách mới bạn vừa nói tính bằng triệu đồng hay đồng? Bạn nhắn lại số tiền kèm đơn vị giúp mình nhé.",
      );
    if (
      /nhiều mục đích|vừa .*vừa |lập trình.*(?:chơi game|gaming)/i.test(
        issues,
      ) &&
      needs.purpose
    )
      questions.push(
        "Bạn muốn ưu tiên mục đích nào nhất trong các nhu cầu vừa nêu?",
      );
    if (/Khoảng giá:|\d\s*[-–—]\s*\d/.test(issues))
      questions.push(
        "Với khoảng giá vừa nêu, bạn có chấp nhận máy rẻ hơn mức thấp nhất không?",
      );
    const topics = [
      [/pin/i, "thời lượng pin"],
      [/màn hình|oled|cảm ứng/i, "màn hình và cảm ứng"],
      [/webcam/i, "webcam"],
      [/bàn phím/i, "bàn phím"],
      [/bảo hành/i, "bảo hành"],
      [/cổng/i, "cổng kết nối"],
      [/photoshop|autocad|đồ họa/i, "khả năng chạy phần mềm đồ họa"],
    ] as const;
    const names = topics
      .filter(([pattern]) => pattern.test(issues))
      .map(([, name]) => name);
    if (names.length)
      questions.push(
        "Mình chưa có đủ dữ liệu để kiểm tra " +
          names.join(", ") +
          ". Bạn muốn bỏ yêu cầu này để mình tìm theo các nhu cầu còn lại, hay bổ sung cách chọn khác?",
      );
    else if (!/nhiều mục đích|Khoảng giá:|đơn vị tiền tệ/i.test(issues))
      questions.push(
        "Mình chưa hiểu rõ yêu cầu “" +
          unresolved[0] +
          "”. Bạn nói rõ thêm ý này giúp mình nhé.",
      );
  }
  if (!questions.length && !confirmedNeeds(needs))
    questions.push(
      "Mức giá thấp nhất đang cao hơn ngân sách. Bạn muốn điều chỉnh mức nào?",
    );
  return (
    summary +
    (questions.length
      ? questions.slice(0, 2).join(" ")
      : "Bạn muốn bổ sung tiêu chí nào nữa không? Nếu thông tin đã đúng, hãy xác nhận để mình gợi ý máy nhé.")
  );
}
