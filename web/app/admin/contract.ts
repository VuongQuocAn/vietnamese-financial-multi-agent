export const states = {
  user: "Chưa cấp",
  pending: "Chờ duyệt",
  approved: "Đã cấp",
  rejected: "Từ chối",
  expired: "Hết hạn",
  revoked: "Đã thu hồi",
  suspended: "Tạm khóa",
};

export type Limits = {
  qa_limit: number;
  ocr_limit: number;
  document_limit: number;
  pdf_mb: number;
};

export type Policy = Limits & { qa: boolean; ocr: boolean };
export type Settings = Policy & {
  version: number;
  enabled: boolean;
  public_paused: boolean;
  owner_qa_limit: number;
  owner_ocr_limit: number;
  owner_document_limit: number;
  owner_pdf_mb: number;
  public_daily: number;
  public_monthly: number;
  owner_daily: number;
  owner_monthly: number;
  total_daily: number;
  total_monthly: number;
};

export const modeLabels = {
  off: "Tắt toàn bộ AI",
  owner: "Chỉ Owner",
  approved: "Owner và người được duyệt",
};

export function aiMode(settings: Pick<Settings, "enabled" | "public_paused">) {
  if (!settings.enabled) return "off";
  return settings.public_paused ? "owner" : "approved";
}

export function modeSettings(mode: FormDataEntryValue | null) {
  return {
    enabled: mode === "owner" || mode === "approved",
    public_paused: mode !== "approved",
  };
}

export type Member = {
  id: string;
  name: string;
  email: string;
  avatar_url?: string | null;
  created_at: string;
  last_seen?: string | null;
  access: Policy & {
    admin: boolean;
    status: keyof typeof states;
    expires_at: string | null;
  };
  qa_used: number;
  ocr_used: number;
  documents: number;
  cost_usd: number;
};

export type AccessRequest = {
  id: string;
  owner_id: string;
  message: string | null;
  created_at: string;
  status: "pending" | "rejected" | "approved";
};

export type Invite = Policy & {
  id: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  revoked_at: string | null;
  days: number;
};

export type Data = {
  settings: Settings;
  users: Member[];
  requests: AccessRequest[];
  invites: Invite[];
  feedback: {
    owner_id: string;
    message_id: string;
    rating: "positive" | "negative";
    comment: string | null;
    category: string | null;
    created_at: string;
    handled: boolean;
  }[];
  usage: {
    owner_id: string;
    kind: string;
    units: number;
    cost_usd: number | null;
    reserved_usd: number;
    status: string;
    created_at: string;
  }[];
  days: { date: string; qa: number; ocr: number; cost_usd: number }[];
  totals: {
    today_usd: number;
    month_usd: number;
    reserved_usd: number;
    held_usd: number;
    unknown_usd: number;
    available_usd: number;
    owner_available_usd: number;
    public_available_usd: number;
    owner_reserved_usd: number;
    public_reserved_usd: number;
    public_day_usd: number;
    public_month_usd: number;
    owner_day_usd: number;
    owner_month_usd: number;
  };
  deployment_enabled: boolean;
  deployment_monthly: number;
  key_ready: boolean;
  jobs_enabled: boolean;
  qa_model: string;
  qa_models: string[];
  ocr_model: string;
  qa_ready: boolean;
  ocr_ready: boolean;
};

export type DialogState =
  | { kind: "manage"; user: Member }
  | { kind: "grant"; user: Member; request?: AccessRequest }
  | { kind: "revoke" | "suspend"; user: Member }
  | { kind: "reject"; request: AccessRequest }
  | { kind: "invite" | "stop" | "settings" }
  | { kind: "cancel-invite"; invite: Invite }
  | { kind: "code"; code: string };

export type Action = Exclude<DialogState["kind"], "code" | "manage"> | "feedback";
export type Controls = {
  data: Data;
  members: Map<string, Member>;
  open: (dialog: DialogState) => void;
  save: (action: Action, payload: object) => Promise<boolean>;
  busy: boolean;
};

const money = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
export const usd = (amount: number) => money.format(amount) + " USD";

const dateTime = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
export const stamp = (value?: string | null) => (value ? dateTime.format(new Date(value)) : "—");
export const duration = (days: number) => (!days ? "Không giới hạn" : days === 1 ? "24 giờ" : days + " ngày");
