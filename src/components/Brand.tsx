export function Brand({ dark = false, size = 32, href = "/" }: { dark?: boolean; size?: number; href?: string | null }) {
  const inner = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dark ? "/brand/logo-mark-light.svg" : "/brand/logo-mark.svg"} width={size} height={size} alt="" />
      <span className="leading-none">
        <span className={`block text-[15px] font-bold tracking-[0.09em] ${dark ? "text-white" : "text-[#0B2545] dark-brand"}`}>ANCHORLINE</span>
        <span className="mt-[3px] block text-[8px] tracking-[0.55em] text-[#00A37A]">CAPITAL</span>
      </span>
    </>
  );
  const cls = "flex shrink-0 items-center gap-2";
  return href ? <a href={href} className={cls} aria-label="Anchorline Capital">{inner}</a> : <span className={cls}>{inner}</span>;
}
