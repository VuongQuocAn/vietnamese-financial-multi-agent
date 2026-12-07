import "../documents/documents.css";
export default function DocumentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <main className="legacy-docs">{children}</main>;
}
