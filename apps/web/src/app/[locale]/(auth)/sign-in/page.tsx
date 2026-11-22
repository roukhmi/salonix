import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/forms/auth-card";
import { Alert } from "@/components/ui/alert";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { defaultDestination } from "@/lib/destinations";
import { safeNextPath } from "@/lib/safe-redirect";
import { getViewer } from "@/lib/viewer";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.signIn" });
  return { title: t("title") };
}

export default async function SignInPage({ params, searchParams }: PageProps<"/[locale]/sign-in">) {
  const locale = await pageLocale(params);
  const query = await searchParams;
  // Only same-origin paths inside the app survive (open-redirect safe).
  const next = safeNextPath(query.next);

  const viewer = await getViewer();
  if (viewer) redirect(next ?? defaultDestination(viewer, locale));

  const t = await getTranslations({ locale, namespace: "auth" });
  const tErrors = await getTranslations({ locale, namespace: "formErrors" });
  return (
    <AuthCard
      title={t("signIn.title")}
      lead={t("signIn.lead")}
      footer={
        <p className="text-muted-foreground">
          {t("signIn.noAccount")}{" "}
          <Link
            href="/sign-up"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t("signIn.createAccount")}
          </Link>
        </p>
      }
    >
      {query.error === "link_invalid" ? (
        <Alert tone="error" className="mb-5">
          {tErrors("linkInvalid")}
        </Alert>
      ) : null}
      <SignInForm next={next} />
    </AuthCard>
  );
}
