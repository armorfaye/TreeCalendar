import { useConvexAuth, useQuery } from "convex/react";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { Platform, type ColorValue } from "react-native";

import { Icon, type IconName } from "@/components/icon";
import { colors, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

function tabIcon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon name={name} size={22} color={color} />;
  };
}

export default function TabsLayout() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const friends = useQuery(api.friends.list, isAuthenticated ? {} : "skip");
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  const requests = friends?.incoming.length ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.subtle,
        tabBarLabelStyle: type.tab,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 0.5,
          // Browsers report no bottom safe area, so give icon + label room explicitly.
          ...(Platform.OS === "web" ? { height: 72, paddingTop: 8, paddingBottom: 12 } : null),
        },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="discover" options={{ title: "Discover", tabBarButtonTestID: "tab-discover", tabBarIcon: tabIcon("compass") }} />
      <Tabs.Screen name="explore" options={{ title: "Explore", tabBarButtonTestID: "tab-explore", tabBarIcon: tabIcon("sparkles") }} />
      <Tabs.Screen name="map" options={{ title: "Map", tabBarButtonTestID: "tab-map", tabBarIcon: tabIcon("map-pin") }} />
      <Tabs.Screen name="calendar" options={{ title: "Calendar", tabBarButtonTestID: "tab-calendar", tabBarIcon: tabIcon("calendar") }} />
      <Tabs.Screen name="following" options={{ title: "Following", tabBarButtonTestID: "tab-following", tabBarIcon: tabIcon("bookmark") }} />
      <Tabs.Screen
        name="friends"
        options={{ title: "Friends", tabBarButtonTestID: "tab-friends", tabBarIcon: tabIcon("users"), tabBarBadge: requests || undefined }}
      />
      <Tabs.Screen name="profile" options={{ title: "Me", tabBarButtonTestID: "tab-profile", tabBarIcon: tabIcon("user") }} />
      {/* Still reachable (Discover links to Ask, Following links to Saved); off the tab bar to keep it to the core views. */}
      <Tabs.Screen name="feed" options={{ title: "Ask", href: null }} />
      <Tabs.Screen name="saved" options={{ title: "Saved", href: null }} />
    </Tabs>
  );
}
