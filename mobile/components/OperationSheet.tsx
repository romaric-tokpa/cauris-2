import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import CategorySheet from "./CategorySheet";
import Chip from "./Chip";
import DateField from "./DateField";
import { AmountField, ChipScroller, TextField } from "./FormField";
import Sheet from "./Sheet";
import Switch from "./Switch";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { categoryColorTokens, fetchCategories, type CategoriesResponse } from "../lib/categories";
import { enqueueOperation } from "../lib/offlineQueue";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type OpType = "dépense" | "revenu" | "virement";

export type EditableOperation = {
  id: string;
  date?: string;
  lib?: string;
  type: string;
  compte: string;
  compteDest?: string;
  cat?: string;
  montant: number;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
  accounts: { nom: string; type: string }[];
  activeMonthMm: string;
  editing?: EditableOperation | null;
  initialType?: OpType;
};

const TYPE_SIGN: Record<OpType, string> = { dépense: "−", revenu: "+", virement: "⇄" };
const TYPE_ICON: Record<OpType, keyof typeof Feather.glyphMap> = { dépense: "arrow-down", revenu: "arrow-up", virement: "repeat" };

function defaultDate(mm: string): string {
  const dd = String(new Date().getDate()).padStart(2, "0");
  return `${dd}/${mm}`;
}

function normalizeType(raw: string): OpType {
  return raw === "revenu" || raw === "virement" ? raw : "dépense";
}

export default function OperationSheet({ visible, onClose, onSaved, onUnauthorized, accounts, activeMonthMm, editing, initialType }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const TYPE_COLOR: Record<OpType, string> = { dépense: colors.red, revenu: colors.green, virement: colors.ink };
  // Distinct de TYPE_COLOR : sert de fond de pastille (Chip), donc doit rester une surface sombre lisible avec du
  // texte blanc dans les deux thèmes — colors.ink devient quasi blanc en thème sombre et y serait illisible.
  const TYPE_ACCENT: Record<OpType, string> = { dépense: colors.red, revenu: colors.green, virement: colors.anthracite };
  const [type, setType] = useState<OpType>("dépense");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate(activeMonthMm));
  const [lib, setLib] = useState("");
  const [compte, setCompte] = useState("");
  const [compteDest, setCompteDest] = useState("");
  const [cat, setCat] = useState("");
  const [frais, setFrais] = useState("");
  const [asDette, setAsDette] = useState(false);
  const [detteEcheance, setDetteEcheance] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoriesResponse | null>(null);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<{ cat: string; compte?: string } | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  // Ref (pas de state) : lue en temps réel dans le callback async de la suggestion, sans le
  // redéclencher à chaque sélection manuelle de compte.
  const compteTouchedRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    fetchCategories()
      .then(setCategories)
      .catch(() => {});
    compteTouchedRef.current = false;
    if (editing) {
      setType(normalizeType(editing.type));
      setAmount(String(Math.abs(editing.montant)));
      setDate(editing.date || defaultDate(activeMonthMm));
      setLib(editing.lib || "");
      setCompte(editing.compte || accounts[0]?.nom || "");
      setCompteDest(editing.compteDest || "");
      setCat(editing.cat || "");
    } else {
      setType(initialType ?? "dépense");
      setAmount("");
      setDate(defaultDate(activeMonthMm));
      setLib("");
      setCompte(accounts[0]?.nom || "");
      setCompteDest("");
      setCat("");
      setFrais("");
      setAsDette(false);
      setDetteEcheance("");
    }
    setError(null);
  }, [visible, editing, activeMonthMm, accounts, initialType]);

  const catType = type === "revenu" ? "revenu" : "dépense";
  const catList = categories ? categories[catType] : [];
  const isVir = type === "virement";

  // Suggestion de Tokpa (catégorie + compte) à partir du libellé tapé — se tait dès qu'une catégorie
  // est déjà choisie (manuellement ou via la suggestion elle-même), pour ne jamais interrompre
  // une saisie déjà faite.
  useEffect(() => {
    if (editing || isVir) return;
    const trimmed = lib.trim();
    if (trimmed.length < 2 || cat) {
      setSuggestion(null);
      setSuggestLoading(false);
      return;
    }
    setSuggestLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch("/api/operations/suggest", { method: "POST", body: JSON.stringify({ type: catType, lib: trimmed }) });
        if (!res.ok) return;
        const data: { cat: string | null; compte: string | null } = await res.json();
        // Si l'utilisateur a déjà choisi son compte à la main, on ne le propose plus dans la
        // suggestion — inutile de lui refourguer un compte qu'il vient sciemment d'écarter.
        const suggestCompte = !compteTouchedRef.current && data.compte ? data.compte : undefined;
        setSuggestion(data.cat ? { cat: data.cat, compte: suggestCompte } : null);
      } catch {
        // Une suggestion ratée n'empêche pas la saisie manuelle.
      } finally {
        setSuggestLoading(false);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [lib, catType, editing, isVir, cat]);

  function applySuggestion() {
    if (!suggestion) return;
    setCat(suggestion.cat);
    if (suggestion.compte) setCompte(suggestion.compte);
    setSuggestion(null);
  }

  function selectCompte(nom: string) {
    setCompte(nom);
    compteTouchedRef.current = true;
    // Retire le compte d'une suggestion déjà affichée (la catégorie reste proposable).
    setSuggestion((s) => (s?.compte ? { cat: s.cat } : s));
  }

  async function handleSave() {
    setError(null);
    if (!lib.trim()) return setError("Renseigne le libellé.");
    if (!date.trim()) return setError("Renseigne la date.");
    const montantNum = parseFloat(amount);
    if (!montantNum) return setError("Renseigne le montant.");
    if (!compte) return setError("Choisis un compte.");
    if (isVir && !compteDest) return setError("Choisis un compte de destination.");

    const body: Record<string, unknown> = {
      type,
      montant: montantNum,
      date: date.trim(),
      lib: lib.trim(),
      compte,
      compteDest: isVir ? compteDest : undefined,
      cat: !isVir ? cat : undefined,
    };
    if (!editing && frais) body.frais = parseFloat(frais);
    if (!editing && type === "dépense" && asDette) {
      body.asDette = true;
      body.detteEcheance = detteEcheance.trim() || undefined;
    }

    setSaving(true);
    try {
      const res = editing
        ? await apiFetch(`/api/operations/${editing.id}`, { method: "PATCH", body: JSON.stringify(body) })
        : await apiFetch("/api/operations", { method: "POST", body: JSON.stringify(body) });

      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.error || "Échec de l'enregistrement.");
        return;
      }
      onSaved();
    } catch (e) {
      if (e instanceof UnauthorizedError) return onUnauthorized();
      // apiFetch ne lève que sur un échec réseau (401 est géré à part) : hors ligne, on met en file au lieu d'échouer,
      // uniquement pour une NOUVELLE opération — modifier/supprimer une opération existante exige d'être en ligne.
      if (!editing) {
        await enqueueOperation(body);
        onSaved();
        return;
      }
      setError("Échec de l'enregistrement — vérifie ta connexion.");
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!editing) return;
    Alert.alert("Supprimer l'opération", "Cette action est irréversible.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: async () => {
          setSaving(true);
          try {
            const res = await apiFetch(`/api/operations/${editing.id}`, { method: "DELETE" });
            if (!res.ok) {
              const b = await res.json().catch(() => ({}));
              setError(b.error || "Échec de la suppression.");
              return;
            }
            onSaved();
          } catch (e) {
            if (e instanceof UnauthorizedError) return onUnauthorized();
            setError("Échec de la suppression.");
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  }

  return (
    <>
    <Sheet visible={visible} onClose={onClose} title={editing ? "Modifier l'opération" : isVir ? "Nouveau virement" : type === "revenu" ? "Nouveau revenu" : "Nouvelle dépense"}>
      <ChipScroller>
        {(["dépense", "revenu", "virement"] as OpType[]).map((t) => (
          <Chip
            key={t}
            label={t === "dépense" ? "Dépense" : t === "revenu" ? "Revenu" : "Virement"}
            icon={TYPE_ICON[t]}
            active={type === t}
            onPress={() => setType(t)}
            accent={TYPE_ACCENT[t]}
          />
        ))}
      </ChipScroller>

      <AmountField fieldLabel="Montant" value={amount} onChangeText={setAmount} sign={TYPE_SIGN[type]} color={TYPE_COLOR[type]} />

      <View style={styles.row}>
        <View style={styles.rowItem}>
          <TextField fieldLabel="Date" value={date} onChangeText={setDate} placeholder="JJ/MM" />
        </View>
        <View style={[styles.rowItem, { flex: 2 }]}>
          <TextField fieldLabel="Libellé" value={lib} onChangeText={setLib} placeholder="Ex. Loyer août" />
        </View>
      </View>

      {!editing && !isVir && !cat && (suggestion || suggestLoading) ? (
        <View style={styles.aiBox}>
          <View style={styles.aiIcon}>
            <Feather name="cpu" size={14} color={colors.green} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fraisTitle}>Tokpa suggère</Text>
            <Text style={styles.fraisSub}>{suggestion ? (suggestion.compte ? `${suggestion.cat} · ${suggestion.compte}` : suggestion.cat) : "Analyse du libellé…"}</Text>
          </View>
          {suggestion ? (
            <Pressable style={styles.aiApply} onPress={applySuggestion}>
              <Text style={styles.aiApplyText}>Appliquer</Text>
            </Pressable>
          ) : (
            <ActivityIndicator size="small" color={colors.green} />
          )}
        </View>
      ) : null}

      <Text style={styles.label}>Compte {isVir ? "source" : ""}</Text>
      <ChipScroller>
        {accounts.map((a) => (
          <Chip key={a.nom} label={a.nom} active={compte === a.nom} onPress={() => selectCompte(a.nom)} accent={colors.orange} />
        ))}
      </ChipScroller>

      {isVir ? (
        <>
          <Text style={styles.label}>Compte destination</Text>
          <ChipScroller>
            {accounts
              .filter((a) => a.nom !== compte)
              .map((a) => (
                <Chip key={a.nom} label={a.nom} active={compteDest === a.nom} onPress={() => setCompteDest(a.nom)} accent={colors.orange} />
              ))}
          </ChipScroller>
        </>
      ) : (
        <>
          <Text style={styles.label}>Catégorie</Text>
          <ChipScroller>
            {catList.map((c) => {
              const tokens = categoryColorTokens(colors, c.color);
              return (
                <Chip
                  key={c.label}
                  label={c.label}
                  icon={c.icon as keyof typeof Feather.glyphMap}
                  active={cat === c.label}
                  onPress={() => setCat(c.label)}
                  accent={tokens.c}
                />
              );
            })}
            <Chip label="Nouvelle…" icon="plus" onPress={() => setCatSheetOpen(true)} accent={colors.acier} />
          </ChipScroller>
        </>
      )}

      {!editing ? (
        <View style={styles.fraisBox}>
          <View style={styles.fraisIcon}>
            <Feather name="percent" size={14} color={colors.muted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fraisTitle}>Frais de transaction</Text>
            <Text style={styles.fraisSub}>Crée une ligne liée · catégorie Frais</Text>
          </View>
          <TextField value={frais} onChangeText={(v) => setFrais(v.replace(/\D/g, ""))} keyboardType="numeric" placeholder="0" style={styles.fraisInput} />
        </View>
      ) : null}

      {!editing && type === "dépense" ? (
        <>
          <View style={styles.detteBox}>
            <View style={styles.fraisIcon}>
              <Feather name="corner-down-left" size={14} color={colors.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fraisTitle}>Dette à rembourser</Text>
              <Text style={styles.fraisSub}>Un prêt à toi-même — une fois remboursée dans Coffres, l'argent revient sur ce compte</Text>
            </View>
            <Switch value={asDette} onValueChange={setAsDette} />
          </View>
          {asDette ? (
            <DateField fieldLabel="Échéance de remboursement" value={detteEcheance} onChange={setDetteEcheance} />
          ) : null}
        </>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        {editing ? (
          <Pressable style={styles.deleteBtn} onPress={handleDelete} disabled={saving}>
            <Feather name="trash-2" size={18} color={colors.red} />
          </Pressable>
        ) : null}
        <Pressable style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Enregistrer</Text>}
        </Pressable>
      </View>
      </Sheet>

      <CategorySheet
        visible={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        onSaved={() => {
          setCatSheetOpen(false);
          fetchCategories()
            .then(setCategories)
            .catch(() => {});
        }}
        onUnauthorized={onUnauthorized}
        type={catType}
        editing={null}
      />
    </>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  rowItem: { flex: 1 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.muted, marginHorizontal: 2, marginBottom: 8 },
  fraisBox: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  detteBox: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  fraisIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.fillSoft, alignItems: "center", justifyContent: "center" },
  aiBox: {
    backgroundColor: colors.greenBg,
    borderWidth: 1,
    borderColor: colors.green + "33",
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  aiIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.paper, alignItems: "center", justifyContent: "center" },
  aiApply: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.green },
  aiApplyText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: "#fff" },
  fraisTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.ink },
  fraisSub: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2, marginTop: 2 },
  fraisInput: { width: 100, marginBottom: 0 },
  error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 13 },
  actions: { flexDirection: "row", gap: 10 },
  deleteBtn: { width: 58, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.redBg },
  saveBtn: { flex: 1, alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
  saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
