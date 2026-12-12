import type { Agent, Phase } from "@/lib/agent-state";
import { Check, RotateCcw, AlertCircle, ArrowRight } from "lucide-react";

const marks = {
  coordinator: (
    <>
      <circle cx="16" cy="16" r="3" fill="currentColor" />
      <g className="orbit">
        <ellipse cx="16" cy="16" rx="13" ry="6" transform="rotate(-35 16 16)" />
        <ellipse cx="16" cy="16" rx="13" ry="6" transform="rotate(35 16 16)" />
        <circle cx="26" cy="9" r="2.3" fill="currentColor" />
      </g>
    </>
  ),
  evidence: (
    <>
      <circle cx="14" cy="14" r="9.5" />
      <path d="m21 21 7 7" strokeWidth="3" />
      <path d="M11 10h6m-6 4h6m-6 4h3" />
      <path className="scanner" d="M5 14h18" strokeWidth="2.5" />
    </>
  ),
  reasoning: (
    <>
      <path
        className="pulse-line"
        d="m6 11 10-6 10 7v10l-10 5-10-6zm0 0 10 5 10-4M16 5v22m-10-6 10-5 10 6"
      />
      {[
        [6, 11],
        [16, 5],
        [26, 12],
        [26, 22],
        [16, 27],
        [6, 21],
        [16, 16],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 6 ? 3 : 2} fill="currentColor" />
      ))}
    </>
  ),
  calculator: (
    <>
      <rect x="4" y="4" width="24" height="24" rx="6" />
      <g className="symbols">
        <path d="M8 11h6m-3-3v6m7-3h6M9 19l4 4m0-4-4 4m9-4h6m-6 4h6" />
      </g>
    </>
  ),
  verifier: (
    <>
      <path d="M16 3 5 7v8q0 9 11 14 11-5 11-14V7Z" />
      <path className="check-path" d="m10.5 15.5 4 4 7-8" strokeWidth="2.5" />
      <path className="scanner" d="M4 15h24" />
    </>
  ),
  final: (
    <>
      <path d="M18 3H8a2 2 0 0 0-2 2v22a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V11l-8-8v8h8" />
      <path className="pulse-line" d="M11 15h10m-10 4h10m-10 4h6" />
    </>
  ),
};
export function AgentIcon({
  agent,
  phase = "idle",
  size = 36,
}: {
  agent: Agent;
  phase?: Phase;
  size?: number;
}) {
  const Flag =
    phase === "success"
      ? Check
      : phase === "error"
        ? AlertCircle
        : phase === "recovery"
          ? RotateCcw
          : phase === "transfer"
            ? ArrowRight
            : null;
  return (
    <span
      aria-hidden="true"
      className="agent-icon"
      data-agent={agent}
      data-phase={phase}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 32 32"
        width="74%"
        height="74%"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {marks[agent]}
      </svg>
      {Flag && (
        <i>
          <Flag size={12} strokeWidth={2.7} />
        </i>
      )}
    </span>
  );
}
