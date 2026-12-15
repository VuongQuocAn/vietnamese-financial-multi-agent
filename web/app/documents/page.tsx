import { DocumentList } from "@/components/document-list";
import { UploadDropzone } from "@/components/upload-dropzone";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string | string[]; library?: string }>;
}) {
  const { session, library } = await searchParams;
  return (
    <div className="page library-page">
      <header className="page-heading">
        <h1>Thư viện tài liệu</h1>
        <p className="page-description">
          Chọn một hoặc nhiều báo cáo để hỏi đáp, hoặc mở PDF để đối chiếu số
          liệu.
        </p>
      </header>
      <UploadDropzone />
      <DocumentList
        key={library}
        initialLibrary={library}
        session={typeof session === "string" ? session : undefined}
      />
    </div>
  );
}
