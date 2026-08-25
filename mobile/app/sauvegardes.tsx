import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import OverlayScreen from "../components/OverlayScreen";
import Reveal from "../components/Reveal";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { connectGoogleDrive, disconnectGoogleDrive, fetchGoogleStatus, type GoogleStatus } from "../lib/google";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type BackupMeta = { id: number; created_at: number; kind: string; bytes: number; cycles: number; recrutements: number };

const PRE_KIND_LABEL: Record<string, string> = { restauration: "avant restauration", brvm: "avant maj BRVM", pricehist: "avant historique des cours" };

/**
 * Style + libellé d'un genre de sauvegarde. `pré-*` regroupe tous les instantanés de sécurité pris
 * avant une opération qui écrase des données (restauration, mise à jour BRVM, historique des cours,
 * et tout futur cas similaire) — reconnus par préfixe plutôt que listés un par un, pour ne jamais
 * retomber sur le générique dès qu'un nouveau `pré-X` apparaît côté serveur.
 */
function kindDisplay(kind: string, colors: ThemeColors): { label: string; bg: string; c: string; icon: keyof typeof Feather.glyphMap } {
  if (kind === "auto") return { label: "Automatique", bg: colors.greenBg, c: colors.green, icon: "refresh-cw" };
  if (kind === "manuel") return { label: "Manuelle", bg: colors.blueBg, c: colors.blue, icon: "download" };
  if (kind.startsWith("pré-")) {
    const suffix = kind.slice(4);
    return { label: `Sécurité · ${PRE_KIND_LABEL[suffix] ?? suffix}`, bg: colors.amberBg, c: colors.amber, icon: "shield" };
  }
  return { label: kind, bg: colors.fillSoft, c: colors.acier, icon: "archive" };
}

function timeAgo(ts: number): string {
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 60) return `il y a ${Math.max(diffMin, 1)} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `il y a ${diffH} h`;
  return `il y a ${Math.round(diffH / 24)} j`;
}

function freshnessColor(ts: number, colors: ThemeColors): string {
  const diffH = (Date.now() - ts) / 3600000;
  if (diffH < 24) return colors.green;
  if (diffH < 24 * 7) return colors.amber;
  return colors.red;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${n} o`;
}

export default function SauvegardesScreen() {
  const { logout } = useAuth();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [backups, setBackups] = useState<BackupMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/backups");
      const body = await res.json();
      setBackups(body.backups ?? []);
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger les sauvegardes.");
    }
  }, [logout]);

  const loadGoogleStatus = useCallback(async () => {
    try {
      setGoogleStatus(await fetchGoogleStatus());
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    }
  }, [logout]);

  useEffect(() => {
    load();
    loadGoogleStatus();
  }, [load, loadGoogleStatus]);

  async function handleBackupNow() {
    setSaving(true);
    try {
      const res = await apiFetch("/api/backup", { method: "POST" });
      if (res.ok) {
        await load();
      } else {
        Alert.alert("Échec de la sauvegarde", "La sauvegarde n'a pas pu être créée. Réessaie dans un instant.");
      }
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      Alert.alert("Échec de la sauvegarde", "La sauvegarde n'a pas pu être créée. Réessaie dans un instant.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConnectGoogle() {
    setGoogleBusy(true);
    try {
      const result = await connectGoogleDrive();
      if (result === "connected") {
        await loadGoogleStatus();
        await handleBackupNow(); // preuve immédiate : une sauvegarde part tout de suite vers le Drive fraîchement connecté
      } else if (result === "error") {
        Alert.alert("Connexion impossible", "La connexion à Google Drive a échoué. Réessaie dans un instant.");
      }
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      Alert.alert("Connexion impossible", "La connexion à Google Drive a échoué. Réessaie dans un instant.");
    } finally {
      setGoogleBusy(false);
    }
  }

  function confirmDisconnectGoogle() {
    Alert.alert("Déconnecter Google Drive", "Les prochaines sauvegardes ne seront plus envoyées sur ton Drive.", [
      { text: "Annuler", style: "cancel" },
      { text: "Déconnecter", style: "destructive", onPress: handleDisconnectGoogle },
    ]);
  }

  async function handleDisconnectGoogle() {
    setGoogleBusy(true);
    try {
      await disconnectGoogleDrive();
      await loadGoogleStatus();
    } catch {
      Alert.alert("Erreur", "La déconnexion a échoué. Réessaie dans un instant.");
    } finally {
      setGoogleBusy(false);
    }
  }

  function confirmRestore(b: BackupMeta) {
    Alert.alert("Restaurer cette sauvegarde", `Sauvegarde du ${formatDate(b.created_at)}. L'état actuel sera d'abord sauvegardé, puis remplacé.`, [
      { text: "Annuler", style: "cancel" },
      { text: "Restaurer", style: "destructive", onPress: () => restore(b.id) },
    ]);
  }

  async function restore(id: number) {
    setRestoringId(id);
    try {
      const res = await apiFetch("/api/restore", { method: "POST", body: JSON.stringify({ id }) });
      if (res.ok) {
        await load();
        Alert.alert("Restauration effectuée", "Les données ont été restaurées.");
      } else {
        Alert.alert("Échec de la restauration", "Les données n'ont pas pu être restaurées. Réessaie dans un instant.");
      }
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      Alert.alert("Échec de la restauration", "Les données n'ont pas pu être restaurées. Réessaie dans un instant.");
    } finally {
      setRestoringId(null);
    }
  }

  if (error) {
    return (
      <OverlayScreen title="Sauvegardes">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!backups) {
    return (
      <OverlayScreen title="Sauvegardes">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  const totalBytes = backups.reduce((s, b) => s + b.bytes, 0);

  return (
    <OverlayScreen title="Sauvegardes">
      <ScrollView contentContainerStyle={styles.content}>
        <Reveal>
          <View style={styles.googleCard}>
            <View style={[styles.rowIcon, { backgroundColor: colors.blueBg }]}>
              <Feather name="cloud" size={18} color={colors.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Google Drive</Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {googleStatus?.connected ? `Connecté · ${googleStatus.email}` : "Non connecté — pas de copie externe"}
              </Text>
            </View>
            <Tap
              style={googleStatus?.connected ? styles.googleDisconnectBtn : styles.googleConnectBtn}
              onPress={googleStatus?.connected ? confirmDisconnectGoogle : handleConnectGoogle}
              disabled={googleBusy || googleStatus === null}
            >
              {googleBusy ? (
                <ActivityIndicator size="small" color={googleStatus?.connected ? colors.red : "#fff"} />
              ) : (
                <Text style={googleStatus?.connected ? styles.googleDisconnectText : styles.googleConnectText}>
                  {googleStatus?.connected ? "Déconnecter" : "Connecter"}
                </Text>
              )}
            </Tap>
          </View>
        </Reveal>

        <Reveal delay={70}>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <View style={styles.statHead}>
                <Text style={styles.statLabel}>Sauvegardes</Text>
                <Feather name="archive" size={12} color={colors.muted2} />
              </View>
              <Text style={styles.statVal}>{backups.length}</Text>
            </View>
            <View style={styles.stat}>
              <View style={styles.statHead}>
                <Text style={styles.statLabel}>Dernière</Text>
                <Feather name="clock" size={12} color={colors.muted2} />
              </View>
              <Text style={[styles.statVal, backups[0] && { color: freshnessColor(backups[0].created_at, colors) }]}>
                {backups[0] ? timeAgo(backups[0].created_at) : "—"}
              </Text>
            </View>
            <View style={styles.stat}>
              <View style={styles.statHead}>
                <Text style={styles.statLabel}>Espace</Text>
                <Feather name="hard-drive" size={12} color={colors.muted2} />
              </View>
              <Text style={styles.statVal}>{formatBytes(totalBytes)}</Text>
            </View>
          </View>
        </Reveal>

        <Reveal delay={130}>
          <Tap style={styles.backupBtn} onPress={handleBackupNow} disabled={saving}>
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="save" size={16} color="#fff" />
                <Text style={styles.backupBtnText}>Sauvegarder maintenant</Text>
              </>
            )}
          </Tap>
        </Reveal>

        <Reveal delay={190}>
          {backups.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Feather name="archive" size={26} color={colors.muted2} />
              <Text style={styles.empty}>Aucune sauvegarde pour l&apos;instant.</Text>
            </View>
          ) : (
            <View style={styles.card}>
              {backups.map((b) => {
                const kd = kindDisplay(b.kind, colors);
                return (
                  <View key={b.id} style={styles.row}>
                    <View style={[styles.rowIcon, { backgroundColor: kd.bg }]}>
                      <Feather name={kd.icon} size={16} color={kd.c} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{kd.label}</Text>
                      <Text style={styles.rowMeta}>
                        {formatDate(b.created_at)} · {formatBytes(b.bytes)} · {b.cycles} cycle{b.cycles > 1 ? "s" : ""}
                        {b.recrutements > 0 ? ` · ${b.recrutements} recrutement${b.recrutements > 1 ? "s" : ""}` : ""}
                      </Text>
                    </View>
                    <Tap style={styles.restoreBtn} onPress={() => confirmRestore(b)} disabled={restoringId === b.id}>
                      {restoringId === b.id ? <ActivityIndicator size="small" color={colors.orange} /> : <Text style={styles.restoreBtnText}>Restaurer</Text>}
                    </Tap>
                  </View>
                );
              })}
            </View>
          )}
        </Reveal>
      </ScrollView>
    </OverlayScreen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  errorText: { fontFamily: fonts.sans, color: colors.ink, padding: 20 },
  content: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
  googleCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, padding: 14 },
  googleConnectBtn: { backgroundColor: colors.anthracite, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, minWidth: 88, alignItems: "center" },
  googleConnectText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: "#fff" },
  googleDisconnectBtn: { paddingHorizontal: 12, paddingVertical: 8, minWidth: 88, alignItems: "center" },
  googleDisconnectText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.red },
  statsRow: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 13 },
  statHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 5 },
  statLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
  statVal: { fontFamily: fonts.monoBold, fontSize: 14, color: colors.ink },
  backupBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.anthracite },
  backupBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: "#fff" },
  emptyWrap: { alignItems: "center", gap: 10, marginTop: 20 },
  empty: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted, textAlign: "center" },
  card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.ink },
  rowMeta: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.muted2, marginTop: 2 },
  restoreBtn: { minWidth: 74, alignItems: "center" },
  restoreBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.orange },
  });
}
