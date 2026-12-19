import type { Route } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// The root page owns the "no workspace yet" case (it answers 404 until the
// first staff Access sign-in provisions the workspace).
export default function JobsPage() {
  redirect("/" as Route);
}
