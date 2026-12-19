import HomePage from "../page";

export const dynamic = "force-dynamic";

type JobsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Render the public list directly at /jobs instead of redirecting to `/`:
// a stale edge/browser redirect for the root must never send candidates to
// a legacy .com.br host. Canonical host is people.plomum.com only.
export default async function JobsPage({ searchParams }: JobsPageProps) {
  return HomePage({ searchParams });
}
