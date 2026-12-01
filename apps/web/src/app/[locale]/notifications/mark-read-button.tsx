"use client";

import { LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { markNotificationsReadAction } from "@/actions/notifications";
import { Button } from "@/components/ui/button";

/** Marks one notification, or all of them (`id="all"`), as read (NOT-06). */
export function MarkReadButton({ id }: { id: string }) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant={id === "all" ? "secondary" : "ghost"}
      size="md"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() =>
        startTransition(async () => {
          const result = await markNotificationsReadAction({ id, locale });
          if (result.ok) router.refresh();
        })
      }
    >
      {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
      {id === "all" ? t("markAllRead") : t("markRead")}
    </Button>
  );
}
