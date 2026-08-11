import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { LogoMark } from "@/components/layout/LogoMark";
import { getAdminSession } from "@/lib/auth/admin-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin sign in",
  description: "Sign in to manage your link pages.",
};

export default async function LoginPage() {
  if (await getAdminSession()) redirect("/admin");

  return (
    <main className="auth-page">
      <header className="auth-brand">
        <Link href="/" aria-label="Some Useful Links home">
          <LogoMark />
          <span>Some Useful Links</span>
        </Link>
      </header>
      <section className="auth-workspace">
        <div className="auth-heading">
          <span className="auth-lock" aria-hidden="true">
            <LockKeyhole size={19} />
          </span>
          <p className="eyebrow">Admin workspace</p>
          <h1>Welcome back.</h1>
          <p>Sign in to manage pages and analytics.</p>
        </div>
        <AdminLogin />
      </section>
    </main>
  );
}
