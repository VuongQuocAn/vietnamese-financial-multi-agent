import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { stamp, usd, type Controls, type Member } from "./contract";

export function Identity({ user }: { user?: Member }) {
  const [failed, setFailed] = useState(false);
  if (!user) return <span className="muted">Tài khoản không còn hiển thị</span>;
  const avatar = user.avatar_url;
  const name = user.name || user.email || "Người dùng";
  return (
    <div className="ac-identity">
      <span className="account-avatar" aria-hidden="true">
        {avatar && /^https:\/\/[\w.-]+\.googleusercontent\.com\//i.test(avatar) && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google profile, no referrer or proxy.
          <img
            src={avatar}
            width="34"
            height="34"
            loading="lazy"
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        ) : (
          name.charAt(0).toUpperCase()
        )}
      </span>
      <div>
        <strong>{name}</strong>
        {user.name && user.name !== user.email && <small>{user.email}</small>}
      </div>
    </div>
  );
}

export function Rating({ positive }: { positive: boolean }) {
  const Icon = positive ? ThumbsUp : ThumbsDown;
  return (
    <span className={positive ? "ac-good" : "ac-bad"}>
      <Icon size={15} aria-hidden /> {positive ? "Tích cực" : "Tiêu cực"}
    </span>
  );
}

const usageLabels: Record<string, string> = {
  reserved: "Đang giữ trước",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  failed: "Thất bại",
  unknown: "Chưa xác định",
};

export function Usage({ data, members, user }: Pick<Controls, "data" | "members"> & { user?: Member }) {
  const [unknown, setUnknown] = useState(false);
  const all = data.usage.filter((row) => !user || row.owner_id === user.id);
  const unsettled = all.filter((row) => row.status === "unknown");
  const rows = unknown ? unsettled : all;
  return (
    <section className="ac-history">
      <div className="ac-between">
        <h3>Lịch sử sử dụng</h3>
        <label className="ac-check">
          <input
            type="checkbox"
            name="unknown"
            checked={unknown}
            onChange={(e) => setUnknown(e.target.checked)}
          />
          Chưa xác định chi phí ({unsettled.length})
        </label>
      </div>
      <p className="muted">Từ tối đa 200 yêu cầu gần đây của hệ thống, ưu tiên chi phí chưa xác định.</p>
      {!rows.length ? (
        <p className="ac-empty">Không có lượt sử dụng phù hợp.</p>
      ) : (
        <table className="ac-table" aria-label="Lượt sử dụng gần đây">
          <thead>
            <tr>
              {!user && <th>Tài khoản</th>}
              <th>Thời điểm</th>
              <th>Dịch vụ</th>
              <th>Trạng thái</th>
              <th>Giữ trước</th>
              <th>Ước tính</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {!user && <td data-label="Tài khoản">{members.get(row.owner_id)?.email || "—"}</td>}
                <td data-label="Thời điểm">{stamp(row.created_at)}</td>
                <td data-label="Dịch vụ">
                  {row.kind.toUpperCase()} × {row.units}
                </td>
                <td data-label="Trạng thái" className={row.status === "unknown" ? "ac-warn" : ""}>
                  {usageLabels[row.status] ?? row.status}
                </td>
                <td data-label="Giữ trước">{usd(row.reserved_usd ?? 0)}</td>
                <td data-label="Ước tính">
                  {row.status === "unknown" || row.cost_usd == null ? "Chưa rõ" : usd(row.cost_usd)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
