import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Network,
  Play,
  FileText,
} from "lucide-react";
import { Brand } from "@/components/navigation";
import { repository, prompts, demoQuestion } from "@/lib/brand";
import { AgentTour, TraceArt } from "@/components/agent-tour";
import "./home.css";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  if (query.session || query.run) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value) for (const v of [value].flat()) params.append(key, v);
    redirect("/chat?" + params);
  }
  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-copy">
          <div className="signal">
            <span>
              <i />
              <i />
              <i />
            </span>{" "}
            Trợ lý AI phân tích tài chính
          </div>
          <h1>
            Đọc báo cáo.
            <br />
            Hiểu từng <em>con số.</em>
          </h1>
          <p>
            Đặt câu hỏi bằng tiếng Việt. Theo dõi cách các tác nhân AI tìm dữ
            liệu, thực hiện phép tính và dẫn bạn về đúng trang báo cáo.
          </p>
          <div className="hero-actions">
            <Link className="primary" href="/chat" prefetch={false}>
              Khám phá demo <ArrowRight size={19} />
            </Link>
            <a className="watch" href="#demo">
              <Play size={15} /> Xem ví dụ
            </a>
          </div>
        </div>
        <TraceArt />
      </section>
      <section id="demo" className="showcase">
        <div className="demo-intro">
          <div className="signal">
            <BookOpenText size={18} /> Ví dụ minh họa
          </div>
          <h2>
            Từ câu hỏi đến
            <br /> trang báo cáo
          </h2>
          <p>{demoQuestion}</p>
          <Link prefetch={false} href="/chat?example=3" className="action-link">
            Đưa câu hỏi vào hội thoại <ArrowRight size={17} />
          </Link>
        </div>
        <AgentTour />
      </section>
      <section className="discover" id="agents">
        <div>
          <div className="signal">
            <Network size={18} /> Đồ thị bằng chứng EF-EG
          </div>
          <h2>Con số này đến từ đâu?</h2>
          <p>
            Khám phá các liên kết giữa chỉ tiêu, bảng số liệu và vị trí trên báo
            cáo gốc. Chọn một nút để xem những dữ kiện liên quan.
          </p>
          <Link href="/graph" prefetch={false} className="action-link">
            Khám phá đồ thị <ArrowRight size={17} />
          </Link>
        </div>
        <div className="ask-list">
          <h3>Thử một câu hỏi khác</h3>
          {prompts.map(([label, q], i) => (
            <Link prefetch={false} href={"/chat?example=" + i} key={label}>
              <span>{label}</span>
              {q}
              <ArrowUpRight size={18} />
            </Link>
          ))}
        </div>
      </section>
      <footer>
        <Brand />
        <Link href="/documents" prefetch={false}>
          <FileText size={16} /> Thư viện tài liệu
        </Link>
        <a href={repository} target="_blank" rel="noopener noreferrer">
          Mã nguồn DACNTT <ArrowUpRight size={15} />
        </a>
      </footer>
    </main>
  );
}
