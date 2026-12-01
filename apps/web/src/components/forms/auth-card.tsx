import type { ReactNode } from "react";

/** Title, lead and body of an authentication page. */
export function AuthCard({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="animate-rise rounded-3xl border border-border bg-surface p-6 shadow-soft sm:p-8">
      <h1 className="text-display-lg font-semibold">{title}</h1>
      {lead ? <p className="mt-2 text-muted-foreground">{lead}</p> : null}
      <div className="mt-7">{children}</div>
      {footer ? (
        <div className="mt-7 border-t border-border pt-5 text-[0.9375rem]">{footer}</div>
      ) : null}
    </div>
  );
}
