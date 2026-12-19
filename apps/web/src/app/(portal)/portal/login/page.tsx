import { redirect } from "next/navigation";

/** Single sign-in screen lives at /login. */
export default function PortalLoginRedirect() {
  redirect("/login");
}
