import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FormField } from '@/components/dashboard/form-field';
import { GroupChip } from '@/components/group-chip';
import { ThemedText } from '@/components/themed-text';
import { ChartPalette, GroupColors, Radius, Spacing } from '@/constants/theme';
import type { Group } from '@/db/types';
import { MAX_TAG_NAME_LENGTH } from '@/domain/dashboard';
import { useDashboardActions } from '@/hooks/use-dashboard-actions';
import { useTheme } from '@/hooks/use-theme';

const SWATCHES: readonly string[] = Array.from(
  new Set([...Object.values(GroupColors), ...ChartPalette])
);

export type TagPickerProps = {
  groups: Group[];
  selectedId: string | null;
  onSelect: (groupId: string | null) => void;
  /** Show an "Untagged" chip so the selection can be cleared. */
  allowNone?: boolean;
};

type Editor = { mode: 'create' } | { mode: 'edit'; group: Group } | null;

/**
 * Tag chips with inline create, rename and recolor. Edits go through the cached group
 * service, so every chip and list on the Dashboard updates immediately.
 */
export function TagPicker({ groups, selectedId, onSelect, allowNone = false }: TagPickerProps) {
  const theme = useTheme();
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
          hitSlop={Spacing.two}>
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
          hitSlop={Spacing.two}>
          <ThemedText type="smallBold" themeColor="primary">
            {editing ? 'Done editing' : 'Edit tags'}
          </ThemedText>
        </Pressable>
      </View>
      {editing && !editor ? (
        <ThemedText type="small" themeColor="textSecondary">
          Tap a tag to rename or recolor it.
        </ThemedText>
      ) : null}

      {editor ? (
        <View style={[styles.editor, { borderColor: theme.border, backgroundColor: theme.background }]}>
          <FormField
            label={editor.mode === 'create' ? 'New tag name' : 'Tag name'}
            value={name}
            onChangeText={setName}
            maxLength={MAX_TAG_NAME_LENGTH}
            autoCapitalize="words"
            error={error ?? undefined}
          />
          <View style={styles.swatches}>
            {SWATCHES.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={`Color ${c}`}
                accessibilityState={{ selected: c === color }}
                onPress={() => setColor(c)}
                style={[
                  styles.swatch,
                  { backgroundColor: c },
                  c === color ? { borderColor: theme.text, borderWidth: 3 } : null,
                ]}
              />
            ))}
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={() => setEditor(null)}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={save}
              style={[styles.save, { backgroundColor: color, opacity: busy ? 0.6 : 1 }]}>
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

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editor: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  save: {
    borderRadius: Radius.pill,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  saveText: {
    color: '#FFFFFF',
  },
});
