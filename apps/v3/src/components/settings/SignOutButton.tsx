"use client";

import { LogOut } from "lucide-react";

import { ListRow } from "@/components/ui/ListRow";
import { useSignOut } from "@/hooks/useSignOut";

export function SignOutButton() {
  const { busy, signOut } = useSignOut();

  return (
    <ListRow
      icon={LogOut}
      label="Sign out"
      tone="danger"
      chevron={false}
      disabled={busy}
      pending={busy}
      onClick={signOut}
    />
  );
}
