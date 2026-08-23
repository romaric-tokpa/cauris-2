import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import CategorySheet, { type EditableCategory } from "../components/CategorySheet";
import OverlayScreen from "../components/OverlayScreen";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { categoryColorTokens, fetchCategories, type CategoriesResponse, type CategoryType } from "../lib/categories";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

export default function CategoriesScreen() {
  const { logout } = useAuth();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [data, setData] = useState<CategoriesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetType, setSheetType] = useState<CategoryType>("dépense");
  const [editing, setEditing] = useState<EditableCategory | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await fetchCategories());
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger les catégories.");
    }
  }, [logout]);

  useEffect(() => {
    load();
  }, [load]);

  function openNew(type: CategoryType) {
    setSheetType(type);
    setEditing(null);
    setSheetOpen(true);
  }
  function openEdit(type: CategoryType, cat: EditableCategory) {
    setSheetType(type);
    setEditing(cat);
    setSheetOpen(true);
  }

  if (error) {
    return (
      <OverlayScreen title="Catégories">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!data) {
    return (
      <OverlayScreen title="Catégories">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  return (
    <OverlayScreen title="Catégories">
      <ScrollView contentContainerStyle={styles.content}>
        {(["dépense", "revenu"] as CategoryType[]).map((type) => (
          <View key={type}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{type === "dépense" ? "Dépense" : "Revenu"}</Text>
              <Tap style={styles.addBtn} onPress={() => openNew(type)} hitSlop={6}>
                <Feather name="plus" size={16} color={colors.orange} />
              </Tap>
            </View>
            <View style={styles.card}>
              {data[type].map((c) => {
                const tokens = categoryColorTokens(colors, c.color);
                return (
                  <Tap key={c.label} style={styles.row} onPress={() => openEdit(type, c)}>
                    <View style={[styles.rowIcon, { backgroundColor: tokens.bg }]}>
                      <Feather name={c.icon as keyof typeof Feather.glyphMap} size={16} color={tokens.c} />
                    </View>
                    <Text style={[styles.rowLabel, { flex: 1 }]} numberOfLines={1}>
                      {c.label}
                    </Text>
                    <Feather name="chevron-right" size={18} color={colors.muted2} />
                  </Tap>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      <CategorySheet
        visible={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          setSheetOpen(false);
          setEditing(null);
          load();
        }}
        onUnauthorized={logout}
        type={sheetType}
        editing={editing}
      />
    </OverlayScreen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    errorText: { fontFamily: fonts.sans, color: colors.ink, padding: 20 },
    content: { paddingHorizontal: 18, paddingBottom: 32, gap: 18 },
    sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
    sectionTitle: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
    addBtn: { width: 30, height: 30, borderRadius: 999, backgroundColor: colors.orangeBg, alignItems: "center", justifyContent: "center" },
    card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    rowIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    rowLabel: { fontFamily: fonts.sansMedium, fontSize: 14.5, color: colors.ink },
  });
}
