"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { broadcastAuthChange } from "@aws-blocks/blocks/ui";
import { authApi } from "aws-blocks";

export function AdminAccountMenu() {
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    void authApi.getAuthState().then((state) => {
      setUsername(state.user?.username ?? "");
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const signOut = async () => {
    setSigningOut(true);
    await authApi.setAuthState({ action: "signOut" });
    broadcastAuthChange(null);
    router.replace("/login");
    router.refresh();
  };

  const initials =
    username
      .split(/[\s._-]+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "A";

  return (
    <div className="admin-account" ref={rootRef}>
      <button
        type="button"
        className="account-trigger"
        aria-label="Open account menu"
        aria-expanded={open}
        title="Account"
        onClick={() => setOpen((current) => !current)}
      >
        {username ? initials : <UserRound size={17} />}
      </button>
      {open ? (
        <div className="account-menu">
          <span>{username || "Admin"}</span>
          <button type="button" onClick={signOut} disabled={signingOut}>
            <LogOut size={15} />
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
