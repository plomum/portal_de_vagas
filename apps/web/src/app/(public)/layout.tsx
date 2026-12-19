import Link from "next/link";
import { LanguageSelector } from "@/i18n/LanguageSelector";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="fixed right-4 top-4 z-50 flex items-center gap-2">
        <Link href="/ajuda" className="inline-flex h-8 items-center rounded-full border border-hairline bg-pure-snow/80 px-3 text-small font-medium text-soft-ink backdrop-blur hover:text-near-ink">Ajuda / Help</Link>
        <LanguageSelector variant="compact" />
      </div>
      {children}
    </div>
  );
}
