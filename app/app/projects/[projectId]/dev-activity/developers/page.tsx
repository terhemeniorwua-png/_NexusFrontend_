import { redirect } from 'next/navigation';

export default async function DeveloperActivityPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  redirect(`/app/projects/${encodeURIComponent(projectId)}/dev-activity`);
}
