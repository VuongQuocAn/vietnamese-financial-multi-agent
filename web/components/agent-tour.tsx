"use client";
import { useState, useRef, useEffect } from "react";
import { ArrowUpRight, Play, Pause, RotateCcw } from "lucide-react";
import { agents } from "@/lib/agent-state";
import { AgentIcon } from "./agent-icon";
import { Mark } from "./navigation";

// Parametric linework, drawn once per palette. CSS moves the whole layer.
function draw(canvas: HTMLCanvasElement, dark: boolean) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const size = 1200;
  canvas.width = canvas.height = size;
  g.translate(size / 2, size / 2);
  g.rotate(-0.35);
  const blue = dark ? "#729bff" : "#194bdf",
    aqua = dark ? "#42f5de" : "#00acbe";
  const grad = g.createLinearGradient(-420, 290, 380, -440);
  grad.addColorStop(0, blue);
  grad.addColorStop(0.36, dark ? "#536cff" : "#3760fd");
  grad.addColorStop(0.77, aqua);
  grad.addColorStop(1, blue);
  g.strokeStyle = grad;
  g.fillStyle = grad;
  for (let row = 0; row < 112; row++) {
    const t = (row / 112) * Math.PI * 2;
    g.beginPath();
    for (let j = 0; j <= 360; j++) {
      const a = (j * Math.PI) / 180;
      const r = 355 + 96 * Math.cos(t + 3 * a) + 35 * Math.sin(2 * a - t);
      const x = r * Math.cos(a) + 37 * Math.sin(t + a);
      const y = 0.86 * r * Math.sin(a) + 97 * Math.sin(t + 3 * a);
      g.lineTo(x, y);
      if ((row % 7 === 0 && j % 9 === 0) || (row % 3 === 0 && j % 42 === 0)) {
        g.globalAlpha = 0.8;
        g.fillRect(x - 1.8, y - 1.8, 3.6, 3.6);
      }
    }
    g.globalAlpha = 0.35 + 0.24 * Math.cos(t);
    g.lineWidth = 1.55;
    g.stroke();
  }
  for (let i = 0; i < 390; i++) {
    const a = i * 2.39996;
    const r = 220 + (340 * ((i * 131) % 397)) / 397;
    const x = r * Math.cos(a),
      y = 0.88 * r * Math.sin(a);
    g.globalAlpha = 0.2 + (0.65 * (i % 17)) / 17;
    g.beginPath();
    g.arc(x, y, i % 21 === 0 ? 5 : 1.8, 0, Math.PI * 2);
    g.fill();
  }
}
export function TraceArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pick, setPick] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current!;
    const render = () =>
      draw(el, document.documentElement.dataset.theme === "dark");
    render();
    const observer = new MutationObserver(render);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    const visibility = new IntersectionObserver(([entry]) =>
      el.parentElement?.classList.toggle("paused", !entry.isIntersecting),
    );
    visibility.observe(el);
    return () => {
      observer.disconnect();
      visibility.disconnect();
    };
  }, []);
  return (
    <div
      className="trace-art"
      role="group"
      aria-label="Sáu vai trò AI, chọn để xem chức năng"
    >
      <canvas ref={ref} aria-hidden="true" />
      <div className="core-mark" aria-live="polite">
        {pick === null ? (
          <Mark size={72} />
        ) : (
          <>
            <strong>{agents[pick][1]}</strong>
            <span>{agents[pick][2]}</span>
          </>
        )}
      </div>
      {agents.map(([id, label], i) => (
        <button
          key={id}
          aria-pressed={pick === i}
          aria-label={label}
          title={label}
          onClick={() => setPick(pick === i ? null : i)}
        >
          <AgentIcon
            agent={id}
            size={44}
            phase={pick === i ? "active" : "idle"}
          />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
const demoSteps = [
  "Xác định doanh nghiệp, chỉ tiêu doanh thu thuần và hai năm cần so sánh.",
  "Đọc dòng doanh thu thuần trên báo cáo kết quả hoạt động kinh doanh, trang 7.",
  "Đối chiếu cùng chỉ tiêu, cùng đơn vị đồng và chọn năm 2024 làm kỳ gốc.",
  "Lấy doanh thu năm 2025 trừ doanh thu năm 2024.",
  "Đối chiếu hai số với từng cột năm và kiểm tra lại phép trừ.",
  "Doanh thu thuần năm 2025 tăng 94.967.158.941 đồng so với năm 2024.",
];
export function AgentTour() {
  const [step, choose] = useState(5);
  const [playing, play] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (step >= 4) {
        play(false);
        choose(5);
      } else choose(step + 1);
    }, 1850);
    const stop = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener("visibilitychange", stop);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) play(false);
    });
    observer.observe(panel.current!);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", stop);
    };
  }, [playing, step]);
  const Control = playing ? Pause : step === 5 ? RotateCcw : Play;
  return (
    <div className="demo-result" ref={panel}>
      <div className="demo-title">
        <span>Vicem Bao bì Bút Sơn</span>
        <button
          onClick={() => {
            if (step === 5) choose(0);
            play(!playing);
          }}
        >
          <Control size={15} />{" "}
          {playing ? "Tạm dừng" : step === 5 ? "Xem lại" : "Tiếp tục"}
        </button>
      </div>
      <div className="agent-strip">
        {agents.map(([id, label], i) => (
          <button
            key={id}
            aria-pressed={step === i}
            onClick={() => {
              play(false);
              choose(i);
            }}
          >
            <AgentIcon
              agent={id}
              phase={
                step === i && playing ? "active" : i < step ? "success" : "idle"
              }
            />
            {id === "evidence" ? "Nguồn" : label}
          </button>
        ))}
      </div>
      <p aria-live="polite">{demoSteps[step]}</p>
      <div className="demo-math">
        <div>
          2025 <b>450.474.531.227</b>
        </div>
        <span>−</span>
        <div>
          2024 <b>355.507.372.286</b>
        </div>
        <span>=</span>
        <div>
          Chênh lệch <b>94.967.158.941</b>
        </div>
      </div>
      <a
        className="action-link"
        href="https://owa.hnx.vn/ftp///cims/2026/3_W4/000000016026803_BCTC_TIENG_VIET.pdf#page=7"
        target="_blank"
        rel="noopener noreferrer"
      >
        BBS 2025 · Trang 7 · Đơn vị đồng <ArrowUpRight size={15} />
      </a>
    </div>
  );
}
