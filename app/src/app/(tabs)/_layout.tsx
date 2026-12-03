import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { Platform, Text, View, useWindowDimensions, type ColorValue } from "react-native";

import { Icon, type IconName } from "@/components/icon";
import { colors, fonts, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

function tabIcon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon name={name} size={20} color={color} strokeWidth={1.6} />;
  };
}

/** Sidebar header on wide screens: the wordmark, the way a workspace name tops a Notion sidebar. */
function SidebarHeader() {
  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 20, paddingBottom: 18, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name="tree" size={20} color={colors.brand} strokeWidth={1.75} />
      <Text style={{ fontFamily: fonts.serif, fontSize: 19, fontWeight: "600", color: colors.ink }}>TreeCalendar</Text>
    </View>
  );
}

export default function TabsLayout() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const friends = useQuery(api.friends.list, isAuthenticated ? {} : "skip");
  const { width } = useWindowDimensions();
  const ping = useMutation(api.stats.ping);
  // Counts the student as active today (once per day, server side) for usage numbers.
  useEffect(() => {
    if (isAuthenticated) ping().catch(() => {});
  }, [isAuthenticated, ping]);
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  const requests = friends?.incoming.length ?? 0;
  const sidebar = Platform.OS === "web" && width >= 1024;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: sidebar ? { ...type.meta, fontWeight: "500" } : type.tab,
        ...(sidebar
          ? {
              tabBarPosition: "left",
              tabBarVariant: "material",
              tabBarLabelPosition: "beside-icon",
              tabBarActiveBackgroundColor: colors.secondary,
              tabBarItemStyle: { borderRadius: 6, marginHorizontal: 8, marginVertical: 1, height: 36, justifyContent: "flex-start", paddingHorizontal: 6 },
              tabBarStyle: { width: 232, backgroundColor: "#F7F7F5", borderRightColor: colors.line, borderRightWidth: 1, paddingTop: 64 },
              tabBarIconStyle: { marginRight: 2 },
              tabBarBackground: () => (
                <View style={{ flex: 1, backgroundColor: "#F7F7F5" }}>
                  <SidebarHeader />
                </View>
              ),
            }
          : {
              tabBarStyle: {
                backgroundColor: colors.surface,
                borderTopColor: colors.line,
                borderTopWidth: 1,
                // Browsers report no bottom safe area, so give icon + label room explicitly.
                ...(Platform.OS === "web" ? { height: 68, paddingTop: 8, paddingBottom: 10 } : null),
              },
            }),
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="calendar" options={{ title: "Calendar", tabBarButtonTestID: "tab-calendar", tabBarIcon: tabIcon("calendar") }} />
      <Tabs.Screen name="explore" options={{ title: "Explore", tabBarButtonTestID: "tab-explore", tabBarIcon: tabIcon("compass") }} />
      <Tabs.Screen name="map" options={{ title: "Map", tabBarButtonTestID: "tab-map", tabBarIcon: tabIcon("map-pin") }} />
      <Tabs.Screen name="feed" options={{ title: "Ask", tabBarButtonTestID: "tab-feed", tabBarIcon: tabIcon("search") }} />
      <Tabs.Screen name="following" options={{ title: "Following", tabBarButtonTestID: "tab-following", tabBarIcon: tabIcon("bookmark") }} />
      <Tabs.Screen
        name="friends"
        options={{ title: "Friends", tabBarButtonTestID: "tab-friends", tabBarIcon: tabIcon("users"), tabBarBadge: requests || undefined }}
      />
      <Tabs.Screen name="profile" options={{ title: "Me", tabBarButtonTestID: "tab-profile", tabBarIcon: tabIcon("user") }} />
      {/* Reachable from Following ("Saved events"); off the bar to keep it to the main views. */}
      <Tabs.Screen name="saved" options={{ title: "Saved", href: null }} />
    </Tabs>
  );
}
