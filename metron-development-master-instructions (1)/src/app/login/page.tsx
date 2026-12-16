import { redirect } from "next/navigation";
import { appendFallbackSession, getSessionContext } from "@/lib/auth";
import LoginScreen from "@/components/login-screen";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { user, fallbackToken } = await getSessionContext();
  if (user) redirect(appendFallbackSession("/", fallbackToken));
  const params = await searchParams;

  return <LoginScreen initialError={params.error} />;
}
