import type { AnchorHTMLAttributes, ReactNode } from "react";
import { safeHref } from "@/lib/format";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: unknown; hosts: readonly string[]; children?: ReactNode; "data-testid"?: string };

/**
 * A link whose address comes from the data (#473): a link when `safeHref` allows it, else the same words as plain
 * text, so a bad address in the export never becomes a link on the site.
 */
export default function DataLink({ href, hosts, children, ...rest }: Props) {
  const safe = safeHref(href, hosts);
  if (!safe) return <span data-testid={rest["data-testid"]}>{children}</span>;
  return (
    <a href={safe} {...rest}>
      {children}
    </a>
  );
}
