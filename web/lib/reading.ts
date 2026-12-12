import type { ReadingProof } from "./api";
export type Operand = ReadingProof["operands"][string];

// Only for unstructured labels. Never edit a claim, amount or formula by pattern.
export function publicText(text: string, fallback = "Báo cáo") {
  return /(?:\bDOC[A-F0-9]{6,}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|\b[a-f0-9]{32,}\b|[A-Z]:\\|\/(?:home|Users|mnt|data)\/|\S{36,}\.pdf\b)/i.test(
    text,
  )
    ? fallback
    : text;
}
function decimal(text: string) {
  const parts = /^([+-]?)(\d+)(?:\.(\d+))?([eE][+-]?\d+)?$/.exec(text);
  if (!parts) return text;
  const [, sign, digits, frac, exp] = parts;
  return (
    sign.replace("-", "−") +
    digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    (frac ? "," + frac : "") +
    (exp ?? "")
  );
}
export function amount(o: Operand, wrap = false) {
  const value = decimal(o.value);
  const scaled = o.scale && !/^\+?1(?:\.0+)?$/.test(o.scale);
  const raw = value + (scaled ? " × " + decimal(o.scale!) : "");
  return wrap && (scaled || /^[−+]/.test(value)) ? "(" + raw + ")" : raw;
}
export function operandRows(proofs: ReadingProof[]) {
  const rows = new Map<string, Operand>();
  for (const p of proofs)
    for (const o of Object.values(p.operands)) {
      const key = JSON.stringify([
        o.citations ?? [o.citation],
        o.label,
        o.column,
        o.period,
        o.value,
        o.scale,
        o.unit,
      ]);
      if (!rows.has(key)) rows.set(key, o);
    }
  return [...rows.values()];
}
const symbols = new Map(
  Object.entries({
    "+": " + ",
    "-": " − ",
    "*": " × ",
    "/": " ÷ ",
    "**": " ^ ",
    "(": "(",
    ")": ")",
    ",": ", ",
    abs: "abs",
    min: "min",
    max: "max",
    round: "round",
  }),
);
export function formula(p: ReadingProof) {
  const result: { op?: Operand; text: string }[] = [];
  for (const part of p.expression.match(
    /[A-Za-z_]\w*|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?|\*\*|[^\s]/g,
  ) ?? []) {
    if (Object.hasOwn(p.operands, part)) {
      const op = p.operands[part];
      result.push({ op, text: amount(op, true) });
    } else if (symbols.has(part)) result.push({ text: symbols.get(part)! });
    else if (/^[.\d]/.test(part))
      result.push({ text: decimal(part.replaceAll("_", "")) });
    else return [];
  }
  return result;
}
export function label(o: Operand) {
  return o.label?.replace(/^\s*\d+[.)]\s+/, "") || o.role || "Giá trị";
}
export function period(o: Operand) {
  return o.column && (!o.period || o.column.includes(o.period))
    ? o.column
    : [o.column, o.period].filter(Boolean).join(" · ");
}
export function explanation(p: ReadingProof) {
  const parts = formula(p)
    .filter((t) => t.op)
    .map((t) => t.op!);
  const [a, b, c] = parts;
  if (!a || !b) return "";
  const shape = formula(p)
    .map((t) => (t.op ? "#" : t.text.trim()))
    .join("");
  const compare =
    a.label &&
    a.label === b.label &&
    a.period &&
    b.period &&
    a.period !== b.period;
  if (["(#−#)÷#×100", "((#−#)÷#)×100"].includes(shape) && c === b)
    return compare
      ? "Kỳ " +
          b.period +
          " là kỳ gốc. Chia chênh lệch cho giá trị của kỳ này rồi nhân với 100 để biểu thị mức thay đổi theo phần trăm."
      : "Tỷ lệ thay đổi được tính trên giá trị gốc ở mẫu số, sau đó nhân với 100.";
  if (
    shape === "#−#" &&
    compare &&
    a.unit &&
    a.unit === b.unit &&
    a.scale === b.scale &&
    /^\d{4}$/.test(a.period!) &&
    /^\d{4}$/.test(b.period!)
  ) {
    // Read the sign from the released display, without recomputing the amount.
    const value = /^([−+-]?)([\d.,]+)(?:\s|$)/.exec(p.display);
    if (value && /[1-9]/.test(value[2])) {
      const relation =
        value[1] === "-" || value[1] === "−" ? " thấp hơn " : " cao hơn ";
      return (
        label(a) +
        " năm " +
        a.period +
        relation +
        "năm " +
        b.period +
        ". Chênh lệch được tính bằng cách lấy số liệu năm " +
        a.period +
        " trừ số liệu năm " +
        b.period +
        "."
      );
    }
  }
  if (shape === "#−#")
    return compare
      ? "Lấy giá trị kỳ " +
          a.period +
          " trừ giá trị kỳ " +
          b.period +
          " để xác định chênh lệch."
      : "Lấy " +
          [label(a), period(a)].filter(Boolean).join(" · ") +
          " trừ " +
          [label(b), period(b)].filter(Boolean).join(" · ") +
          ".";
  if (["#÷#", "#÷#×100", "(#÷#)×100"].includes(shape))
    return (
      "Mẫu số dùng để đối chiếu là " +
      label(b) +
      (period(b) ? " (" + period(b) + ")" : "") +
      "."
    );
  return "";
}
