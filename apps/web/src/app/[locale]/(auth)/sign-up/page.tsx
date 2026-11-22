import { accountTypeSchema } from "@salonix/validation";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/forms/auth-card";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { defaultDestination } from "@/lib/destinations";
import { getViewer } from "@/lib/viewer";
import { SignUpForm } from "./sign-up-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/sign-up">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.signUp" });
  return { title: t("title") };
}

export default async function SignUpPage({ params, searchParams }: PageProps<"/[locale]/sign-up">) {
  const locale = await pageLocale(params);
  const query = await searchParams;
  const viewer = await getViewer();
  if (viewer) redirect(defaultDestination(viewer, locale));

  // `?type=customer|business` preselects the account type (home page CTAs).
  const type = accountTypeSchema.safeParse(query.type);
  const t = await getTranslations({ locale, namespace: "auth.signUp" });
  return (
    <AuthCard
      title={t("title")}
      lead={t("lead")}
      footer={
        <p className="text-muted-foreground">
          {t("haveAccount")}{" "}
          <Link
            href="/sign-in"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t("signIn")}
          </Link>
        </p>
      }
    >
      <SignUpForm initialType={type.success ? type.data : "customer"} />
    </AuthCard>
  );
}
