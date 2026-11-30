import LeadCaptureWidget from "@/components/LeadCaptureWidget";

export default async function EmbedCapturePage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const params = await searchParams;
  const source = params.source || "website-embed";

  return (
    <main className="min-h-screen bg-transparent flex items-center justify-center p-2">
      <div className="w-full max-w-lg">
        <LeadCaptureWidget source={source} />
      </div>
    </main>
  );
}