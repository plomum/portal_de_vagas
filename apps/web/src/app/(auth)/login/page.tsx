import PortalLoginPage from "@/features/portal/PortalLoginPage";

export const dynamic = "force-dynamic";

/** Single sign-in screen: candidates by magic link, staff via Cloudflare Access link. */
export default function LoginPage() {
  return <PortalLoginPage />;
}
