import { MetadataReview } from "@/components/metadata-review";

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const [{ id }, { session }] = await Promise.all([params, searchParams]);
  return (
    <MetadataReview
      key={id}
      id={id}
      session={typeof session === "string" ? session : undefined}
    />
  );
}
