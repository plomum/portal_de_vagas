/** Official Plomum signature, correct variant per theme. Never text-only. */
export function BrandLogo({
  lightUrl,
  darkUrl,
  alt = "Plomum",
  className = "h-9 w-auto max-w-[220px] object-contain",
}: {
  lightUrl?: string | null;
  darkUrl?: string | null;
  alt?: string;
  className?: string;
}) {
  const light = lightUrl || "/plomum/plomum_dark.svg";
  const dark = darkUrl || "/plomum/plomum_light.svg";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- official signature */}
      <img src={light} alt={alt} className={`${className} dark:hidden`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- official signature */}
      <img src={dark} alt="" aria-hidden className={`${className} hidden dark:block`} />
    </>
  );
}
