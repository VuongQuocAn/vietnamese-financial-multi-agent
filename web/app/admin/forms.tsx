import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Copy, Settings2, X } from "lucide-react";
import {
  aiMode,
  modeLabels,
  modeSettings,
  duration,
  stamp,
  usd,
  type Controls,
  type DialogState,
  type Limits,
  type Settings,
} from "./contract";
import { Identity, Usage } from "./shared";
import { Spend } from "./overview";

const quota = [
  ["qa_limit", "Câu QA/ngày", 0, 100],
  ["ocr_limit", "Trang OCR/tháng", 0, 1000],
  ["document_limit", "Số PDF", 0, 50],
  ["pdf_mb", "MiB/PDF", 1, 20],
] as const;

const budgets = [
  [
    "Người được duyệt",
    "public_daily",
    "public_monthly",
    "public_day_usd",
    "public_month_usd",
    "public_reserved_usd",
  ],
  ["Owner", "owner_daily", "owner_monthly", "owner_day_usd", "owner_month_usd", "owner_reserved_usd"],
  ["Toàn hệ thống", "total_daily", "total_monthly", "today_usd", "month_usd", "reserved_usd"],
] as const;

const switches = [
  ["qa", "Hỏi đáp (QA)"],
  ["ocr", "PDF và OCR"],
] as const;

function Quotas({ defaults, owner = false }: { defaults: Limits; owner?: boolean }) {
  return (
    <div className="ac-fields">
      {quota.map(([name, label, min, max]) => (
        <label key={name}>
          {label}
          <input
            type="number"
            name={owner ? "owner_" + name : name}
            min={min}
            max={max}
            required
            autoComplete="off"
            inputMode="numeric"
            defaultValue={defaults[name]}
          />
        </label>
      ))}
    </div>
  );
}

function SettingsForm({ settings, enabled }: { settings: Settings; enabled: boolean }) {
  return (
    <>
      <fieldset>
        <legend>Quyền sử dụng AI</legend>
        <label>
          Chế độ hoạt động
          <select name="ai_mode" required defaultValue={aiMode(settings)}>
            {Object.entries(modeLabels).map(([value, text]) => (
              <option key={value} value={value}>{text}</option>
            ))}
          </select>
        </label>
        <p className="muted ac-help">
          Khách luôn chỉ xem bản mẫu. Người được duyệt chỉ dùng dịch vụ đã cấp trong thời hạn cho phép.
        </p>
        {!enabled && (
          <p className="ac-warn">
            Máy chủ chưa cho phép AI trả phí. Bật tại đây chỉ lưu cấu hình cho lần máy chủ cho phép tiếp theo.
          </p>
        )}
        <div className="ac-fields">
          {switches.map(([name, label]) => (
            <label key={name} className="ac-check">
              <input type="checkbox" name={name} defaultChecked={settings[name]} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Hạn mức riêng của Owner</legend>
        <Quotas owner defaults={{
          qa_limit: settings.owner_qa_limit,
          ocr_limit: settings.owner_ocr_limit,
          document_limit: settings.owner_document_limit,
          pdf_mb: settings.owner_pdf_mb,
        }} />
      </fieldset>
      <fieldset>
        <legend>Hạn mức mặc định khi cấp quyền</legend>
        <Quotas defaults={settings} />
      </fieldset>
      <fieldset>
        <legend>Ngân sách ước tính (USD)</legend>
        <div className="ac-fields">
          {budgets.map(([label, day, month]) =>
            [day, month].map((name) => (
              <label key={name}>
                {label} / {name === day ? "ngày" : "tháng"}
                <input
                  type="number"
                  name={name}
                  min={0}
                  max={1000}
                  step={0.0001}
                  required
                  autoComplete="off"
                  inputMode="decimal"
                  defaultValue={settings[name]}
                />
              </label>
            )),
          )}
        </div>
      </fieldset>
    </>
  );
}

export function Budget({ data, open, members, busy }: Controls) {
  const { settings, totals } = data;
  return (
    <>
      <div className="ac-split">
        <section className="ac-panel">
          <div className="ac-between">
            <h2>Giới hạn chi tiêu</h2>
            <button className="primary" disabled={busy} onClick={() => open({ kind: "settings" })}>
              <Settings2 size={17} aria-hidden />
              Chỉnh cấu hình
            </button>
          </div>
          <p className="muted">Đã dùng / hạn mức (USD) · Theo UTC</p>
          <table className="ac-table" aria-label="Ngân sách theo nhóm">
            <thead>
              <tr>
                <th>Phạm vi</th>
                <th>Hôm nay</th>
                <th>Tháng này</th>
                <th>Chưa quyết toán</th>
              </tr>
            </thead>
            <tbody>
              {budgets.map(([label, day, month, today, period, hold]) => (
                <tr key={day}>
                  <td>{label}</td>
                  <td data-label="Hôm nay">
                    {usd(totals[today])} / {usd(settings[day])}
                  </td>
                  <td data-label="Tháng này">
                    {usd(totals[period])} / {usd(settings[month])}
                  </td>
                  <td data-label="Chưa quyết toán">{usd(totals[hold])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Trần máy chủ {usd(data.deployment_monthly)}/tháng áp dụng cho mọi tài khoản, kể cả Owner.
          </p>
          <div className="ac-rule">
            <strong>Chế độ đã lưu · {modeLabels[aiMode(settings)]}</strong>
            <p>API · {data.key_ready ? "Đã cấu hình" : "Chưa có khóa"}</p>
            <p>QA mặc định · {data.qa_model}</p>
            <p>Mô hình QA trong Chat · {data.qa_models.join(", ")}</p>
            <p>OCR · {data.ocr_model}</p>
            <p>{switches.map(([name, label]) => label + (settings[name] ? " bật" : " tắt")).join(" · ")}</p>
            <p className="muted">
              Owner · {settings.owner_qa_limit} câu QA/ngày · {settings.owner_ocr_limit} trang OCR/tháng ·{" "}
              {settings.owner_document_limit} PDF · {settings.owner_pdf_mb} MiB/tệp
            </p>
            <p className="muted">
              Cấp mặc định {settings.qa_limit} câu QA/ngày · {settings.ocr_limit} trang OCR/tháng ·{" "}
              {settings.document_limit} PDF · {settings.pdf_mb} MiB/tệp
            </p>
          </div>
        </section>
        <Spend data={data} />
      </div>
      <div className="ac-panel">
        <Usage data={data} members={members} />
      </div>
    </>
  );
}

const actions = {
  grant: ["Cấp quyền AI", "Cấp quyền"],
  invite: ["Tạo mã mời", "Tạo mã"],
  settings: ["Chỉnh cấu hình", "Lưu cấu hình"],
  stop: ["Dừng AI khẩn cấp", "Dừng ngay"],
  revoke: ["Thu hồi quyền AI", "Xác nhận thu hồi"],
  suspend: ["Tạm khóa AI", "Xác nhận tạm khóa"],
  reject: ["Từ chối yêu cầu", "Xác nhận từ chối"],
  "cancel-invite": ["Thu hồi mã mời", "Xác nhận thu hồi"],
  manage: ["Chi tiết sử dụng", ""],
  code: ["Mã mời đã tạo", ""],
};

function CopyCode({ code }: { code: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Đã sao chép mã.");
    } catch {
      setMessage("Trình duyệt chặn sao chép. Chọn mã phía trên để sao chép thủ công.");
    }
  }
  return (
    <>
      <p>Chỉ hiển thị mã một lần. Hãy sao chép trước khi đóng và gửi riêng cho người nhận.</p>
      <code className="ac-code" tabIndex={0}>
        {code}
      </code>
      <button type="button" className="primary" onClick={copy}>
        <Copy size={16} aria-hidden />
        Sao chép mã
      </button>
      <p role="status">{message}</p>
    </>
  );
}

function AccessForm({ state, settings }: { state: DialogState; settings: Settings }) {
  const invite = state.kind === "invite";
  const current = state.kind === "grant" && state.user.access;
  const existing = current && current.status === "approved" ? current : null;
  return (
    <>
      {aiMode(settings) !== "approved" && (
        <p className="ac-warn">
          Quyền sẽ được lưu. Để sử dụng, hãy chọn “{modeLabels.approved}” trong Ngân sách.
        </p>
      )}
      {state.kind === "grant" && state.request?.message && (
        <p className="ac-quote">{state.request.message}</p>
      )}
      {invite && (
        <label>
          Mã mời có hiệu lực trong
          <select name="validity_days" defaultValue="7">
            {[1, 7, 30].map((day) => (
              <option key={day} value={day}>
                {duration(day)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Thời hạn quyền AI
        <select name="days" required defaultValue={existing ? "" : "7"}>
          {existing && (
            <option disabled value="">
              Chọn thời hạn mới…
            </option>
          )}
          {[1, 7, 30, 0].map((day) => (
            <option key={day} value={day}>
              {duration(day)}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {invite
          ? "Tính từ lúc người nhận sử dụng mã."
          : "Tính từ thời điểm xác nhận, thay thế thời hạn hiện tại."}
      </p>
      <fieldset>
        <legend>Dịch vụ được cấp</legend>
        <div className="ac-fields">
          {switches.map(([name, label]) => (
            <label className="ac-check" key={name}>
              <input
                type="checkbox"
                name={name}
                defaultChecked={existing ? existing[name] : true}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Hạn mức cá nhân</legend>
        <Quotas defaults={existing ?? settings} />
      </fieldset>
    </>
  );
}

type DialogProps = Controls & { state: DialogState; error: string; close: () => void };

export function Dialog({ data, state, members, close, error, open, save, busy }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [version] = useState(data.settings.version);
  const [warning, warn] = useState("");
  const [heading, submitLabel] = actions[state.kind];
  const approve = state.kind === "grant" && state.request;
  const extension = state.kind === "grant" && state.user.access.status === "approved";
  const canEdit = state.kind === "invite" || state.kind === "grant" || state.kind === "settings";
  const hasForm = state.kind !== "code" && state.kind !== "manage";
  const dirty = useRef(false);
  function dismiss() {
    if (busy && hasForm) return;
    if (!dirty.current || window.confirm("Bỏ các thay đổi chưa lưu?")) close();
  }
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !hasForm) return;
    const form = new FormData(e.currentTarget);
    const number = (key: string) => Number(form.get(key));
    const policy = {
      qa: form.has("qa"),
      ocr: form.has("ocr"),
      qa_limit: number("qa_limit"),
      ocr_limit: number("ocr_limit"),
      document_limit: number("document_limit"),
      pdf_mb: number("pdf_mb"),
    };
    if ((state.kind === "grant" || state.kind === "invite") && !policy.qa && !policy.ocr) {
      warn("Hãy chọn QA, OCR hoặc cả hai.");
      return;
    }
    warn("");
    switch (state.kind) {
      case "grant":
        return save(state.kind, {
          ...policy,
          owner_id: state.user.id,
          request_id: state.request?.id,
          days: number("days"),
        });
      case "invite":
        return save(state.kind, { ...policy, days: number("days"), validity_days: number("validity_days") });
      case "settings":
        return save(state.kind, {
          ...policy,
          version,
          ...modeSettings(form.get("ai_mode")),
          owner_qa_limit: number("owner_qa_limit"),
          owner_ocr_limit: number("owner_ocr_limit"),
          owner_document_limit: number("owner_document_limit"),
          owner_pdf_mb: number("owner_pdf_mb"),
          public_daily: number("public_daily"),
          public_monthly: number("public_monthly"),
          owner_daily: number("owner_daily"),
          owner_monthly: number("owner_monthly"),
          total_daily: number("total_daily"),
          total_monthly: number("total_monthly"),
        } satisfies Settings);
      case "revoke":
      case "suspend":
        return save(state.kind, { owner_id: state.user.id });
      case "reject":
        return save(state.kind, { request_id: state.request.id });
      case "cancel-invite":
        return save(state.kind, { id: state.invite.id });
      case "stop":
        return save(state.kind, {});
    }
  }
  const user =
    "user" in state ? state.user : state.kind === "reject" ? members.get(state.request.owner_id) : undefined;
  return (
    <dialog
      className={"ac-dialog" + (state.kind === "manage" ? " ac-wide" : "")}
      aria-labelledby="ac-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="ac-between">
        <h2 id="ac-title">
          {approve ? "Xét duyệt yêu cầu" : extension ? "Gia hạn và chỉnh quyền" : heading}
        </h2>
        <button className="icon-button" aria-label="Đóng" disabled={busy && hasForm} onClick={dismiss}>
          <X size={19} aria-hidden />
        </button>
      </div>
      {user && <Identity user={user} />}
      {state.kind === "manage" && (
        <>
          <p className="muted">
            {state.user.qa_used} / {state.user.access.qa_limit} câu QA hôm nay · {state.user.ocr_used} /{" "}
            {state.user.access.ocr_limit} trang OCR tháng này · {state.user.documents} /{" "}
            {state.user.access.document_limit} PDF · {usd(state.user.cost_usd)}
          </p>
          {!state.user.access.admin && (
            <div className="ac-actions">
              <button
                className="primary"
                onClick={() =>
                  open({
                    kind: "grant",
                    user: state.user,
                    request: data.requests.find(
                      (r) => r.owner_id === state.user.id && r.status === "pending",
                    ),
                  })
                }
              >
                {state.user.access.status === "approved" ? "Gia hạn và chỉnh quyền" : "Cấp quyền AI"}
              </button>
              {state.user.access.status === "approved" && (
                <button className="ac-btn" onClick={() => open({ kind: "suspend", user: state.user })}>
                  Tạm khóa AI
                </button>
              )}
              {["approved", "suspended"].includes(state.user.access.status) && (
                <button
                  className="ac-btn ac-danger"
                  onClick={() => open({ kind: "revoke", user: state.user })}
                >
                  Thu hồi quyền
                </button>
              )}
            </div>
          )}
          <Usage data={data} members={members} user={state.user} />
        </>
      )}
      {state.kind === "code" && <CopyCode code={state.code} />}
      {hasForm && (
        <form
          onSubmit={submit}
          onChange={() => {
            dirty.current = true;
            warn("");
          }}
        >
          {(state.kind === "grant" || state.kind === "invite") && (
            <AccessForm state={state} settings={data.settings} />
          )}
          {state.kind === "settings" && (
            <SettingsForm settings={data.settings} enabled={data.deployment_enabled && data.jobs_enabled && data.key_ready} />
          )}
          {state.kind === "stop" && (
            <p>
              Chặn ngay yêu cầu AI mới của tất cả tài khoản, kể cả Owner. Yêu cầu đã bắt đầu có thể vẫn phát
              sinh chi phí.
            </p>
          )}
          {state.kind === "cancel-invite" && (
            <p>Mã tạo lúc {stamp(state.invite.created_at)} sẽ không thể sử dụng nữa.</p>
          )}
          {state.kind === "revoke" && (
            <p>Tài khoản này sẽ mất quyền dùng AI. Dữ liệu cá nhân vẫn được giữ lại.</p>
          )}
          {state.kind === "suspend" && <p>Tạm ngừng quyền AI của tài khoản này cho đến khi được cấp lại.</p>}
          {state.kind === "reject" && <p>Người gửi sẽ thấy trạng thái từ chối trong ứng dụng.</p>}
          {(warning || error) && (
            <p className="ac-error" role="alert">
              {warning || error}
            </p>
          )}
          <div className="ac-actions ac-footer">
            <button className="ac-btn" type="button" disabled={busy} onClick={dismiss}>
              Hủy
            </button>
            <button className={canEdit ? "primary" : "ac-btn ac-confirm"} disabled={busy} type="submit">
              {busy ? "Đang lưu…" : approve ? "Phê duyệt" : extension ? "Lưu thay đổi" : submitLabel}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
