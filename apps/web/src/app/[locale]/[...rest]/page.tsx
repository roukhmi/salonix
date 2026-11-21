import { notFound } from "next/navigation";

/** Any path that matches no page renders the localized 404 (app/[locale]/not-found.tsx). */
export default function CatchAllPage() {
  notFound();
}
