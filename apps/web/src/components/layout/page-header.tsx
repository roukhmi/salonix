import type { ReactNode } from "react";

export function PageHeader({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <div className="relative overflow-hidden border-b border-border bg-surface-muted">
      <div
        aria-hidden="true"
        className="absolute inset-0 pattern-zellige [mask-image:linear-gradient(to_left,black,transparent_70%)] rtl:[mask-image:linear-gradient(to_right,black,transparent_70%)]"
      />
      <div className="relative container-page animate-rise py-10 sm:py-12">
        <h1 className="text-display-xl font-semibold">{title}</h1>
        {lead ? <p className="mt-2 text-lg text-muted-foreground">{lead}</p> : null}
        {children}
      </div>
    </div>
  );
}
