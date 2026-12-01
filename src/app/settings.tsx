import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Switch, TextInput, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';

import { Card } from '@/components/card';
import { BankSyncSheet } from '@/components/dashboard/bank-sync-sheet';
import { Money } from '@/components/money';
import { Screen } from '@/components/screen';
import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  DesktopBreakpoint,
  Radius,
  Spacing,
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { clearAll, getCacheServices, hydrate } from '@/cache/cache-services';
import { getDatabase } from '@/db/index';
import {
  paiseToRupees,
  rupeesToPaise,
  type Bank,
  type Rule,
  type RuleMatchType,
} from '@/db/types';
import { findBankPreset } from '@/domain/bank-catalog';
import { SAMPLE_BANK_MESSAGES, parseBankSms } from '@/domain/sms-playground';
import { useThemePreference, type ThemePreference } from '@/hooks/theme-context';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { getSavedSyncConfig, type SavedSyncConfig } from '@/services/bank-sync-service';

const SYNC_INTERVALS = [3, 6, 12, 24] as const;

const THEME_OPTIONS: readonly { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'light', label: 'Light Pastel', hint: 'Soft airy surfaces' },
  { value: 'dark', label: 'Dark Mode', hint: 'Low-glare midnight' },
  { value: 'system', label: 'System', hint: 'Match OS setting' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { preference, setPreference } = useThemePreference();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  const dashboard = useDashboardData();
  const groups = useMemo(
    () => (dashboard.status === 'ready' ? dashboard.data.groups : []),
    [dashboard]
  );
  const activeCycle = dashboard.status === 'ready' ? dashboard.data.cycle : null;

  const [banks, setBanks] = useState<Bank[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [nudgesEnabled, setNudgesEnabled] = useState(true);
  const [thresholdRupees, setThresholdRupees] = useState('15000');
  const [syncHours, setSyncHours] = useState<number>(6);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);

  // Rule creator state
  const [ruleSearch, setRuleSearch] = useState('');
  const [newPattern, setNewPattern] = useState('');
  const [newMatchType, setNewMatchType] = useState<RuleMatchType>('contains');
  const [newGroupId, setNewGroupId] = useState<string>('');
  const [ruleError, setRuleError] = useState('');

  // SMS playground state
  const [smsText, setSmsText] = useState(SAMPLE_BANK_MESSAGES[0].body);
  const [smsStatus, setSmsStatus] = useState<string | null>(null);
  const [savingSms, setSavingSms] = useState(false);

  // Backup / Reset state
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [resetArmed, setResetArmed] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Bank + Salary Date Sync state
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncConfig, setSyncConfig] = useState<SavedSyncConfig | null>(null);

  const fetchSettingsState = useCallback(async () => {
    const db = getDatabase();
    const svc = getCacheServices();
    const [loadedBanks, loadedRules, savedNudges, savedThreshold, savedSync, loadedSyncConfig] =
      await Promise.all([
        db.repositories.banks.getAll(),
        svc.rules.getRules(),
        db.repositories.settings.get<boolean>('nudges_enabled', true),
        db.repositories.settings.get<number>('nudge_threshold_paise', rupeesToPaise(15000)),
        db.repositories.settings.get<number>('sync_interval_hours', 6),
        getSavedSyncConfig(),
      ]);
    return {
      loadedBanks,
      loadedRules,
      nudges: savedNudges ?? true,
      threshold: String(Math.round(paiseToRupees(savedThreshold ?? rupeesToPaise(15000)))),
      sync: savedSync ?? 6,
      loadedSyncConfig,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchSettingsState()
      .then((res) => {
        if (cancelled) return;
        setBanks(res.loadedBanks);
        setRules(res.loadedRules);
        setNudgesEnabled(res.nudges);
        setThresholdRupees(res.threshold);
        setSyncHours(res.sync);
        setSyncConfig(res.loadedSyncConfig);
      })
      .catch(() => {
        // Ignore initial load error if unmounted.
      });
    return () => {
      cancelled = true;
    };
  }, [fetchSettingsState]);

  const effectiveGroupId = newGroupId || groups[0]?.id || '';

  const groupNameById = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups]
  );

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((r) => {
      const groupName = (groupNameById.get(r.groupId) ?? '').toLowerCase();
      return r.pattern.toLowerCase().includes(q) || groupName.includes(q);
    });
  }, [rules, ruleSearch, groupNameById]);

  const parsedSms = useMemo(() => parseBankSms(smsText, rules), [smsText, rules]);

  const handleToggleBank = async (bank: Bank) => {
    const updated = await getDatabase().repositories.banks.setEnabled(bank.id, !bank.enabled);
    setBanks((prev) => prev.map((b) => (b.id === bank.id ? updated.data : b)));
  };

  const handleSaveAlertPrefs = async () => {
    const parsed = Number(thresholdRupees.replace(/,/g, '').trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
      setSettingsFeedback('Enter a valid non-negative rupee threshold.');
      return;
    }
    const repo = getDatabase().repositories.settings;
    await Promise.all([
      repo.set('nudges_enabled', nudgesEnabled),
      repo.set('nudge_threshold_paise', rupeesToPaise(parsed)),
      repo.set('sync_interval_hours', syncHours),
    ]);
    setSettingsFeedback('Budget alert and sync preferences saved.');
  };

  const handleAddRule = async () => {
    const pattern = newPattern.trim();
    if (!pattern) {
      setRuleError('Enter a merchant keyword to match.');
      return;
    }
    if (!effectiveGroupId) {
      setRuleError('Select a target category.');
      return;
    }
    setRuleError('');
    const created = await getCacheServices().rules.create({
      pattern,
      groupId: effectiveGroupId,
      matchType: newMatchType,
      priority: 10,
    });
    setRules((prev) => [created.data, ...prev]);
    setNewPattern('');
  };

  const handleDeleteRule = async (id: string) => {
    await getCacheServices().rules.delete(id);
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveParsedSms = async () => {
    if (!parsedSms.parsed || !parsedSms.amountPaise || !parsedSms.type) return;
    if (!activeCycle) {
      setSmsStatus('No active salary cycle available.');
      return;
    }
    setSavingSms(true);
    setSmsStatus(null);
    try {
      await getCacheServices().transactions.insert({
        amount: parsedSms.amountPaise,
        type: parsedSms.type,
        merchant: parsedSms.merchant ?? 'Bank Transaction',
        groupId: parsedSms.matchedGroupId,
        source: 'pasted',
        sourceRef: parsedSms.bankId ? `${parsedSms.bankId.toUpperCase()}-SMS` : 'SMS-PLAYGROUND',
        bankId: parsedSms.bankId,
        timestamp: Date.now(),
        cycleId: activeCycle.id,
        rawHash: `pasted-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        balanceAfter: parsedSms.balanceAfterPaise,
        status: 'parsed',
        notes: 'Imported via Message Playground',
      });
      setSmsStatus('Transaction saved to active salary cycle.');
    } catch {
      setSmsStatus('Could not save parsed transaction.');
    } finally {
      setSavingSms(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const db = getDatabase().repositories;
      const [allCycles, allSummaries, allGroups, allRules, allGoals, allBanks, allSettings] =
        await Promise.all([
          db.cycles.getAll(),
          db.cycleSummaries.getAll(),
          db.groups.getAll(),
          db.rules.getAll(),
          db.goals.getAll(),
          db.banks.getAll(),
          db.settings.getAll(),
        ]);
      const activeTxns = activeCycle ? await db.transactions.getByCycle(activeCycle.id) : [];

      const payload = {
        schema: 'spendly-backup-v1',
        exportedAt: new Date().toISOString(),
        cycles: allCycles,
        cycleSummaries: allSummaries,
        activeTransactions: activeTxns,
        groups: allGroups,
        rules: allRules,
        goals: allGoals,
        banks: allBanks,
        settings: allSettings,
      };
      const json = JSON.stringify(payload, null, 2);

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `spendly-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setBackupMessage(
          `Downloaded backup JSON (${activeTxns.length} active txns, ${allSummaries.length} archived cycles, ${allGoals.length} goals).`
        );
      } else {
        setBackupMessage(
          `Backup snapshot prepared (${Math.round(json.length / 1024)} KB · ${allSummaries.length} cycles, ${allGoals.length} goals).`
        );
      }
    } catch {
      setBackupMessage('Could not build backup snapshot.');
    }
  };

  const handleResetDemo = async () => {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setResetting(true);
    try {
      if (Platform.OS === 'web') {
        const webDb = await import('@/db/index.web');
        webDb.resetWebDemoDatabase();
      }
      clearAll();
      await hydrate();
      const refreshed = await fetchSettingsState();
      setBanks(refreshed.loadedBanks);
      setRules(refreshed.loadedRules);
      setNudgesEnabled(refreshed.nudges);
      setThresholdRupees(refreshed.threshold);
      setSyncHours(refreshed.sync);
      setSyncConfig(refreshed.loadedSyncConfig);
      setBackupMessage('Demo data restored to default state.');
      setResetArmed(false);
    } catch {
      setBackupMessage('Could not reset data.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <Screen
      title="Settings"
      subtitle="Appearance, bank SMS profiles, auto-tagging rules, and local data backup."
      headerRight={
        Platform.OS === 'web' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/')}
            style={styles.backButton}>
            <ThemedText type="smallBold" themeColor="primary">
              Back to Dashboard
            </ThemedText>
          </Pressable>
        ) : undefined
      }>

      {/* Appearance */}
      <Card tone="lavender" style={styles.sectionCard}>
        <SectionHeader
          title="Appearance"
          subtitle="Soft pastel surfaces by default, with high-contrast semantic alerts"
        />
        <View style={styles.optionGrid}>
          {THEME_OPTIONS.map((opt) => {
            const active = preference === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setPreference(opt.value)}
                style={[styles.choiceTile, active ? styles.choiceTileActive : null]}>
                <ThemedText
                  type="smallBold"
                  themeColor={active ? 'onPrimaryAction' : 'text'}>
                  {opt.label}
                </ThemedText>
                <ThemedText
                  type="caption"
                  themeColor={active ? 'onPrimaryAction' : 'textSecondary'}>
                  {opt.hint}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Bank & Salary Date SMS Sync */}
      <Card tone="sky" style={styles.sectionCard}>
        <SectionHeader
          title="Bank & Salary Date Sync"
          subtitle="Pick your bank and salary cycle start date to scrape all transactions automatically"
          actionLabel="Sync Bank SMS"
          actionVariant="primary"
          onActionPress={() => setSyncModalOpen(true)}
        />
        <View style={styles.syncSummaryRow}>
          <View style={styles.syncSummaryTile}>
            <ThemedText type="caption" themeColor="textSecondary">
              Selected Bank
            </ThemedText>
            <ThemedText type="smallBold">
              {syncConfig
                ? (findBankPreset(syncConfig.bankId)?.name ?? syncConfig.bankId.toUpperCase())
                : 'State Bank of India'}
            </ThemedText>
          </View>
          <View style={styles.syncSummaryTile}>
            <ThemedText type="caption" themeColor="textSecondary">
              Salary Start Date
            </ThemedText>
            <ThemedText type="smallBold" tabular>
              {syncConfig?.salaryDateIso ?? 'Not set'}
            </ThemedText>
          </View>
          <View style={styles.syncSummaryTile}>
            <ThemedText type="caption" themeColor="textSecondary">
              Ledger Source
            </ThemedText>
            <ThemedText
              type="smallBold"
              themeColor={syncConfig?.mode === 'live' ? 'income' : 'textSecondary'}>
              {syncConfig?.mode === 'live' ? 'Synced SMS data' : 'Sample demo data'}
            </ThemedText>
          </View>
        </View>
      </Card>

      {/* Connected Banks + Alert Preferences (side-by-side on desktop) */}
      <View style={[styles.twoCol, isDesktop ? styles.twoColDesktop : null]}>
        <Card tone="sky" style={styles.colCard}>
          <SectionHeader
            title="Bank SMS Profiles"
            subtitle="On-device parsing for enabled Indian bank senders"
          />
          <View style={styles.bankList}>
            {banks.map((bank) => (
              <View key={bank.id} style={styles.bankRow}>
                <View style={styles.bankInfo}>
                  <ThemedText type="smallBold">{bank.name}</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                    Senders: {bank.senderIds.join(' · ')}
                  </ThemedText>
                </View>
                <Switch
                  accessibilityLabel={`Toggle ${bank.name}`}
                  value={bank.enabled}
                  onValueChange={() => void handleToggleBank(bank)}
                  trackColor={{ false: theme.border, true: theme.primaryProgress }}
                  thumbColor={theme.backgroundElement}
                />
              </View>
            ))}
          </View>
        </Card>

        <Card tone="peach" style={styles.colCard}>
          <SectionHeader
            title="Budget Alerts & Sync"
            subtitle="Control low-budget warnings and periodic SMS check frequency"
          />
          <View style={styles.prefRow}>
            <View style={styles.prefCopy}>
              <ThemedText type="smallBold">Spending Nudges</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                Highlight when spending approaches your goal-protected budget
              </ThemedText>
            </View>
            <Switch
              accessibilityLabel="Toggle spending nudges"
              value={nudgesEnabled}
              onValueChange={setNudgesEnabled}
              trackColor={{ false: theme.border, true: theme.primaryProgress }}
              thumbColor={theme.backgroundElement}
            />
          </View>

          <View style={styles.fieldGroup}>
            <ThemedText type="caption" themeColor="textSecondary">
              Low-Budget Alert Threshold (₹)
            </ThemedText>
            <TextInput
              accessibilityLabel="Low budget alert threshold in rupees"
              value={thresholdRupees}
              onChangeText={(t) => {
                setThresholdRupees(t);
                setSettingsFeedback(null);
              }}
              keyboardType="numeric"
              placeholder="15000"
              placeholderTextColor={theme.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <ThemedText type="caption" themeColor="textSecondary">
              Background SMS Sync Interval
            </ThemedText>
            <View style={styles.intervalRow}>
              {SYNC_INTERVALS.map((hrs) => {
                const active = syncHours === hrs;
                return (
                  <Pressable
                    key={hrs}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setSyncHours(hrs);
                      setSettingsFeedback(null);
                    }}
                    style={[styles.intervalBtn, active ? styles.intervalBtnActive : null]}>
                    <ThemedText
                      type="smallBold"
                      themeColor={active ? 'onPrimaryAction' : 'textSecondary'}
                      tabular>
                      {hrs}h
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => void handleSaveAlertPrefs()}
            style={styles.primaryBtn}>
            <ThemedText type="smallBold" themeColor="onPrimaryAction">
              Save Preferences
            </ThemedText>
          </Pressable>

          {settingsFeedback ? (
            <ThemedText type="caption" themeColor="income">
              {settingsFeedback}
            </ThemedText>
          ) : null}
        </Card>
      </View>

      {/* Auto-Tagging Rules Manager */}
      <Card style={styles.sectionCard}>
        <SectionHeader
          title="Auto-Tagging Rules"
          subtitle={`${rules.length} active merchant rules applied on import`}
        />

        <View style={[styles.ruleCreator, isDesktop ? styles.ruleCreatorDesktop : null]}>
          <TextInput
            accessibilityLabel="Merchant keyword pattern"
            value={newPattern}
            onChangeText={(t) => {
              setNewPattern(t);
              setRuleError('');
            }}
            placeholder="Merchant keyword (e.g. Zomato, Uber, Netflix)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, styles.rulePatternInput]}
          />

          <View style={styles.matchTypeRow}>
            {(['contains', 'exact'] as const).map((mt) => {
              const active = newMatchType === mt;
              return (
                <Pressable
                  key={mt}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setNewMatchType(mt)}
                  style={[styles.smallToggle, active ? styles.smallToggleActive : null]}>
                  <ThemedText
                    type="caption"
                    themeColor={active ? 'onPrimaryAction' : 'textSecondary'}>
                    {mt === 'contains' ? 'Contains' : 'Exact'}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.groupPickerRow}>
          {groups.map((g) => {
            const active = effectiveGroupId === g.id;
            return (
              <Pressable
                key={g.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setNewGroupId(g.id)}
                style={[styles.groupOption, active ? styles.groupOptionActive : null]}>
                <View style={[styles.groupDot, { backgroundColor: g.color }]} />
                <ThemedText
                  type="caption"
                  themeColor={active ? 'onPrimaryAction' : 'text'}>
                  {g.name}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        {ruleError ? (
          <ThemedText type="caption" themeColor="expense">
            {ruleError}
          </ThemedText>
        ) : null}

        <View style={styles.ruleToolbar}>
          <TextInput
            accessibilityLabel="Search existing auto-tagging rules"
            value={ruleSearch}
            onChangeText={setRuleSearch}
            placeholder="Filter existing rules..."
            placeholderTextColor={theme.textMuted}
            style={[styles.input, styles.flex]}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleAddRule()}
            style={styles.addRuleBtn}>
            <ThemedText type="smallBold" themeColor="onPrimaryAction">
              + Add Rule
            </ThemedText>
          </Pressable>
        </View>

        <View style={styles.ruleList}>
          {filteredRules.slice(0, 12).map((rule, idx) => (
            <View
              key={rule.id}
              style={[
                styles.ruleRow,
                idx < Math.min(filteredRules.length, 12) - 1 ? styles.ruleDivider : null,
              ]}>
              <View style={styles.ruleCopy}>
                <ThemedText type="smallBold">{rule.pattern}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  {groupNameById.get(rule.groupId) ?? 'Category'} · {rule.matchType} match
                </ThemedText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete rule ${rule.pattern}`}
                onPress={() => void handleDeleteRule(rule.id)}
                style={styles.deleteLink}>
                <ThemedText type="caption" themeColor="danger">
                  Remove
                </ThemedText>
              </Pressable>
            </View>
          ))}
          {filteredRules.length === 0 ? (
            <ThemedText type="caption" themeColor="textMuted" style={styles.emptyRules}>
              No rules match your filter.
            </ThemedText>
          ) : null}
        </View>
      </Card>

      {/* Bank SMS Message Playground */}
      <Card tone="mint" style={styles.sectionCard}>
        <SectionHeader
          title="Bank SMS Message Playground"
          subtitle="Test local SMS parsing and optionally import directly into your active cycle"
        />

        <View style={styles.sampleRow}>
          {SAMPLE_BANK_MESSAGES.map((sample) => (
            <Pressable
              key={sample.label}
              accessibilityRole="button"
              onPress={() => {
                setSmsText(sample.body);
                setSmsStatus(null);
              }}
              style={styles.sampleBtn}>
              <ThemedText type="caption" themeColor="primary">
                {sample.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <TextInput
          accessibilityLabel="Bank SMS message input"
          value={smsText}
          onChangeText={(t) => {
            setSmsText(t);
            setSmsStatus(null);
          }}
          multiline
          numberOfLines={3}
          placeholder="Paste a bank debit or credit SMS alert..."
          placeholderTextColor={theme.textMuted}
          style={[styles.input, styles.multilineInput]}
        />

        {parsedSms.parsed && parsedSms.amountPaise && parsedSms.type ? (
          <View style={styles.previewBox}>
            <View style={styles.previewHeader}>
              <View style={styles.previewCopy}>
                <ThemedText type="smallBold">{parsedSms.merchant}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  {parsedSms.type.toUpperCase()} ·{' '}
                  {parsedSms.bankId ? parsedSms.bankId.toUpperCase() : 'Bank'} ·{' '}
                  {parsedSms.matchedGroupId
                    ? `Auto-tagged: ${groupNameById.get(parsedSms.matchedGroupId) ?? 'Matched'}`
                    : 'Needs manual tag'}
                </ThemedText>
              </View>
              <Money
                amount={
                  parsedSms.type === 'credit'
                    ? paiseToRupees(parsedSms.amountPaise)
                    : -paiseToRupees(parsedSms.amountPaise)
                }
                showSign
                tone={parsedSms.type === 'credit' ? 'income' : 'expense'}
                type="sectionTitle"
              />
            </View>
            {parsedSms.balanceAfterPaise !== null ? (
              <ThemedText type="caption" themeColor="textSecondary" tabular>
                Detected balance after transaction: ₹
                {paiseToRupees(parsedSms.balanceAfterPaise).toLocaleString('en-IN')}
              </ThemedText>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={savingSms}
              onPress={() => void handleSaveParsedSms()}
              style={styles.primaryBtn}>
              <ThemedText type="smallBold" themeColor="onPrimaryAction">
                {savingSms ? 'Importing...' : 'Save Transaction to Active Cycle'}
              </ThemedText>
            </Pressable>
          </View>
        ) : (
          <View style={styles.parseErrorBox}>
            <ThemedText type="caption" themeColor="warning">
              {parsedSms.reason ?? 'Could not parse bank SMS.'}
            </ThemedText>
          </View>
        )}

        {smsStatus ? (
          <ThemedText type="caption" themeColor="income">
            {smsStatus}
          </ThemedText>
        ) : null}
      </Card>

      {/* Local Backup & Data Management */}
      <Card tone="butter" style={styles.sectionCard}>
        <SectionHeader
          title="Local Data & Privacy"
          subtitle="All SpendLy records live locally on your device. Zero cloud tracking."
        />

        <View style={styles.backupActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleExportBackup()}
            style={styles.secondaryBtn}>
            <ThemedText type="smallBold" themeColor="primary">
              Export JSON Backup
            </ThemedText>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={resetting}
            onPress={() => void handleResetDemo()}
            style={[styles.dangerBtn, resetArmed ? styles.dangerBtnArmed : null]}>
            <ThemedText
              type="smallBold"
              themeColor={resetArmed ? 'onPrimary' : 'danger'}>
              {resetting
                ? 'Resetting...'
                : resetArmed
                  ? 'Tap Again to Confirm Demo Reset'
                  : 'Reset Demo Data'}
            </ThemedText>
          </Pressable>
        </View>

        {backupMessage ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {backupMessage}
          </ThemedText>
        ) : null}
      </Card>
      {syncModalOpen ? (
        <BankSyncSheet
          onClose={() => setSyncModalOpen(false)}
          onSynced={() => {
            void fetchSettingsState().then((res) => {
              setBanks(res.loadedBanks);
              setSyncConfig(res.loadedSyncConfig);
            });
          }}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (theme: ThemePalette) => ({
  pageHeader: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
    minWidth: 240,
    gap: Spacing.one,
  },
  backButton: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    backgroundColor: theme.primarySoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.heroSurfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  sectionCard: {
    gap: Spacing.three,
  },
  syncSummaryRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  syncSummaryTile: {
    flex: 1,
    minWidth: 160,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    gap: Spacing.half,
  },
  optionGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  choiceTile: {
    flex: 1,
    minWidth: 140,
    minHeight: ControlSize.minTouch + 12,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center' as const,
    gap: Spacing.half,
  },
  choiceTileActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  twoCol: {
    gap: Spacing.three,
  },
  twoColDesktop: {
    flexDirection: 'row' as const,
    alignItems: 'stretch' as const,
  },
  colCard: {
    flex: 1,
    gap: Spacing.three,
  },
  bankList: {
    gap: Spacing.two,
  },
  bankRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
    backgroundColor: theme.backgroundElement,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    padding: Spacing.three,
    minHeight: ControlSize.minTouch + 14,
  },
  bankInfo: {
    flex: 1,
    gap: Spacing.half,
  },
  prefRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
  },
  prefCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  fieldGroup: {
    gap: Spacing.oneHalf,
  },
  input: {
    minHeight: ControlSize.minTouch,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    color: theme.text,
    ...Typography.body,
  },
  multilineInput: {
    minHeight: 88,
    textAlignVertical: 'top' as const,
  },
  intervalRow: {
    flexDirection: 'row' as const,
    gap: Spacing.two,
  },
  intervalBtn: {
    flex: 1,
    minHeight: ControlSize.compactButtonHeight,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  intervalBtnActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  primaryBtn: {
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  secondaryBtn: {
    flex: 1,
    minWidth: 170,
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  dangerBtn: {
    flex: 1,
    minWidth: 170,
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.dangerSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.dangerBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  dangerBtnArmed: {
    backgroundColor: theme.danger,
    borderColor: theme.danger,
  },
  ruleCreator: {
    gap: Spacing.two,
  },
  ruleCreatorDesktop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  rulePatternInput: {
    flex: 1,
  },
  matchTypeRow: {
    flexDirection: 'row' as const,
    gap: Spacing.two,
  },
  smallToggle: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundSubtle,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  smallToggleActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  groupPickerRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  groupOption: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.oneHalf,
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundSubtle,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
  },
  groupOptionActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  groupDot: {
    width: 8,
    height: 8,
    borderRadius: Radius.pill,
  },
  ruleToolbar: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
    alignItems: 'center' as const,
  },
  addRuleBtn: {
    minHeight: ControlSize.buttonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  ruleList: {
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.background,
    paddingHorizontal: Spacing.three,
  },
  ruleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: Spacing.two,
    gap: Spacing.two,
    minHeight: ControlSize.minTouch,
  },
  ruleDivider: {
    borderBottomWidth: BorderWidth.hairline,
    borderBottomColor: theme.borderSubtle,
  },
  ruleCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  deleteLink: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.two,
    justifyContent: 'center' as const,
  },
  emptyRules: {
    paddingVertical: Spacing.three,
    textAlign: 'center' as const,
  },
  sampleRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  sampleBtn: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  previewBox: {
    backgroundColor: theme.backgroundElement,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    padding: Spacing.three,
    gap: Spacing.twoHalf,
  },
  previewHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  previewCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  parseErrorBox: {
    backgroundColor: theme.warningSoft,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.warningBorder,
    padding: Spacing.three,
  },
  backupActions: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
    minWidth: 180,
  },
});
