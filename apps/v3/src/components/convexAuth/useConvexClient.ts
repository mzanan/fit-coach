"use client";

import { ConvexReactClient } from "convex/react";
import { useState } from "react";

export function useConvexClient(convexUrl: string) {
  const [client] = useState(() => new ConvexReactClient(convexUrl));
  return client;
}
