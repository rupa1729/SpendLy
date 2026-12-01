import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { FormField } from '@/components/dashboard/form-field';
import { GroupChip } from '@/components/group-chip';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ChartPalette,
  ControlSize,
  GroupColors,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import type { Group } from '@/db/types';
import { MAX_TAG_NAME_LENGTH } from '@/domain/dashboard';
import { useDashboardActions } from '@/hooks/use-dashboard-actions';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

const SWATCHES: readonly string[] = Array.from(
  new Set([...Object.values(GroupColors), ...ChartPalette])
);

export type TagPickerProps = {
  groups: Group[];
  selectedId: string | null;
  onSelect: (groupId: string | null) => void;
  /** Show an "Untagged" option so the selection can be cleared. */
  allowNone?: boolean;
};

type Editor = { mode: 'create' } | { mode: 'edit'; group: Group } | null;

/**
 * Interactive tag selector with inline create, rename, and recolor.
 * Writes flow through CachedGroupService so every screen reflects changes immediately.
 */
export function TagPicker({ groups, selectedId, onSelect, allowNone = false }: TagPickerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const actions = useDashboardActions();
  const [editing, setEditing] = useState(false);
  const [editor, setEditor] = useState<Editor>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(SWATCHES[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = (next: Editor) => {
    setEditor(next);
    setError(null);
    if (next?.mode === 'edit') {
      setName(next.group.name);
      setColor(next.group.color);
    } else {
      setName('');
      setColor(SWATCHES[0]);
    }
  };

  const save = async () => {
    if (!editor || busy) return;
    setBusy(true);
    const result =
      editor.mode === 'create'
        ? await actions.createTag(name, color)
        : await actions.updateTag(editor.group.id, name, color);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (editor.mode === 'create') onSelect(result.group.id);
    setEditor(null);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {allowNone ? (
          <GroupChip
            name="Untagged"
            color={theme.textSecondary}
            selected={selectedId === null}
            onPress={() => onSelect(null)}
          />
        ) : null}
        {groups.map((g) => (
          <GroupChip
            key={g.id}
            name={g.name}
            color={g.color}
            selected={!editing && g.id === selectedId}
            onPress={() => (editing ? open({ mode: 'edit', group: g }) : onSelect(g.id))}
          />
        ))}
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setEditing(false);
            open({ mode: 'create' });
          }}
          style={styles.textAction}>
          <ThemedText type="smallBold" themeColor="primary">
            + New tag
          </ThemedText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setEditing((v) => !v);
            setEditor(null);
          }}
          style={styles.textAction}>
          <ThemedText type="smallBold" themeColor="primary">
            {editing ? 'Done editing' : 'Edit tags'}
          </ThemedText>
        </Pressable>
      </View>
      {editing && !editor ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Tap any tag above to rename or change its color.
        </ThemedText>
      ) : null}

      {editor ? (
        <View style={styles.editor}>
          <FormField
            label={editor.mode === 'create' ? 'New tag name' : 'Tag name'}
            value={name}
            onChangeText={setName}
            maxLength={MAX_TAG_NAME_LENGTH}
            autoCapitalize="words"
            error={error ?? undefined}
          />
          <View style={styles.swatches}>
            {SWATCHES.map((c) => {
              const isSelected = c === color;
              return (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`Color ${c}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setColor(c)}
                  style={[
                    styles.swatch,
                    { backgroundColor: c },
                    isSelected ? styles.swatchSelected : null,
                  ]}
                />
              );
            })}
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setEditor(null)}
              style={styles.textAction}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={save}
              style={[styles.saveButton, busy ? styles.busy : null]}>
              <ThemedText type="smallBold" style={styles.saveText}>
                {editor.mode === 'create' ? 'Create tag' : 'Save tag'}
              </ThemedText>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  wrap: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  textAction: {
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.one,
  },
  editor: {
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  swatches: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  swatch: {
    width: Spacing.five,
    height: Spacing.five,
    borderRadius: Radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchSelected: {
    borderColor: theme.text,
    borderWidth: 3,
  },
  saveButton: {
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    borderRadius: Radius.small,
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.four,
    justifyContent: 'center' as const,
  },
  saveText: {
    color: theme.onPrimaryAction,
  },
  busy: {
    opacity: 0.6,
  },
});
