import { useState } from "react";
import { CheckCheck, Plus, Search } from "lucide-react";
import { duration, stamp, states, usd, type Controls, type Member } from "./contract";
import { Identity, Rating } from "./shared";

function Access({ access }: Pick<Member, "access">) {
  return (
    <>
      <span className={"ac-status " + (access.admin ? "admin" : access.status)}>
        {access.admin ? "Owner" : states[access.status]}
      </span>
      {(access.status === "approved" || access.admin) && (
        <small>{[access.qa && "QA", access.ocr && "OCR"].filter(Boolean).join(" + ")}</small>
      )}
      {(access.expires_at || access.status === "approved") && (
        <small>{access.expires_at ? stamp(access.expires_at) : "Không giới hạn"}</small>
      )}
    </>
  );
}

function normalize(text: string) {
  return text
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .trim();
}

export function Users({ data, open }: Controls) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const term = normalize(search);
  const rows = data.users.filter(
    (u) =>
      (!status || (u.access.admin ? "admin" : u.access.status) === status) &&
      (!term || normalize(u.name + " " + u.email).includes(term)),
  );
  return (
    <section className="ac-panel">
      <div className="ac-tools">
        <label className="ac-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            name="member"
            aria-label="Tìm theo tên hoặc email"
            autoComplete="off"
            placeholder="Tìm theo tên hoặc email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          name="status"
          aria-label="Trạng thái quyền"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Mọi trạng thái</option>
          <option value="admin">Owner</option>
          {Object.entries(states).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <span className="muted" role="status">
          {rows.length} tài khoản
        </span>
      </div>
      <p className="muted">QA tính theo ngày, OCR tính theo tháng (UTC). Chi phí API là số ước tính.</p>
      {!rows.length ? (
        <p className="ac-empty">Không tìm thấy tài khoản phù hợp.</p>
      ) : (
        <table className="ac-table" aria-label="Người dùng">
          <thead>
            <tr>
              <th>Tài khoản</th>
              <th>
                Đăng ký<small>Hoạt động cuối</small>
              </th>
              <th>
                Quyền AI<small>Thời hạn</small>
              </th>
              <th>
                QA<small>Đã dùng / hạn mức</small>
              </th>
              <th>
                PDF<small>Trang OCR</small>
              </th>
              <th>Chi phí API</th>
              <th>
                <span className="ac-hidden">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => (
              <tr key={user.id}>
                <td>
                  <Identity user={user} />
                </td>
                <td data-label="Đăng ký / Gần nhất">
                  <div>
                    {stamp(user.created_at)}
                    <small>{stamp(user.last_seen)}</small>
                  </div>
                </td>
                <td data-label="Quyền / Thời hạn">
                  <div>
                    <Access access={user.access} />
                  </div>
                </td>
                <td data-label="QA">
                  {user.qa_used} / {user.access.qa_limit}
                </td>
                <td data-label="PDF / Trang OCR">
                  <div>
                    {user.documents} PDF<small>{user.ocr_used} trang</small>
                  </div>
                </td>
                <td data-label="Chi phí API">{usd(user.cost_usd)}</td>
                <td>
                  <button className="ac-btn" onClick={() => open({ kind: "manage", user })}>
                    {user.access.admin ? "Chi tiết" : "Quản lý"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function Requests({ data, members, open }: Controls) {
  const [status, setStatus] = useState("pending");
  const rows = data.requests.filter((r) => !status || r.status === status);
  return (
    <section className="ac-panel">
      <div className="ac-tools">
        <select
          name="status"
          aria-label="Trạng thái yêu cầu"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option>
          <option value="rejected">Đã từ chối</option>
          <option value="">Tất cả</option>
        </select>
        <span role="status" className="muted">
          {rows.length} yêu cầu
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="ac-empty">Không có yêu cầu trong mục này.</p>
      ) : (
        <table className="ac-table" aria-label="Yêu cầu truy cập">
          <thead>
            <tr>
              <th>Người gửi</th>
              <th>Lời nhắn</th>
              <th>Thời điểm</th>
              <th>Xét duyệt</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((request) => {
              const user = members.get(request.owner_id);
              return (
                <tr key={request.id}>
                  <td>
                    <Identity user={user} />
                  </td>
                  <td data-label="Lời nhắn" className="ac-comment">
                    {request.message || "—"}
                  </td>
                  <td data-label="Thời điểm">{stamp(request.created_at)}</td>
                  <td>
                    {request.status === "pending" && user && !user.access.admin ? (
                      <div className="ac-actions">
                        <button className="ac-btn" onClick={() => open({ kind: "reject", request })}>
                          Từ chối
                        </button>
                        <button className="primary" onClick={() => open({ kind: "grant", request, user })}>
                          Xét duyệt
                        </button>
                      </div>
                    ) : (
                      states[request.status]
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function Invitations({ data, members, open }: Controls) {
  const [now] = useState(Date.now);
  return (
    <section className="ac-panel">
      <div className="ac-between">
        <p className="muted">Mỗi mã dùng một lần sau khi đăng nhập Google.</p>
        <button className="primary" onClick={() => open({ kind: "invite" })}>
          <Plus size={17} aria-hidden />
          Tạo mã mời
        </button>
      </div>
      {!data.invites.length ? (
        <p className="ac-empty">Chưa tạo mã mời nào.</p>
      ) : (
        <table className="ac-table" aria-label="Mã mời">
          <thead>
            <tr>
              <th>Ngày tạo</th>
              <th>Mã hết hạn</th>
              <th>Quyền AI</th>
              <th>Thời hạn quyền</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data.invites.map((invite) => {
              const expired = new Date(invite.expires_at).getTime() <= now;
              return (
                <tr key={invite.id}>
                  <td data-label="Ngày tạo">{stamp(invite.created_at)}</td>
                  <td data-label="Mã hết hạn">{stamp(invite.expires_at)}</td>
                  <td data-label="Quyền AI">
                    <div>
                      {invite.qa && <div>QA · {invite.qa_limit} câu/ngày</div>}
                      {invite.ocr && <div>OCR · {invite.ocr_limit} trang/tháng</div>}
                      <small>
                        {invite.document_limit} PDF · {invite.pdf_mb} MiB/tệp
                      </small>
                    </div>
                  </td>
                  <td data-label="Thời hạn quyền">{duration(invite.days)}</td>
                  <td data-label="Trạng thái">
                    {invite.used_at ? (
                      <div>
                        Đã sử dụng
                        <small>{stamp(invite.used_at)}</small>
                        <small>{members.get(invite.used_by || "")?.email}</small>
                      </div>
                    ) : invite.revoked_at ? (
                      "Đã thu hồi"
                    ) : expired ? (
                      "Hết hạn"
                    ) : (
                      <span className="ac-good">Chưa sử dụng</span>
                    )}
                  </td>
                  <td data-label="Thao tác">
                    {!invite.used_at && !invite.revoked_at && !expired ? (
                      <button className="ac-btn" onClick={() => open({ kind: "cancel-invite", invite })}>
                        Thu hồi mã
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function Feedback({ data, members, busy, save }: Controls) {
  const [days, setDays] = useState(0);
  const [status, setStatus] = useState("");
  const [now] = useState(Date.now);
  const byDate = data.feedback.filter((row) => !days || Date.parse(row.created_at) >= now - days * 86400000);
  const rows = byDate.filter((row) => !status || row.handled === (status === "done"));
  const positive = byDate.filter((row) => row.rating === "positive").length;
  return (
    <section className="ac-panel">
      <div className="ac-tools">
        <select
          name="days"
          aria-label="Thời gian phản hồi"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          <option value={0}>Mọi thời điểm</option>
          {[1, 7, 30].map((value) => (
            <option key={value} value={value}>
              {duration(value)} qua
            </option>
          ))}
        </select>
        <select
          name="status"
          aria-label="Trạng thái phản hồi"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Mọi trạng thái</option>
          <option value="pending">Chưa xử lý</option>
          <option value="done">Đã xử lý</option>
        </select>
        <span>
          <Rating positive /> · {positive}
        </span>
        <span>
          <Rating positive={false} /> · {byDate.length - positive}
        </span>
      </div>
      <p className="muted">Tổng đánh giá theo thời gian đã chọn. Chỉ hiển thị góp ý do người dùng gửi.</p>
      {!rows.length ? (
        <p className="ac-empty">Không có phản hồi phù hợp.</p>
      ) : (
        <table className="ac-table" aria-label="Danh sách phản hồi">
          <thead>
            <tr>
              <th>Người gửi</th>
              <th>Đánh giá</th>
              <th>Góp ý</th>
              <th>Thời điểm</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ owner_id, message_id, rating, category, comment, created_at, handled }) => (
              <tr key={owner_id + message_id}>
                <td>
                  <Identity user={members.get(owner_id)} />
                </td>
                <td data-label="Đánh giá">
                  <div>
                    <Rating positive={rating === "positive"} />
                    {category && <small>{category}</small>}
                  </div>
                </td>
                <td data-label="Góp ý" className="ac-comment">
                  {comment || "—"}
                </td>
                <td data-label="Thời điểm">{stamp(created_at)}</td>
                <td>
                  <button
                    className={"ac-btn" + (handled ? " ac-good" : "")}
                    disabled={busy}
                    aria-pressed={handled}
                    onClick={() => void save("feedback", { owner_id, message_id, handled: !handled })}
                  >
                    <CheckCheck size={16} aria-hidden />
                    {handled ? "Đã xử lý" : "Đánh dấu đã xử lý"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
