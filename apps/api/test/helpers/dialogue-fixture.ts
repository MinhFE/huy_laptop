// Deterministic model transcripts for service/browser plumbing tests only.
// These are not a language parser; real language behavior has a separate live suite.
import {
  interpretDialogue,
  type DialogueOptions,
  type DialogueTurn,
} from "../../src/advisor/dialogue";
const base = {
  budgetVnd: 20000000,
  purpose: "programming" as const,
  brands: [],
  unresolved: [] as string[],
};
export function fixtureTurn(
  text: string,
  current: Record<string, unknown>,
  options: DialogueOptions = {},
): DialogueTurn {
  const { confirmed, ...saved } = current;
  const draft = {
    brands: [],
    unresolved: [],
    ...saved,
  } as DialogueTurn["needs"];
  if (options.phase === "recommendation")
    return {
      intent: "answer",
      needs: draft,
      offerConfirmation: false,
      referencedSkus: [],
      reply:
        options.rankingStatus === "unavailable"
          ? "Mình chưa lấy được gợi ý lúc này. Bạn thử lại sau nhé."
          : "Mình đã tìm được các lựa chọn theo nhu cầu đã xác nhận. Bạn có thể xem từng máy bên dưới.",
    };
  if (text === "Máy thứ hai thì sao?") {
    const p = options.products?.[1];
    if (!p) throw new Error("Missing ranked product context");
    return {
      intent: "answer",
      needs: draft,
      offerConfirmation: false,
      referencedSkus: [p.sku],
      reply: `Máy thứ hai là {{${p.sku}.name}}, có RAM {{${p.sku}.ram}} và SSD {{${p.sku}.ssd}}. Giá theo danh sách là {{${p.sku}.price}}. Bạn muốn mình đối chiếu thêm điểm nào với máy đầu tiên?`,
    };
  }
  if (text === "Bạn thấy thời tiết ở Đà Nẵng hôm nay thế nào")
    return {
      intent: "answer",
      needs: draft,
      offerConfirmation: false,
      referencedSkus: [],
      reply:
        "Mình chưa có dữ liệu thời tiết trực tiếp ở Đà Nẵng. Danh sách laptop của bạn vẫn được giữ để mình tiếp tục tư vấn nhé.",
    };
  if (["Đúng rồi, gợi ý đi", "Đúng nhu cầu, gợi ý máy"].includes(text))
    return {
      intent: "confirm",
      needs: draft,
      offerConfirmation: false,
      referencedSkus: [],
      reply: "Mình sẽ tìm theo nhu cầu bạn vừa chốt.",
    };
  const values: Record<string, DialogueTurn["needs"]> = {
    "Tôi cần mua laptop khoảng 20tr để học lập trình": base,
    "20 triệu lập trình": base,
    "Máy lập trình tối đa 20 triệu": base,
    "Mình có 15tr": { ...draft, budgetVnd: 15000000 },
    "Đổi sang 19 triệu": { ...draft, budgetVnd: 19000000 },
    "Đổi sang 20 triệu": { ...draft, budgetVnd: 20000000 },
    "Tầm 20 triệu": { budgetVnd: 20000000, brands: [], unresolved: [] },
    "20 triệu": { ...draft, budgetVnd: 20000000 },
    "Học lập trình, bắt buộc pin 10 giờ": {
      ...draft,
      purpose: "programming",
      unresolved: ["pin 10 giờ"],
    },
    "Bỏ yêu cầu pin": { ...draft, unresolved: [] },
    "Bỏ các yêu cầu chưa rõ": { ...draft, unresolved: [] },
    không: draft,
  };
  if (!Object.hasOwn(values, text))
    throw new Error("No model fixture for: " + text);
  const needs = values[text],
    ready = !!needs.budgetVnd && !!needs.purpose && !needs.unresolved.length;
  const reply = !needs.purpose
    ? "Mình đã ghi ngân sách 20 triệu. Bạn dùng máy chủ yếu để học tập, lập trình hay chơi game?"
    : needs.unresolved.length
      ? "Mình chưa có dữ liệu thời lượng pin 10 giờ. Bạn muốn giữ yêu cầu này hay bỏ để tìm theo nhu cầu còn lại?"
      : `Bạn cần máy học lập trình tối đa ${new Intl.NumberFormat("vi-VN").format(needs.budgetVnd!)} đồng. Bạn muốn thêm gì hay xác nhận để mình tìm máy?`;
  return {
    intent: "update",
    needs,
    reply,
    offerConfirmation: ready,
    referencedSkus: [],
  };
}
export const fixtureDialogue = (
  text: string,
  current: Record<string, unknown>,
  options: DialogueOptions = {},
) =>
  interpretDialogue(text, current, {
    ...options,
    key: "offline",
    model: "fixture",
    fetch: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify(fixtureTurn(text, current, options)),
              },
            },
          ],
        }),
      ),
  });
