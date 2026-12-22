import type { AnchorHTMLAttributes, ReactNode } from "react";
import { outboundLinkProps } from "@/lib/links";

type SiteLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children?: ReactNode;
};

/** Anchor that opens off-site destinations in a new tab and keeps PHMSA Watch pages in place. */
export function SiteLink({ href, children, rel, target, ...rest }: SiteLinkProps) {
  const outbound = outboundLinkProps(href);
  return (
    <a href={href} {...rest} target={outbound.target ?? target} rel={outbound.rel ?? rel}>
      {children}
    </a>
  );
}
