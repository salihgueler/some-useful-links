"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Authenticator, onAuthChange } from "@aws-blocks/blocks/ui";
import { authApi } from "aws-blocks";

export function AdminLogin() {
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.replaceChildren(
      Authenticator(authApi, {
        headings: { signedOut: "Admin account" },
        actions: {
          signIn: {
            heading: "Sign in",
            submitLabel: "Sign in",
            fields: {
              username: {
                label: "Username",
                autocomplete: "username",
              },
              password: {
                label: "Password",
                autocomplete: "current-password",
              },
            },
          },
          signUp: {
            heading: "Create account",
            submitLabel: "Create account",
            fields: {
              username: {
                label: "Username",
                autocomplete: "username",
              },
              password: {
                label: "Password",
                autocomplete: "new-password",
              },
            },
          },
        },
      }),
    );
    const unsubscribe = onAuthChange(authApi, (user) => {
      if (user) {
        router.replace("/admin");
        router.refresh();
      }
    });
    return () => {
      unsubscribe();
      container.replaceChildren();
    };
  }, [router]);

  return <div className="auth-widget" ref={containerRef} />;
}
