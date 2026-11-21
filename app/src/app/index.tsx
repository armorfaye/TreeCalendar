import { useConvexAuth, useQuery } from "convex/react";
import { Redirect } from "expo-router";

import { Brand, Centered } from "@/components/ui";
import { api } from "@/convex/_generated/api";

/** Signed out -> sign-in; signed in without interests -> onboarding; else the calendar. */
export default function Index() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");

  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  if (isLoading || me === undefined) {
    return (
      <Centered>
        <Brand size={32} />
      </Centered>
    );
  }
  if (me === null) return <Redirect href="/sign-in" />;
  return <Redirect href={me.onboarded ? "/calendar" : "/onboarding"} />;
}
