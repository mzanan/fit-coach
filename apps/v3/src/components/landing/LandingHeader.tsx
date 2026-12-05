import { SignInButton } from "@clerk/nextjs";

import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export function LandingHeader() {
  return (
    <header className="hairline-b sticky top-0 z-10 bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-nav max-w-(--container-wide) items-center gap-2 px-gutter">
        <BrandMark href="/" />
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <SignInButton mode="modal">
            <Button variant="outline">Sign in</Button>
          </SignInButton>
        </div>
      </div>
    </header>
  );
}
