import { useState } from "react";
import { ArrowUpRight, Inbox, TriangleAlert } from "lucide-react";
import { type Controls, type Data, usd } from "./contract";
import { Identity } from "./shared";

const calendar = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dayLabel = (date: string) => calendar.format(new Date(date));

function Activity({ days }: Pick<Data, "days">) {
  const [period, setPeriod] = useState(7);
  const [selected, select] = useState("");
  const series = days.slice(-period);
  const point = series.find((value) => value.date === selected) ?? series.at(-1);
  const peak = Math.max(2, ...series.flatMap((value) => [value.qa, value.ocr]));
  const max = Math.ceil(peak / 2) * 2;
  return (
    <section className="ac-panel ac-activity">
      <div className="ac-between">
        <h2>Hoạt động AI</h2>
        <div className="ac-segment" role="group" aria-label="Khoảng thời gian">
          {[7, 30].map((value) => (
            <button
              key={value}
              aria-pressed={period === value}
              onClick={() => {
                setPeriod(value);
                select("");
              }}
            >
              {value} ngày
            </button>
          ))}
        </div>
      </div>
      {!point ? (
        <p className="ac-empty">Chưa có dữ liệu sử dụng.</p>
      ) : (
        <>
          <div className="ac-legend">
            <span>
              <i />
              Lượt QA
            </span>
            <span>
              <i />
              Trang OCR
            </span>
            <span>Ngày UTC</span>
          </div>
          <div className="ac-plot" role="group" aria-label="Số lượt QA và trang OCR theo ngày">
            <div className="ac-axis" aria-hidden>
              <span>{max}</span>
              <span>{max / 2}</span>
              <span>0</span>
            </div>
            <div className="ac-bars">
              {series.map((value, i) => (
                <button
                  key={value.date}
                  aria-pressed={point === value}
                  aria-label={
                    dayLabel(value.date) +
                    ", " +
                    value.qa +
                    " lượt QA, " +
                    value.ocr +
                    " trang OCR, " +
                    usd(value.cost_usd)
                  }
                  onFocus={() => select(value.date)}
                  onClick={() => select(value.date)}
                  onPointerEnter={() => select(value.date)}
                >
                  <i style={{ height: (100 * value.qa) / max + "%" }} />
                  <i style={{ height: (100 * value.ocr) / max + "%" }} />
                  {i % (period === 7 ? 1 : 7) === 0 && <small aria-hidden>{dayLabel(value.date)}</small>}
                </button>
              ))}
            </div>
          </div>
          <div className="ac-between ac-point" aria-live="polite">
            <strong>{dayLabel(point.date)}</strong>
            <span>{point.qa} lượt QA</span>
            <span>{point.ocr} trang OCR</span>
            <strong>{usd(point.cost_usd)}</strong>
          </div>
        </>
      )}
    </section>
  );
}

export function Spend({ data }: { data: Data }) {
  const { settings: s, totals: t, deployment_monthly } = data;
  const month = Math.min(s.total_monthly, deployment_monthly);
  const threshold = [
    ["ngày", t.today_usd + t.reserved_usd, s.total_daily],
    ["tháng", t.month_usd + t.reserved_usd, month],
    ["người được duyệt theo ngày", t.public_day_usd + t.public_reserved_usd, s.public_daily],
    ["người được duyệt theo tháng", t.public_month_usd + t.public_reserved_usd, s.public_monthly],
    ["Owner theo ngày", t.owner_day_usd + t.owner_reserved_usd, s.owner_daily],
    ["Owner theo tháng", t.owner_month_usd + t.owner_reserved_usd, s.owner_monthly],
  ] as const;
  const alerts = threshold.filter(([, spent, limit]) => limit > 0 && spent >= 0.8 * limit);
  return (
    <section className="ac-panel ac-spend">
      <h2>Ngân sách OpenAI</h2>
      <p className="muted">Khả dụng hôm nay · toàn hệ thống</p>
      <strong className="ac-amount">{usd(t.available_usd)}</strong>
      <div className="ac-meter" aria-hidden>
        {month > 0 && (
          <>
            <i style={{ width: Math.min(100, (100 * t.month_usd) / month) + "%" }} />
            <i style={{ width: Math.min(100, (100 * t.reserved_usd) / month) + "%" }} />
          </>
        )}
      </div>
      <dl>
        <div>
          <dt>Owner còn</dt>
          <dd>{usd(t.owner_available_usd)}</dd>
        </div>
        <div>
          <dt>Người được duyệt còn</dt>
          <dd>{usd(t.public_available_usd)}</dd>
        </div>
        <div>
          <dt>Đã xác nhận hôm nay</dt>
          <dd>{usd(t.today_usd)}</dd>
        </div>
        <div>
          <dt>Đã xác nhận tháng này</dt>
          <dd>{usd(t.month_usd)}</dd>
        </div>
        <div>
          <dt>Đang giữ trước</dt>
          <dd>{usd(t.held_usd)}</dd>
        </div>
        <div>
          <dt>Chưa xác định</dt>
          <dd className={t.unknown_usd > 0 ? "ac-warn" : undefined}>{usd(t.unknown_usd)}</dd>
        </div>
        <div>
          <dt>Trần tháng áp dụng</dt>
          <dd>{usd(month)}</dd>
        </div>
      </dl>
      {t.owner_available_usd <= 0 && (
        <p className="ac-warn">
          Owner đã hết ngân sách khả dụng. Kiểm tra hạn mức ngày, tháng và các khoản đang giữ.
        </p>
      )}
      {t.unknown_usd > 0 && (
        <p className="ac-warn">Khoản chưa xác định vẫn được giữ. Cần đối soát trước khi thử lại.</p>
      )}
      {alerts.length > 0 && (
        <p className="ac-warn">
          <TriangleAlert size={16} aria-hidden /> Đã dùng hoặc giữ ít nhất 80% ngân sách{" "}
          {alerts.map(([label]) => label).join(", ")}.
        </p>
      )}
      <small>Ước tính của FinTrace, có thể khác hóa đơn OpenAI.</small>
    </section>
  );
}

export function Overview({ data, open, members }: Controls) {
  const pending = data.requests.filter((r) => r.status === "pending");
  const today = data.days.at(-1);
  const metrics = [
    ["Tài khoản", data.users.length, "users"],
    [
      "Đã cấp quyền AI",
      data.users.filter((u) => !u.access.admin && u.access.status === "approved").length,
      "users",
    ],
    ["Chờ duyệt", pending.length, "requests"],
    ["Lượt QA hôm nay", today?.qa, "budget"],
    ["Trang OCR hôm nay", today?.ocr, "budget"],
  ] as const;
  return (
    <>
      <div className="ac-metrics">
        {metrics.map(([label, value, link]) => (
          <a href={"#" + link} key={label}>
            <span>{label}</span>
            <strong>{value ?? "—"}</strong>
          </a>
        ))}
      </div>
      <div className="ac-split">
        <Activity days={data.days} />
        <Spend data={data} />
      </div>
      <section className="ac-panel ac-queue">
        <div className="ac-between">
          <h2>Yêu cầu chờ duyệt</h2>
          <a className="ac-link" href="#requests">
            Xem tất cả <ArrowUpRight size={17} aria-hidden />
          </a>
        </div>
        {pending.length === 0 ? (
          <div className="ac-empty">
            <Inbox size={23} aria-hidden />
            Đã xử lý hết yêu cầu.
          </div>
        ) : (
          pending.slice(0, 3).map((request) => {
            const user = members.get(request.owner_id);
            return (
              <div className="ac-between ac-row" key={request.id}>
                <Identity user={user} />
                {user && (
                  <button className="ac-btn" onClick={() => open({ kind: "grant", request, user })}>
                    Xét duyệt
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>
    </>
  );
}
