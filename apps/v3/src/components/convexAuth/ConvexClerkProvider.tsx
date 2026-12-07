"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";

import { useConvexClient } from "@/components/convexAuth/useConvexClient";

export function ConvexClerkProvider({
  convexUrl,
  children,
}: {
  convexUrl: string;
  children: React.ReactNode;
}) {
  const client = useConvexClient(convexUrl);
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
